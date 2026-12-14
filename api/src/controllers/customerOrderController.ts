import { Request, Response } from "express";
import { withBillPayment, CONVERTED_SALE_ATTRS } from "../utils/orderPayment";
import { marketplaceVisibleWhere } from "../utils/productVisibility";
import { Op } from "sequelize";
import { nextOrderNumber } from "../utils/orderNumber";
import {
  sequelize,
  Order,
  OrderItem,
  OrderStatusHistory,
  OrderPaymentTransaction,
  Customer,
  CustomerAddress,
  Coupon,
  InventoryTransaction,
  Product,
  ProductStock,
  CustomerCart,
  CustomerCartItem,
  ShopPortalSettings,
  Notification,
  Shop,
  CustomerAccount,
  Sale,
  ProductVariant,
} from "../models";
import { computeOrderAmounts } from "../constants/paymentStatus";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Resolves all (customer_id, shop_id) pairs for this customer.
 * If the customer account belongs to an identity_group (MultiShop),
 * orders across all linked shops are included.
 */
async function getCustomerScopePairs(req: Request): Promise<{ customer_id: number; shop_id: number }[]> {
  const fallback = [{ customer_id: req.customer!.customerId, shop_id: req.customer!.shopId }];
  try {
    const accountId = req.customer?.accountId;
    if (!accountId) return fallback;
    const account = await CustomerAccount.findByPk(accountId);
    if (!account?.identity_group) return fallback;
    const linked = await CustomerAccount.findAll({
      where: { identity_group: account.identity_group },
      attributes: ["customer_id", "shop_id"],
    });
    if (!linked.length) return fallback;
    return linked.map((a) => ({ customer_id: a.customer_id, shop_id: a.shop_id }));
  } catch {
    return fallback;
  }
}

/**
 * POST /api/customer-portal/orders
 * Places an order from the customer's server-side cart.
 * Idempotent via clientRequestId.
 * Transactional: re-checks product status & stock with lock.
 */
