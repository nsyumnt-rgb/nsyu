import { Request, Response } from "express";
import crypto from "crypto";
import { Op } from "sequelize";
import {
  sequelize,
  Customer,
  CustomerAccount,
  CustomerAddress,
  CustomerCart,
  CustomerCartItem,
  CustomerRefreshToken,
  CustomerWishlist,
  Notification,
  Product,
  ProductImage,
  ProductStock,
  Category,
  Subcategory,
  Shop,
  ShopPortalSettings,
} from "../models";
import { signAccessToken, refreshExpiryDate } from "../utils/jwt";
import { orderedImagesInclude } from "../utils/productImageOrder";
import { marketplaceVisibleWhere } from "../utils/productVisibility";
import { logAudit } from "../utils/audit";
import { notifyOwner } from "../utils/notifications";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function hashString(val: string): string {
  return crypto.createHash("sha256").update(val).digest("hex");
}

/* ───────────────────────── 1. SAVED ADDRESSES ───────────────────────── */

export async function listAddresses(req: Request, res: Response) {
  try {
    const { customerId, shopId } = req.customer!;
    const rows = await CustomerAddress.findAll({
      where: { customer_id: customerId, shop_id: shopId },
      order: [["is_default", "DESC"], ["id", "DESC"]],
    });
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load addresses" });
  }
}

export async function createAddress(req: Request, res: Response) {
  try {
    const { customerId, shopId, ownerId } = req.customer!;
    const b = req.body || {};

    const house = String(b.house_building ?? b.houseBuilding ?? "").trim();
    const street = String(b.street_area ?? b.streetArea ?? "").trim();
    const city = String(b.city ?? "").trim();
    const state = String(b.state ?? "").trim();
    const pincode = String(b.pincode ?? "").trim();
    const label = String(b.label ?? "Home").trim() || "Home";

    if (!house || !street || !city || !state || !pincode) {
      return res.status(400).json({
        success: false,
        message: "House/Building, Street/Area, City, State, and Pincode are required",
      });
    }
    if (!/^\d{4,10}$/.test(pincode)) {
      return res.status(400).json({ success: false, message: "Please enter a valid pincode" });
    }

    const cust = await Customer.findByPk(customerId);
    const contactName = String(b.contact_name ?? b.contactName ?? cust?.name ?? "").trim();
    const contactPhone = String(b.contact_phone ?? b.contactPhone ?? cust?.phone ?? "").trim();
    if (!contactName || !contactPhone) {
      return res.status(400).json({ success: false, message: "Contact name and mobile number are required" });
    }

    const existingCount = await CustomerAddress.count({ where: { customer_id: customerId, shop_id: shopId } });
    const makeDefault = b.is_default === true || b.isDefault === true || existingCount === 0;

    const created = await sequelize.transaction(async (t) => {
      if (makeDefault) {
        await CustomerAddress.update(
          { is_default: false },
          { where: { customer_id: customerId, shop_id: shopId }, transaction: t }
        );
      }

      const row = await CustomerAddress.create(
        {
          customer_id: customerId,
          shop_id: shopId,
          owner_id: ownerId,
          label: label.slice(0, 40),
          contact_name: contactName.slice(0, 100),
          contact_phone: contactPhone.slice(0, 20),
          house_building: house.slice(0, 150),
          street_area: street.slice(0, 200),
          city: city.slice(0, 80),
          state: state.slice(0, 80),
          pincode: pincode.slice(0, 20),
          landmark: b.landmark ? String(b.landmark).trim().slice(0, 150) : null,
          is_default: makeDefault,
        },
        { transaction: t }
      );

      if (makeDefault && cust) {
        const formatted = [house, street, b.landmark ? `Near ${String(b.landmark).trim()}` : "", `${city}, ${state} - ${pincode}`]
          .filter(Boolean)
          .join(", ");
        cust.address = formatted;
        await cust.save({ transaction: t });
      }
      return row;
    });

    return res.status(201).json({ success: true, message: "Address saved", data: created });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to save address" });
  }
}