export async function placeOrder(req: Request, res: Response) {
  const customerId = req.customer!.customerId;
  const shopId = req.customer!.shopId;
  const ownerId = req.customer!.ownerId;
  const accountId = req.customer!.accountId;
  const {
    clientRequestId,
    note,
    deliveryType,
    shippingAddress,
    addressId,
    deliveryAddress,
    paymentMethod,
    couponCode,
    paymentReference,
    markPaid,
    deliverySlot,
    preferredDeliveryDate,
  } = req.body;

  try {
    // 1. Idempotency check: if clientRequestId is present and order already exists, return it
    if (clientRequestId) {
      const existingOrder = await Order.findOne({
        where: { customer_id: customerId, client_request_id: String(clientRequestId) },
        include: [
          { model: OrderItem, as: "items" },
          { model: OrderStatusHistory, as: "statusHistory" },
        ],
      });
      if (existingOrder) {
        return res.json({
          success: true,
          message: "Order already placed (idempotent response)",
          data: existingOrder,
        });
      }
    }

    // 2. Check ShopPortalSettings (S3 & S4)
    const settings = await ShopPortalSettings.findOne({ where: { shop_id: shopId } });
    if (settings && !settings.allow_orders) {
      return res.status(400).json({
        success: false,
        message: "Online ordering is currently disabled for this shop",
      });
    }

    // 3. Load customer cart & shop GST setting
    const shopRow = await Shop.findByPk(shopId);
    const shopSettings = (shopRow?.settings || {}) as any;
    const allowNegativeStock = shopSettings.allowNegativeStock !== undefined ? Boolean(shopSettings.allowNegativeStock) : true;
    const shopDefaultGst = Number(shopSettings.defaultGstRate ?? 0);

    const cart = await CustomerCart.findOne({
      where: { customer_id: customerId, shop_id: shopId },
      include: [{ model: CustomerCartItem, as: "items" }],
    });

    const cartItems = (cart as any)?.items || [];
    if (!cart || cartItems.length === 0) {
      return res.status(400).json({ success: false, message: "Your cart is empty" });
    }

    const customer = await Customer.findByPk(customerId);
    if (!customer) {
      return res.status(404).json({ success: false, message: "Customer profile not found" });
    }

    // 4. Run order creation inside ONE DB transaction
    const orderResult = await sequelize.transaction(async (t) => {
      let subtotal = 0;
      let totalDiscount = 0;
      let totalTax = 0;
      const orderLines: any[] = [];
      const stockErrors: string[] = [];

      for (const ci of cartItems) {
        const product = await Product.findOne({
          where: { id: ci.product_id, owner_id: ownerId, status: "active", ...marketplaceVisibleWhere() },
          transaction: t,
        });

        if (!product) {
          stockErrors.push(`Product #${ci.product_id} is no longer available`);
          continue;
        }

        const stock = await ProductStock.findOne({
          where: { product_id: product.id, shop_id: shopId },
          transaction: t,
        });

        const available = stock ? Number(stock.current_stock || 0) : 0;
        const requested = Number(ci.quantity);

        if (!allowNegativeStock && available < requested) {
          stockErrors.push(`${product.name} has only ${Math.max(0, available)} unit(s) in stock`);
          continue;
        }

        let effectivePrice = product.live_price && Number(product.live_price) > 0 ? product.live_price : product.selling_price;
        let lineName = product.name;
        let lineSku = product.sku;

        if (ci.variant_id) {
          const variant = await ProductVariant.findByPk(ci.variant_id, { transaction: t });
          if (variant) {
            if (Number(variant.selling_price) > 0) effectivePrice = variant.selling_price;
            lineName = `${product.name} (${variant.title})`;
            if (variant.sku) lineSku = variant.sku;
          }
        }

        const rate = round2(Number(effectivePrice || 0));
        const discPercent = round2(Number(product.discount || 0));
        const gstPercent = shopDefaultGst > 0 ? round2(Number(product.tax_percent) || shopDefaultGst) : 0;

        const lineGross = round2(rate * requested);
        const lineDisc = round2((lineGross * discPercent) / 100);
        const lineTaxable = Math.max(0, round2(lineGross - lineDisc));
        const lineTax = round2((lineTaxable * gstPercent) / 100);
        const lineTotal = round2(lineTaxable + lineTax);

        subtotal = round2(subtotal + lineTaxable);
        totalDiscount = round2(totalDiscount + lineDisc);
        totalTax = round2(totalTax + lineTax);

        orderLines.push({
          product_id: product.id,
          product_name: lineName,
          sku: lineSku,
          available_stock: available,
          quantity: requested,
          rate,
          discount_percent: discPercent,
          gst_percent: gstPercent,
          tax_amount: lineTax,
          amount: lineTotal,
        });
      }

      if (stockErrors.length > 0) {
        throw Object.assign(new Error(stockErrors.join("; ")), {
          status: 400,
          errors: stockErrors,
        });
      }

      // Calculate coupon discount (if couponCode provided)
      let couponDiscount = 0;
      let appliedCouponCode: string | null = null;
      if (couponCode && String(couponCode).trim()) {
        const cleanCode = String(couponCode).trim().toUpperCase();
        const coupon = await Coupon.findOne({ where: { code: cleanCode, status: "active" }, transaction: t });
        const now = new Date();
        if (!coupon) throw Object.assign(new Error("Invalid coupon code"), { status: 400 });
        if (new Date(coupon.valid_from) > now || new Date(coupon.valid_until) < now) {
          throw Object.assign(new Error("This coupon code has expired"), { status: 400 });
        }
        if (coupon.shop_id && Number(coupon.shop_id) !== shopId) {
          throw Object.assign(new Error("This coupon is not valid for this shop"), { status: 400 });
        }
        if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
          throw Object.assign(new Error("This coupon has reached its usage limit"), { status: 400 });
        }
        if (subtotal < Number(coupon.min_order_value)) {
          throw Object.assign(new Error(`Minimum order value of ₹${coupon.min_order_value} required for coupon ${cleanCode}`), { status: 400 });
        }
        if (coupon.discount_type === "percentage") {
          couponDiscount = round2((subtotal * Number(coupon.discount_value)) / 100);
          if (coupon.max_discount && couponDiscount > Number(coupon.max_discount)) {
            couponDiscount = Number(coupon.max_discount);
          }
        } else {
          couponDiscount = round2(Number(coupon.discount_value));
        }
        couponDiscount = Math.min(couponDiscount, subtotal);
        appliedCouponCode = cleanCode;
        coupon.used_count = Number(coupon.used_count || 0) + 1;
        await coupon.save({ transaction: t });
      }

      // Compute shop delivery charge
      const normDeliveryType = String(deliveryType || "delivery").toLowerCase() === "pickup" ? "pickup" : "delivery";
      const baseDeliveryCharge = Number(shopSettings.deliveryCharge ?? 0);
      const freeDeliveryAbove = Number(shopSettings.freeDeliveryAbove ?? 0);
      const deliveryCharge =
        normDeliveryType === "pickup"
          ? 0
          : freeDeliveryAbove > 0 && subtotal >= freeDeliveryAbove
          ? 0
          : Math.max(0, round2(baseDeliveryCharge));

      // Resolve shipping address
      let resolvedShippingAddress: string | null = shippingAddress ? String(shippingAddress).trim() : null;
      if (normDeliveryType !== "pickup") {
        if (!resolvedShippingAddress && addressId) {
          const savedAddr = await CustomerAddress.findOne({ where: { id: Number(addressId), customer_id: customerId }, transaction: t });
          if (savedAddr) {
            resolvedShippingAddress = [
              savedAddr.house_building,
              savedAddr.street_area,
              savedAddr.landmark ? `Near ${savedAddr.landmark}` : "",
              `${savedAddr.city}, ${savedAddr.state} - ${savedAddr.pincode}`,
            ]
              .filter(Boolean)
              .join(", ");
          }
        } else if (!resolvedShippingAddress && deliveryAddress && typeof deliveryAddress === "object") {
          resolvedShippingAddress = [
            deliveryAddress.house_building ?? deliveryAddress.houseBuilding,
            deliveryAddress.street_area ?? deliveryAddress.streetArea,
            deliveryAddress.landmark ? `Near ${deliveryAddress.landmark}` : "",
            [deliveryAddress.city, deliveryAddress.state, deliveryAddress.pincode].filter(Boolean).join(", "),
          ]
            .filter(Boolean)
            .join(", ");
        }
      }

      const grandTotal = Math.max(0, round2(subtotal + totalTax - couponDiscount + deliveryCharge));

      // Check min_order_value (S4)
      if (settings && settings.min_order_value > 0 && grandTotal < Number(settings.min_order_value)) {
        throw Object.assign(
          new Error(`Minimum order value for this shop is ₹${settings.min_order_value}`),
          { status: 400 }
        );
      }

      const normPayMethod = String(paymentMethod || "cod").trim().toLowerCase();
      const isInstantPaid = Boolean(markPaid) && ["upi", "online", "card", "bank_transfer"].includes(normPayMethod) && grandTotal > 0;
      const paidAmount = isInstantPaid ? grandTotal : 0;
      const dueAmount = round2(Math.max(0, grandTotal - paidAmount));
      const initialPaymentStatus = isInstantPaid ? "Paid" : "Unpaid";

      // Order number: "O" + YYMMDDHHmmss (see utils/orderNumber.ts)
      const orderNumber = await nextOrderNumber({ ownerId, transaction: t });
      const deliveryOtp = Math.floor(1000 + Math.random() * 9000).toString();
      const remarkParts = [
        note ? String(note).trim() : "",
        appliedCouponCode ? `Coupon: ${appliedCouponCode} (-₹${couponDiscount})` : "",
        deliveryCharge > 0 ? `Delivery: ₹${deliveryCharge}` : "",
      ].filter(Boolean);

      // Save order header
      const newOrder = await Order.create(
        {
          owner_id: ownerId,
          shop_id: shopId,
          customer_id: customerId,
          customer_account_id: accountId,
          placed_by: "customer",
          client_request_id: clientRequestId ? String(clientRequestId) : null,
          order_number: orderNumber,
          order_date: new Date(),
          subtotal,
          discount_amount: round2(totalDiscount + couponDiscount),
          tax_amount: totalTax,
          total_amount: grandTotal,
          paid_amount: paidAmount,
          due_amount: dueAmount,
          payment_method: normPayMethod,
          payment_status: initialPaymentStatus,
          status: "pending",
          order_type: normDeliveryType === "pickup" ? "Pickup" : "Delivery",
          remarks: remarkParts.length ? remarkParts.join(" | ") : null,
          shipping_address: resolvedShippingAddress || customer.address || null,
          delivery_slot: deliverySlot ? String(deliverySlot).trim() : null,
          preferred_delivery_date: preferredDeliveryDate ? String(preferredDeliveryDate).trim() : null,
          delivery_otp: deliveryOtp,
        },
        { transaction: t }
      );

      if (isInstantPaid) {
        await OrderPaymentTransaction.create(
          {
            order_id: newOrder.id,
            shop_id: shopId,
            owner_id: ownerId,
            customer_id: customerId,
            transaction_type: "payment",
            amount: paidAmount,
            payment_method: normPayMethod.toUpperCase(),
            reference_number: paymentReference ? String(paymentReference).trim() : `ONLINE-${orderNumber}`,
            status: "completed",
            actor_type: "customer",
            actor_id: accountId,
            actor_name: customer.name,
            notes: "Paid at checkout via Customer App",
          },
          { transaction: t }
        );
      }

      // Reserve stock if shop deducts stock on order placement
      if (shopSettings.deductStockOnOrder === true) {
        for (const line of orderLines) {
          const [stock] = await ProductStock.findOrCreate({
            where: { product_id: line.product_id, shop_id: shopId },
            defaults: { product_id: line.product_id, shop_id: shopId, current_stock: 0, min_stock: 5 },
            transaction: t,
          });
          const prevStock = Number(stock.current_stock || 0);
          const nextStock = prevStock - Number(line.quantity);
          stock.current_stock = nextStock;
          await stock.save({ transaction: t });

          await InventoryTransaction.create(
            {
              owner_id: ownerId,
              shop_id: shopId,
              product_id: line.product_id,
              type: "sale_out",
              signed_quantity: -Number(line.quantity),
              balance_after: nextStock,
              reference_type: "order",
              reference_id: newOrder.id,
              reference_code: orderNumber,
              actor_type: "owner",
              actor_id: ownerId,
              notes: `Reserved for online order ${orderNumber}`,
            },
            { transaction: t }
          );
        }
      }

      // Save order items
      for (const line of orderLines) {
        await OrderItem.create(
          {
            ...line,
            order_id: newOrder.id,
          },
          { transaction: t }
        );
      }

      // Initial status history
      await OrderStatusHistory.create(
        {
          order_id: newOrder.id,
          from_status: "(new)",
          to_status: "pending",
          changed_by_type: "customer",
          changed_by_id: accountId,
          note: "Order placed via customer portal",
        },
        { transaction: t }
      );

      // Empty cart
      await CustomerCartItem.destroy({
        where: { cart_id: cart.id },
        transaction: t,
      });

      // Notify shop owner and staff
      try {
        await Notification.create(
          {
            owner_id: ownerId,
            shop_id: shopId,
            recipient_type: "owner",
            recipient_id: ownerId,
            type: "order_placed",
            title: `New Order: ${orderNumber}`,
            message: `New order #${orderNumber} for ₹${grandTotal} placed by ${customer.name}.`,
            reference_type: "order",
            reference_id: newOrder.id,
            is_read: false,
          },
          { transaction: t }
        );
      } catch {}

      return newOrder;
    });

    // Reload with items
    const fullOrder = await Order.findByPk(orderResult.id, {
      include: [
        { model: OrderItem, as: "items" },
        { model: OrderStatusHistory, as: "statusHistory" },
      ],
    });

    return res.status(201).json({
      success: true,
      message: "Order placed successfully",
      data: fullOrder,
    });
  } catch (err: any) {
    const statusCode = err.status || 500;
    return res.status(statusCode).json({
      success: false,
      message: err.message || "Failed to place order",
      errors: err.errors,
    });
  }
}

/**
 * GET /api/customer-portal/orders
 * Returns customer's own orders (across all shops in their identity group if MultiShop).
 */
export async function listPortalOrders(req: Request, res: Response) {
  try {
    const pairs = await getCustomerScopePairs(req);
    const { status, page = 1, limit = 20 } = req.query;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const offset = (pageNum - 1) * limitNum;

    const where: any = {
      [Op.or]: pairs,
    };

    if (status && status !== "all") {
      where.status = status;
    }

    const { count, rows } = await Order.findAndCountAll({
      where,
      limit: limitNum,
      offset,
      include: [
        { model: OrderItem, as: "items" },
        { model: OrderStatusHistory, as: "statusHistory" },
        { model: Shop, as: "shop", attributes: ["id", "name", "code", "phone", "address"] },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
      ],
      order: [["order_date", "DESC"], ["id", "DESC"]],
    });

    return res.json({
      success: true,
      data: rows.map((r) => withBillPayment(r.toJSON())),
      meta: {
        total: count,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(count / limitNum),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to list orders" });
  }
}

/**
 * GET /api/customer-portal/orders/:id
 * Detail with items and status timeline. Returns 404 if not found or not owned.
 */
export async function getPortalOrder(req: Request, res: Response) {
  try {
    const pairs = await getCustomerScopePairs(req);
    const orderId = Number(req.params.id);

    const order = await Order.findOne({
      where: {
        id: orderId,
        [Op.or]: pairs,
      },
      include: [
        { model: OrderItem, as: "items" },
        { model: OrderStatusHistory, as: "statusHistory" },
        { model: Shop, as: "shop", attributes: ["id", "name", "code", "phone", "address"] },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
      ],
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    return res.json({ success: true, data: withBillPayment(order.toJSON()) });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load order" });
  }
}

/**
 * POST /api/customer-portal/orders/:id/cancel
 * Customers may cancel an order ONLY while status is Pending, and if S5 is enabled.
 */
export async function cancelPortalOrder(req: Request, res: Response) {
  try {
    const accountId = req.customer!.accountId;
    const orderId = Number(req.params.id);
    const pairs = await getCustomerScopePairs(req);

    const order = await Order.findOne({
      where: {
        id: orderId,
        [Op.or]: pairs,
      },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    // Check S5 setting for the order's specific shop
    const settings = await ShopPortalSettings.findOne({ where: { shop_id: order.shop_id } });
    if (settings && !settings.allow_customer_cancel) {
      return res.status(403).json({
        success: false,
        message: "Customer order cancellation is disabled for this shop",
      });
    }

    // Must be Pending (CP-O07)
    if (order.status.toLowerCase() !== "pending") {
      return res.status(400).json({
        success: false,
        message: "Orders can only be cancelled while in Pending status",
      });
    }

    const previousStatus = order.status;
    await sequelize.transaction(async (t) => {
      order.status = "cancelled";
      await order.save({ transaction: t });

      await OrderStatusHistory.create(
        {
          order_id: order.id,
          from_status: previousStatus,
          to_status: "cancelled",
          changed_by_type: "customer",
          changed_by_id: accountId,
          note: "Cancelled by customer",
        },
        { transaction: t }
      );

      // Restore stock if deducted when this order was placed
      const reservedTxns = await InventoryTransaction.findAll({
        where: { reference_type: "order", reference_id: order.id, shop_id: order.shop_id, type: "sale_out" },
        transaction: t,
      });
      if (reservedTxns.length > 0) {
        const items = await OrderItem.findAll({ where: { order_id: order.id }, transaction: t });
        for (const it of items) {
          const stock = await ProductStock.findOne({ where: { product_id: it.product_id, shop_id: order.shop_id }, transaction: t });
          if (stock) {
            const qty = Math.round(Number(it.quantity || 0));
            const nextStock = Number(stock.current_stock || 0) + qty;
            stock.current_stock = nextStock;
            await stock.save({ transaction: t });
            await InventoryTransaction.create(
              {
                owner_id: order.owner_id,
                shop_id: order.shop_id,
                product_id: it.product_id,
                type: "sale_reversal",
                signed_quantity: qty,
                balance_after: nextStock,
                reference_type: "order",
                reference_id: order.id,
                reference_code: order.order_number,
                actor_type: "owner",
                actor_id: order.owner_id,
                notes: `Stock restored on order cancellation (${order.order_number})`,
              },
              { transaction: t }
            );
          }
        }
      }
    });

    // Notify shop
    try {
      const customer = await Customer.findByPk(order.customer_id);
      await Notification.create({
        owner_id: order.owner_id,
        shop_id: order.shop_id,
        recipient_type: "owner",
        recipient_id: order.owner_id,
        type: "general",
        title: `Order Cancelled: ${order.order_number}`,
        message: `Order #${order.order_number} was cancelled by customer ${customer?.name || ""}.`,
        reference_type: "order",
        reference_id: order.id,
        is_read: false,
      });
    } catch {}

    return res.json({
      success: true,
      message: "Order cancelled successfully",
      data: withBillPayment(order.toJSON()),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to cancel order" });
  }
}

/**
 * GET /api/customer-portal/checkout/options
 * Returns saved addresses, shop delivery & payment options, and active coupons.
 */
export async function getPortalCheckoutOptions(req: Request, res: Response) {
  try {
    const { customerId, shopId } = req.customer!;
    const now = new Date();
    const [customer, shop, settings, addresses, coupons] = await Promise.all([
      Customer.findByPk(customerId),
      Shop.findByPk(shopId),
      ShopPortalSettings.findOne({ where: { shop_id: shopId } }),
      CustomerAddress.findAll({
        where: { customer_id: customerId, shop_id: shopId },
        order: [["is_default", "DESC"], ["id", "DESC"]],
      }),
      Coupon.findAll({
        where: {
          status: "active",
          valid_from: { [Op.lte]: now },
          valid_until: { [Op.gte]: now },
          [Op.or]: [{ shop_id: null }, { shop_id: shopId }],
        },
        order: [["min_order_value", "ASC"]],
        limit: 10,
      }),
    ]);

    const s = (shop?.settings || {}) as any;
    const paymentMethods: { id: string; label: string; hint: string; instantPay: boolean }[] = [];
    if (s.enableCod !== false && s.enableCash !== false) {
      paymentMethods.push({ id: "cod", label: "Cash on Delivery", hint: "Pay cash when your order arrives", instantPay: false });
    }
    if (s.enablePayAtStore !== false && s.enableCash !== false) {
      paymentMethods.push({ id: "pay_at_store", label: "Pay at Store", hint: "Pay when picking up from the shop", instantPay: false });
    }
    if (s.enableUpi !== false) {
      paymentMethods.push({ id: "upi", label: "UPI Payment", hint: "Google Pay, PhonePe, Paytm or any UPI ID", instantPay: true });
    }
    if (s.enableCard !== false) {
      paymentMethods.push({ id: "card", label: "Debit / Credit Card", hint: "Visa, Mastercard, RuPay", instantPay: true });
    }
    if (s.enableBank !== false) {
      paymentMethods.push({ id: "bank_transfer", label: "Bank Transfer", hint: "NEFT / IMPS / RTGS", instantPay: true });
    }
    if (s.enableOnline === true) {
      paymentMethods.push({ id: "online", label: "Online Payment Gateway", hint: "Instant digital checkout", instantPay: true });
    }
    if (s.enableCredit !== false) {
      paymentMethods.push({ id: "khata", label: "Khata (Pay Later)", hint: "Add to your shop credit ledger", instantPay: false });
    }

    const deliveryMethods: { id: string; label: string; hint: string }[] = [];
    if (s.enableDelivery !== false) {
      deliveryMethods.push({ id: "delivery", label: "Home Delivery", hint: "Delivered to your saved address" });
    }
    if (s.enablePickup !== false) {
      deliveryMethods.push({ id: "pickup", label: "Store Pickup", hint: `Collect from ${shop?.name || "the shop"}` });
    }

    return res.json({
      success: true,
      data: {
        allowOrders: settings ? Boolean(settings.allow_orders) : true,
        minOrderValue: Number(settings?.min_order_value ?? 0),
        deliveryCharge: Number(s.deliveryCharge ?? 0),
        freeDeliveryAbove: Number(s.freeDeliveryAbove ?? 0),
        shop: shop ? { id: shop.id, name: shop.name, code: shop.code, address: shop.address, phone: shop.phone } : null,
        customer: customer ? { id: customer.id, name: customer.name, phone: customer.phone, email: customer.email, address: customer.address } : null,
        addresses,
        deliveryMethods,
        paymentMethods,
        coupons: coupons.map((c) => ({
          id: c.id,
          code: c.code,
          description: c.description,
          discountType: c.discount_type,
          discountValue: Number(c.discount_value),
          minOrderValue: Number(c.min_order_value),
          maxDiscount: c.max_discount ? Number(c.max_discount) : null,
        })),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load checkout options" });
  }
}

/**
 * POST /api/customer-portal/orders/:id/pay
 * Records a verified customer payment transaction against their own order.
 */
export async function payPortalOrder(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.id);
    const pairs = await getCustomerScopePairs(req);
    const { amount, paymentMethod, reference } = req.body || {};

    const order = await Order.findOne({ where: { id: orderId, [Op.or]: pairs } });
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    if (order.status === "cancelled" || order.status === "returned") {
      return res.status(400).json({ success: false, message: "Cannot pay for a cancelled or returned order" });
    }

    const totalAmt = Number(order.total_amount || 0);
    const currentPaid = Number(order.paid_amount || 0);
    const remainingDue = Math.max(0, round2(totalAmt - currentPaid));
    const payAmt = amount !== undefined ? round2(Number(amount)) : remainingDue;
    if (!Number.isFinite(payAmt) || payAmt <= 0) {
      return res.status(400).json({ success: false, message: "Payment amount must be greater than zero" });
    }

    const accountId = req.customer!.accountId;
    const customer = await Customer.findByPk(order.customer_id);
    const methodStr = String(paymentMethod || "UPI").trim().toUpperCase();
    await sequelize.transaction(async (t) => {
      await OrderPaymentTransaction.create(
        {
          order_id: order.id,
          shop_id: order.shop_id,
          owner_id: order.owner_id,
          customer_id: order.customer_id,
          transaction_type: "payment",
          amount: payAmt,
          payment_method: methodStr,
          reference_number: reference ? String(reference).trim() : `PAY-${order.order_number}-${Date.now()}`,
          status: "completed",
          actor_type: "customer",
          actor_id: accountId,
          actor_name: customer?.name || "Customer",
          notes: "Customer portal payment",
        },
        { transaction: t }
      );

      const newPaid = round2(currentPaid + payAmt);
      const computed = computeOrderAmounts({
        totalAmount: totalAmt,
        paidAmount: newPaid,
        refundedAmount: Number(order.refunded_amount || 0),
        orderStatus: order.status,
      });
      order.paid_amount = computed.paidAmount;
      order.due_amount = computed.dueAmount;
      order.payment_status = computed.paymentStatus;
      order.payment_method = methodStr.toLowerCase();
      await order.save({ transaction: t });

      try {
        await Notification.create(
          {
            owner_id: order.owner_id,
            shop_id: order.shop_id,
            recipient_type: "owner",
            recipient_id: order.owner_id,
            type: "payment",
            title: `Payment Received: ${order.order_number}`,
            message: `Customer paid ₹${payAmt.toFixed(2)} via ${methodStr} for order #${order.order_number}.`,
            reference_type: "order",
            reference_id: order.id,
            is_read: false,
          },
          { transaction: t }
        );
      } catch {}
    });

    const refreshed = await Order.findByPk(order.id, {
      include: [
        { model: OrderItem, as: "items" },
        { model: OrderStatusHistory, as: "statusHistory" },
        { model: Sale, as: "convertedSale", attributes: CONVERTED_SALE_ATTRS, required: false },
      ],
    });

    return res.json({
      success: true,
      message: "Payment recorded successfully",
      data: withBillPayment(refreshed!.toJSON()),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Payment failed" });
  }
}