export async function updateAddress(req: Request, res: Response) {
  try {
    const { customerId, shopId } = req.customer!;
    const id = Number(req.params.id);
    const addr = await CustomerAddress.findOne({ where: { id, customer_id: customerId, shop_id: shopId } });
    if (!addr) return res.status(404).json({ success: false, message: "Address not found" });

    const b = req.body || {};
    const makeDefault = b.is_default === true || b.isDefault === true;

    await sequelize.transaction(async (t) => {
      if (makeDefault) {
        await CustomerAddress.update(
          { is_default: false },
          { where: { customer_id: customerId, shop_id: shopId }, transaction: t }
        );
      }
      if (b.label !== undefined) addr.label = String(b.label).trim().slice(0, 40) || "Home";
      if (b.contact_name !== undefined || b.contactName !== undefined) {
        addr.contact_name = String(b.contact_name ?? b.contactName).trim().slice(0, 100);
      }
      if (b.contact_phone !== undefined || b.contactPhone !== undefined) {
        addr.contact_phone = String(b.contact_phone ?? b.contactPhone).trim().slice(0, 20);
      }
      if (b.house_building !== undefined || b.houseBuilding !== undefined) {
        addr.house_building = String(b.house_building ?? b.houseBuilding).trim().slice(0, 150);
      }
      if (b.street_area !== undefined || b.streetArea !== undefined) {
        addr.street_area = String(b.street_area ?? b.streetArea).trim().slice(0, 200);
      }
      if (b.city !== undefined) addr.city = String(b.city).trim().slice(0, 80);
      if (b.state !== undefined) addr.state = String(b.state).trim().slice(0, 80);
      if (b.pincode !== undefined) addr.pincode = String(b.pincode).trim().slice(0, 20);
      if (b.landmark !== undefined) addr.landmark = String(b.landmark || "").trim().slice(0, 150) || null;
      if (makeDefault) addr.is_default = true;
      await addr.save({ transaction: t });
    });

    return res.json({ success: true, message: "Address updated", data: addr });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to update address" });
  }
}

export async function deleteAddress(req: Request, res: Response) {
  try {
    const { customerId, shopId } = req.customer!;
    const id = Number(req.params.id);
    const addr = await CustomerAddress.findOne({ where: { id, customer_id: customerId, shop_id: shopId } });
    if (!addr) return res.status(404).json({ success: false, message: "Address not found" });
    await addr.destroy();
    return res.json({ success: true, message: "Address deleted" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to delete address" });
  }
}

/* ───────────────────────── 2. WISHLIST ───────────────────────── */

export async function listWishlist(req: Request, res: Response) {
  try {
    const { customerId, shopId, ownerId } = req.customer!;
    const [settings, shopRow, entries] = await Promise.all([
      ShopPortalSettings.findOne({ where: { shop_id: shopId } }),
      Shop.findByPk(shopId),
      CustomerWishlist.findAll({
        where: { customer_id: customerId, shop_id: shopId },
        include: [
          {
            model: Product,
            as: "product",
            where: { owner_id: ownerId, status: "active", ...marketplaceVisibleWhere() },
            required: true,
            include: [
              { model: Category, as: "category", attributes: ["id", "name"] },
              { model: Subcategory, as: "subcategory", attributes: ["id", "name"], required: false },
              orderedImagesInclude(["id", "url", "is_primary"]),
              {
                model: ProductStock,
                as: "stocks",
                where: { shop_id: shopId },
                required: false,
                attributes: ["current_stock", "min_stock"],
              },
            ],
          },
        ],
        order: [["id", "DESC"]],
      }),
    ]);

    const showExactStock = Boolean(settings?.show_stock_qty);
    const shopSettings = (shopRow?.settings || {}) as any;
    const allowNegativeStock = shopSettings.allowNegativeStock !== undefined ? Boolean(shopSettings.allowNegativeStock) : true;

    const items = entries.map((entry) => {
      const p = (entry as any).product as Product & { [k: string]: any };
      const stockRow = p.stocks?.[0];
      const currentStock = stockRow ? Number(stockRow.current_stock || 0) : 0;
      const minStock = stockRow?.min_stock ?? p.min_stock ?? 5;
      let availability: "in_stock" | "low_stock" | "out_of_stock" = "in_stock";
      if (!allowNegativeStock && currentStock <= 0) availability = "out_of_stock";
      else if (currentStock > 0 && currentStock <= minStock) availability = "low_stock";

      const primaryImg = p.images?.find((i: any) => i.is_primary) || p.images?.[0];
      const sellingPriceVal = round2(Number(p.selling_price || 0));
      const livePriceVal = p.live_price && Number(p.live_price) > 0 ? round2(Number(p.live_price)) : null;
      const priceVal = livePriceVal ?? sellingPriceVal;
      const attrs = (p.category_attributes || {}) as Record<string, any>;

      return {
        wishlistId: entry.id,
        id: p.id,
        productId: p.id,
        name: p.name,
        sku: p.sku,
        brand: p.brand ?? attrs.company ?? null,
        model: attrs.model ?? null,
        category: p.category ? { id: p.category.id, name: p.category.name } : null,
        subcategory: p.subcategory ? { id: p.subcategory.id, name: p.subcategory.name } : null,
        price: priceVal,
        sellingPrice: sellingPriceVal,
        livePrice: livePriceVal,
        mrp: round2(Number(p.mrp || 0)),
        discountPercent: round2(Number(p.discount || 0)),
        imageUrl: primaryImg ? primaryImg.url : null,
        images: p.images?.map((img: any) => ({ id: img.id, url: img.url, is_primary: img.is_primary })) || [],
        availability,
        stock: showExactStock ? currentStock : null,
        inventory: {
          availableStock: showExactStock ? (currentStock > 0 ? currentStock : allowNegativeStock ? 99 : 0) : null,
          inStock: allowNegativeStock || currentStock > 0,
          isAvailable: allowNegativeStock || currentStock > 0,
          availability,
          showStockQty: showExactStock,
        },
        addedAt: entry.created_at,
      };
    });

    return res.json({ success: true, data: items });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load wishlist" });
  }
}

export async function addWishlistItem(req: Request, res: Response) {
  try {
    const { customerId, shopId, ownerId } = req.customer!;
    const productId = Number(req.params.productId || req.body?.productId);
    if (!productId) return res.status(400).json({ success: false, message: "productId is required" });

    const product = await Product.findOne({
      where: { id: productId, owner_id: ownerId, status: "active", ...marketplaceVisibleWhere() },
    });
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found in this shop's catalog" });
    }

    const [item] = await CustomerWishlist.findOrCreate({
      where: { customer_id: customerId, product_id: productId },
      defaults: { customer_id: customerId, shop_id: shopId, owner_id: ownerId, product_id: productId },
    });

    return res.status(201).json({ success: true, message: "Added to wishlist", data: item });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to add to wishlist" });
  }
}

export async function removeWishlistItem(req: Request, res: Response) {
  try {
    const { customerId } = req.customer!;
    const productId = Number(req.params.productId);
    if (!productId) return res.status(400).json({ success: false, message: "productId is required" });

    await CustomerWishlist.destroy({ where: { customer_id: customerId, product_id: productId } });
    return res.json({ success: true, message: "Removed from wishlist" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to remove from wishlist" });
  }
}

/* ───────────────────────── 3. SHOP DISCOVERY & SWITCH ───────────────────────── */

export async function listPortalShops(req: Request, res: Response) {
  try {
    const currentShopId = req.customer!.shopId;
    const shops = await Shop.findAll({
      where: { status: "active" },
      include: [{ model: ShopPortalSettings, as: "portalSettings", required: false }],
      order: [["id", "ASC"]],
    });

    const data = shops.map((s: any) => {
      const ps = s.portalSettings;
      const st = (s.settings || {}) as any;
      return {
        id: s.id,
        name: s.name,
        code: s.code,
        address: s.address || "",
        phone: s.phone || "",
        logo: s.logo || null,
        isCurrent: s.id === currentShopId,
        acceptsOrders: ps ? Boolean(ps.allow_orders) : true,
        allowSelfRegistration: ps ? Boolean(ps.allow_self_registration) : true,
        minOrderValue: Number(ps?.min_order_value ?? 0),
        deliveryCharge: Number(st.deliveryCharge ?? 0),
        freeDeliveryAbove: Number(st.freeDeliveryAbove ?? 0),
      };
    });

    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load shops" });
  }
}

export async function switchPortalShop(req: Request, res: Response) {
  try {
    const targetShopId = Number(req.body?.shopId || req.params?.shopId);
    if (!targetShopId) return res.status(400).json({ success: false, message: "shopId is required" });

    const baseAccount = await CustomerAccount.findByPk(req.customer!.accountId);
    if (!baseAccount || baseAccount.status !== "active") {
      return res.status(401).json({ success: false, message: "Customer account not active" });
    }

    if (!baseAccount.identity_group) {
      baseAccount.identity_group = crypto.randomUUID();
      await baseAccount.save();
    }

    let targetAccount: CustomerAccount | null = null;
    if (Number(baseAccount.shop_id) === targetShopId) {
      targetAccount = baseAccount;
    } else {
      targetAccount = await CustomerAccount.findOne({
        where: { identity_group: baseAccount.identity_group, shop_id: targetShopId },
      });
    }

    const targetShop = await Shop.findOne({ where: { id: targetShopId, status: "active" } });
    if (!targetShop) {
      return res.status(404).json({ success: false, message: "Selected shop was not found or is inactive" });
    }

    if (!targetAccount) {
      const settings = await ShopPortalSettings.findOne({ where: { shop_id: targetShopId } });
      const baseCustomer = await Customer.findByPk(baseAccount.customer_id);
      if (!baseCustomer) {
        return res.status(404).json({ success: false, message: "Customer profile not found" });
      }
      const phone = String(baseAccount.phone || baseCustomer.phone || "").trim();
      const email = String(baseAccount.email || baseCustomer.email || "").trim().toLowerCase() || null;

      // Never auto-claim an existing ledger customer belonging to this shop
      const clash = await Customer.findOne({
        where: {
          owner_id: targetShop.owner_id,
          [Op.or]: [
            ...(phone ? [{ phone }] : []),
            ...(email ? [sequelize.where(sequelize.fn("lower", sequelize.col("email")), email)] : []),
          ],
        },
      });
      if (clash) {
        const linkedAcc = await CustomerAccount.findOne({ where: { customer_id: clash.id, shop_id: targetShop.id } });
        if (linkedAcc && linkedAcc.identity_group === baseAccount.identity_group) {
          targetAccount = linkedAcc;
        } else {
          return res.status(409).json({
            success: false,
            message: `${targetShop.name} already has a customer record for your phone/email. Please sign in directly with ${targetShop.name} or ask the shop to enable portal access.`,
          });
        }
      }

      if (!targetAccount) {
        const needsApproval = settings ? settings.allow_self_registration === false : false;
        targetAccount = await sequelize.transaction(async (t) => {
          const customer = await Customer.create(
            { owner_id: targetShop.owner_id, name: baseCustomer.name, phone: phone || null, email, address: baseCustomer.address ?? null } as any,
            { transaction: t }
          );
          return CustomerAccount.create(
            {
              customer_id: customer.id,
              shop_id: targetShop.id,
              owner_id: targetShop.owner_id,
              phone,
              email,
              password_hash: baseAccount.password_hash ?? null,
              status: needsApproval ? "pending_approval" : "active",
              identity_group: baseAccount.identity_group,
            },
            { transaction: t }
          );
        });

        try {
          await notifyOwner(targetShop.owner_id, {
            shopId: targetShop.id,
            type: needsApproval ? "approval_needed" : "general",
            title: needsApproval ? "New online customer awaiting approval" : "New online customer",
            message: `${baseCustomer.name} switched to ${targetShop.name} in the Customer App.`,
            referenceType: "CustomerAccount",
            referenceId: Number(targetAccount.id),
          });
        } catch {}
      }
    }

    if (targetAccount.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your portal access at this shop is pending approval or disabled.",
      });
    }

    const customer = await Customer.findByPk(targetAccount.customer_id);
    const accessToken = signAccessToken({
      ownerId: targetAccount.owner_id,
      shopId: targetAccount.shop_id,
      customerId: targetAccount.customer_id,
      accountId: targetAccount.id,
      phone: targetAccount.phone,
      isOwner: false,
      isCustomer: true,
      roleCode: "user",
      roleName: "User",
    });

    const rawRefresh = crypto.randomBytes(40).toString("hex");
    await CustomerRefreshToken.create({
      account_id: targetAccount.id,
      token_hash: hashString(rawRefresh),
      expires_at: refreshExpiryDate(),
    });

    return res.json({
      success: true,
      message: `Switched to ${targetShop.name}`,
      data: {
        accessToken,
        refreshToken: rawRefresh,
        customer: {
          id: customer?.id ?? targetAccount.customer_id,
          name: customer?.name ?? "Customer",
          phone: customer?.phone ?? targetAccount.phone,
          email: customer?.email ?? targetAccount.email,
          address: customer?.address ?? "",
          currentBalance: round2(Number(customer?.current_balance ?? 0)),
          shop: {
            id: targetShop.id,
            name: targetShop.name,
            code: targetShop.code,
            phone: targetShop.phone,
            address: targetShop.address,
          },
        },
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to switch shop" });
  }
}

/* ───────────────────────── 4. ACCOUNT DELETION ───────────────────────── */

/**
 * DELETE /api/customer-portal/me
 * Disables the signed-in portal account, clears saved credentials, cart, addresses & wishlist,
 * revokes all refresh tokens, and anonymizes account login identifiers while retaining shop ledger & order history.
 */
export async function deleteMyAccount(req: Request, res: Response) {
  try {
    const { customerId, accountId, shopId } = req.customer!;
    const reason = String(req.body?.reason || "Requested by customer").trim().slice(0, 200);

    await sequelize.transaction(async (t) => {
      const account = await CustomerAccount.findByPk(accountId, { transaction: t });
      if (account) {
        account.status = "disabled";
        account.email = null;
        account.password_hash = null;
        account.supabase_uid = null;
        await account.save({ transaction: t });

        await CustomerRefreshToken.update(
          { revoked_at: new Date() },
          { where: { account_id: account.id, revoked_at: null }, transaction: t }
        );
      }

      const cart = await CustomerCart.findOne({ where: { customer_id: customerId, shop_id: shopId }, transaction: t });
      if (cart) {
        await CustomerCartItem.destroy({ where: { cart_id: cart.id }, transaction: t });
      }
      await CustomerWishlist.destroy({ where: { customer_id: customerId }, transaction: t });
      await CustomerAddress.destroy({ where: { customer_id: customerId }, transaction: t });

      const cust = await Customer.findByPk(customerId, { transaction: t });
      if (cust) {
        // Retain shop accounting identity (name + historical sales/ledger), scrub portal contact email
        cust.email = null;
        await cust.save({ transaction: t });
      }
    });

    await logAudit({
      req,
      module: "customer_portal",
      action: "delete_account",
      entityType: "CustomerAccount",
      entityId: accountId,
      details: { customerId, shopId, reason },
    });

    return res.json({
      success: true,
      message: "Your customer portal account has been deleted. Order and invoice records remain archived with the shop per retention rules.",
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to delete account" });
  }
}
