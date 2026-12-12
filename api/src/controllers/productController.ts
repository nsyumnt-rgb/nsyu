import { Request, Response } from "express";
import { onProductPriceDropped } from "../utils/messaging/hooks";
import { PRODUCT_VISIBILITIES, isProductVisibility, visibilityColumnReady } from "../utils/productVisibility";
import fs from "fs";
import path from "path";
import {
  sequelize,
  Product,
  ProductImage,
  ProductStock,
  InventoryTransaction,
  SaleItem,
  OrderItem,
  CustomerCartItem,
  PurchaseItem,
  Category,
  Subcategory,
  Shop,
  ProductVariant,
  Supplier,
  MobileModel,
  ProductMobileModel,
  ProductBoxStock,
  ProductGroup,
} from "../models";
import { Transaction, Op } from "sequelize";
import { ALLOWED_UNITS, resolveOrCreateProductGroup } from "../utils/mobileInventoryConfig";
import { normalizeBoxCode, normalizeRackCode } from "../utils/boxStock";
import { getAllowedFields, stripFields } from "../middleware/permission";
import { removeImage, saveImage } from "../utils/mediaStorage";

const MAX_IMAGES_PER_PRODUCT = 8;
import { recordStockMovement } from "../utils/inventory";
import { logAudit } from "../utils/audit";

import {
  parseSpreadsheetBuffer,
  parseProductsCsv,
  previewProductImport,
  executeProductImport,
} from "../utils/productImporter";
import { orderedImagesInclude, PRODUCT_IMAGE_ORDER } from "../utils/productImageOrder";

/** Syncs many-to-many mobile model compatibility links for a product inside a DB transaction. */
async function syncProductCompatibility(params: {
  ownerId: number;
  productId: number;
  modelIds?: number[];
  modelNames?: string[];
  transaction: Transaction;
}) {
  const { ownerId, productId, modelIds, modelNames, transaction } = params;
  if (modelIds === undefined && modelNames === undefined) return;

  const resolvedIds = new Set<number>();
  if (Array.isArray(modelIds) && modelIds.length > 0) {
    const valid = await MobileModel.findAll({
      where: { id: modelIds.map(Number).filter((n) => Number.isFinite(n) && n > 0), owner_id: ownerId },
      transaction,
    });
    valid.forEach((m) => resolvedIds.add(m.id));
  }
  if (Array.isArray(modelNames) && modelNames.length > 0) {
    const cleanNames = modelNames.map((n) => String(n || "").trim()).filter(Boolean);
    if (cleanNames.length > 0) {
      const allOwnerModels = await MobileModel.findAll({ where: { owner_id: ownerId }, transaction });
      const byLower = new Map(allOwnerModels.map((m) => [m.name.trim().toLowerCase(), m]));
      for (const nm of cleanNames) {
        let found = byLower.get(nm.toLowerCase());
        if (!found) {
          throw Object.assign(new Error(`Unknown mobile model: "${nm}"`), { status: 400 });
        }
        resolvedIds.add(found.id);
      }
    }
  }

  await ProductMobileModel.destroy({ where: { owner_id: ownerId, product_id: productId }, transaction });
  if (resolvedIds.size > 0) {
    await ProductMobileModel.bulkCreate(
      Array.from(resolvedIds).map((mobile_model_id) => ({
        owner_id: ownerId,
        product_id: productId,
        mobile_model_id,
      })),
      { transaction }
    );
  }
}

/**
 * OWNER-SIDE product create. Product itself is owner-level (see
 * models/Product.ts for why); an optional opening_stock + shop_id
 * can be supplied to seed the first shop's stock immediately via
 * the normal "opening" ledger entry — so a brand-new product still
 * has a clean, auditable stock history from day one instead of a
 * silently-set number.
 */
export async function createProduct(req: Request, res: Response) {
  const {
    name,
    product_code,
    sku,
    barcode,
    category_id,
    subcategory_id,
    product_group_id,
    brand,
    unit,
    description,
    purchase_price,
    selling_price,
    live_price,
    mrp,
    discount,
    tax_percent,
    opening_stock, // optional: { shopId, quantity } or number
    min_stock,
    max_stock,
    supplier_id,
    video_url,
    status,
    visibility,
    category_attributes,
    compatible_model_ids,
    compatible_models,
    box_number,
    rack_number,
  } = req.body;

  if (!name || !sku) {
    return res.status(400).json({ success: false, message: "name and sku are required" });
  }
  if (
    Number(selling_price) < 0 ||
    Number(purchase_price) < 0 ||
    Number(mrp) < 0 ||
    (live_price !== undefined && live_price !== null && live_price !== "" && Number(live_price) < 0)
  ) {
    return res.status(400).json({ success: false, message: "Prices cannot be negative" });
  }
  if (discount !== undefined && (discount < 0 || discount > 100)) {
    return res.status(400).json({ success: false, message: "discount must be between 0 and 100" });
  }
  const normUnit = unit ? String(unit).trim().toUpperCase() : "PCS";
  if (!ALLOWED_UNITS.includes(normUnit)) {
    return res.status(400).json({ success: false, message: `Invalid unit '${unit}'. Allowed: ${ALLOWED_UNITS.join(", ")}` });
  }
  if (min_stock !== undefined && min_stock !== null && Number(min_stock) < 0) {
    return res.status(400).json({ success: false, message: "Minimum stock cannot be negative" });
  }
  if (max_stock !== undefined && max_stock !== null && max_stock !== "" && Number(max_stock) < 0) {
    return res.status(400).json({ success: false, message: "Maximum stock cannot be negative" });
  }

  if (category_id) {
    const cat = await Category.findOne({ where: { id: Number(category_id), owner_id: req.auth!.ownerId } });
    if (!cat) return res.status(400).json({ success: false, message: "Selected category not found" });
    if (cat.status !== "active") {
      return res.status(400).json({ success: false, message: `Category "${cat.name}" is inactive` });
    }
  }

  const existingSku = await Product.findOne({ where: { owner_id: req.auth!.ownerId, sku: String(sku).trim() } });
  if (existingSku) {
    return res.status(409).json({ success: false, message: "A product with this SKU already exists" });
  }

  const openingQty =
    opening_stock && typeof opening_stock === "object"
      ? Number(opening_stock.quantity || 0)
      : Number(opening_stock || 0);
  const openingShopId =
    opening_stock && typeof opening_stock === "object" && opening_stock.shopId
      ? Number(opening_stock.shopId)
      : req.auth!.shopId || Number(req.body.shopId || 0);

  if (openingQty < 0 || !Number.isFinite(openingQty)) {
    return res.status(400).json({ success: false, message: "Opening stock cannot be negative" });
  }

  try {
    const result = await sequelize.transaction(async (t) => {
      const resolvedGroup = await resolveOrCreateProductGroup({
        ownerId: req.auth!.ownerId,
        productGroupId: product_group_id ? Number(product_group_id) : undefined,
        companyName: product_group_id ? undefined : (brand ? String(brand).trim() : undefined),
        transaction: t,
      });

      const product = await Product.create(
        {
          owner_id: req.auth!.ownerId,
          name: String(name).trim(),
          product_code: product_code ? String(product_code).trim() : null,
          sku: String(sku).trim(),
          barcode: barcode ? String(barcode).trim() : undefined,
          category_id: category_id || null,
          subcategory_id: subcategory_id || null,
          product_group_id: resolvedGroup?.id ?? null,
          brand: resolvedGroup?.name ?? (brand ? String(brand).trim() : undefined),
          unit: normUnit,
          description: description ? String(description).trim() : undefined,
          purchase_price: purchase_price || 0,
          selling_price: selling_price || 0,
          live_price: live_price !== undefined && live_price !== null && live_price !== "" ? Number(live_price) : null,
          mrp: mrp || 0,
          discount: discount || 0,
          tax_percent: tax_percent || 0,
          opening_stock: Math.max(0, Math.trunc(openingQty)),
          min_stock: min_stock || 0,
          max_stock: max_stock !== undefined && max_stock !== null && max_stock !== "" ? Number(max_stock) : null,
          supplier_id: supplier_id || null,
          status: status === "inactive" ? "inactive" : "active",
          visibility: visibility && isProductVisibility(visibility) ? visibility : "both",
          video_url: video_url || null,
          category_attributes: category_attributes && typeof category_attributes === "object" ? category_attributes : null,
        },
        { transaction: t }
      );

      if (!product.product_code) {
        product.product_code = `PRD-${String(product.id).padStart(6, "0")}`;
        await product.save({ transaction: t });
      }

      if (openingShopId && openingQty > 0) {
        await recordStockMovement({
          ownerId: req.auth!.ownerId,
          shopId: openingShopId,
          productId: product.id,
          type: "opening",
          quantity: Math.trunc(openingQty),
          actorType: req.auth!.isOwner ? "owner" : "employee",
          actorId: req.auth!.isOwner ? req.auth!.ownerId : req.auth!.employeeId!,
          notes: "Opening stock on product creation",
          boxNumber: box_number || null,
          rackNumber: rack_number || null,
          externalTransaction: t,
        });
      }

      await syncProductCompatibility({
        ownerId: req.auth!.ownerId,
        productId: product.id,
        modelIds: compatible_model_ids,
        modelNames: compatible_models,
        transaction: t,
      });

      return product;
    });

    await logAudit({ req, module: "products", action: "create", entityType: "Product", entityId: result.id });

    return res.status(201).json({ success: true, data: result });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Failed to create product" });
  }
}

export async function updateProduct(req: Request, res: Response) {
  const productId = Number(req.params.productId);
  const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  const fields = [
    "name", "product_code", "barcode", "category_id", "subcategory_id", "brand", "unit", "description",
    "purchase_price", "selling_price", "live_price", "mrp", "discount", "tax_percent",
    "min_stock", "max_stock", "supplier_id", "status", "video_url", "category_attributes",
  ] as const;

  if (req.body.sku !== undefined && String(req.body.sku).trim() !== product.sku) {
    const newSku = String(req.body.sku).trim();
    if (!newSku) return res.status(400).json({ success: false, message: "SKU cannot be empty" });
    const clash = await Product.findOne({ where: { owner_id: req.auth!.ownerId, sku: newSku } });
    if (clash && clash.id !== product.id) {
      return res.status(409).json({ success: false, message: "A product with this SKU already exists" });
    }
    product.sku = newSku;
  }

  if (req.body.category_id !== undefined && req.body.category_id !== null && req.body.category_id !== "") {
    const cat = await Category.findOne({ where: { id: Number(req.body.category_id), owner_id: req.auth!.ownerId } });
    if (!cat) return res.status(400).json({ success: false, message: "Selected category not found" });
    if (cat.status !== "active" && Number(req.body.category_id) !== Number(product.category_id)) {
      return res.status(400).json({ success: false, message: `Category "${cat.name}" is inactive` });
    }
  }

  if (req.body.unit !== undefined) {
    const u = String(req.body.unit).trim().toUpperCase();
    if (!ALLOWED_UNITS.includes(u)) {
      return res.status(400).json({ success: false, message: `Invalid unit '${req.body.unit}'` });
    }
    req.body.unit = u;
  }

  if (req.body.visibility !== undefined) {
    if (!isProductVisibility(req.body.visibility)) {
      return res.status(400).json({ success: false, message: `visibility must be one of: ${PRODUCT_VISIBILITIES.join(", ")}` });
    }
    if (visibilityColumnReady()) product.visibility = req.body.visibility;
  }

  const priceFields = ["purchase_price", "selling_price", "live_price", "mrp"] as const;
  const previousSellingPrice = Number(product.selling_price);
  const oldPrices: Record<string, number> = {};
  const newPrices: Record<string, number> = {};

  for (const f of fields) {
    if (req.body[f] !== undefined) {
      const incomingVal = f === "live_price" || f === "max_stock"
        ? (req.body[f] === "" || req.body[f] === null ? null : Number(req.body[f]))
        : req.body[f];

      if ((priceFields as readonly string[]).includes(f) && Number(incomingVal) !== Number(product[f])) {
        oldPrices[f] = Number(product[f]);
        newPrices[f] = Number(incomingVal);
      }
      (product as any)[f] = incomingVal;
    }
  }

  if (
    Number(product.selling_price) < 0 ||
    Number(product.purchase_price) < 0 ||
    Number(product.mrp) < 0 ||
    (product.live_price !== null && product.live_price !== undefined && Number(product.live_price) < 0)
  ) {
    return res.status(400).json({ success: false, message: "Prices cannot be negative" });
  }

  try {
    await sequelize.transaction(async (t) => {
      if (req.body.product_group_id !== undefined || req.body.brand !== undefined) {
        const resolvedGroup = await resolveOrCreateProductGroup({
          ownerId: req.auth!.ownerId,
          productGroupId: req.body.product_group_id ? Number(req.body.product_group_id) : undefined,
          companyName: req.body.brand ? String(req.body.brand).trim() : undefined,
          transaction: t,
        });
        if (resolvedGroup) {
          product.product_group_id = resolvedGroup.id;
          product.brand = resolvedGroup.name;
        } else if (req.body.product_group_id === null || req.body.product_group_id === "") {
          product.product_group_id = null;
        }
      }
      await product.save({ transaction: t });
      await syncProductCompatibility({
        ownerId: req.auth!.ownerId,
        productId: product.id,
        modelIds: req.body.compatible_model_ids,
        modelNames: req.body.compatible_models,
        transaction: t,
      });
    });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Failed to update product" });
  }

  await logAudit({ req, module: "products", action: "update", entityType: "Product", entityId: product.id });

  // Separately, an explicit "price_change" audit entry with old/new values whenever
  // purchase_price/selling_price/mrp actually changed — see AUDIT LOG spec requirement.
  if (Object.keys(newPrices).length > 0) {
    await logAudit({
      req,
      module: "products",
      action: "price_change",
      entityType: "Product",
      entityId: product.id,
      oldValue: oldPrices,
      newValue: newPrices,
    });
    if (newPrices.selling_price !== undefined) onProductPriceDropped(product, previousSellingPrice, req.auth!.shopId);
  }

  return res.json({ success: true, data: product });
}

/** Owner/employee view — full data including price, profit, supplier, stock, location, compatibility, boxes. */
export async function listProductsOwnerView(req: Request, res: Response) {
  const limit = req.query.limit ? Math.min(Math.max(Number(req.query.limit), 1), 1000) : undefined;
  const offset = req.query.offset ? Math.max(Number(req.query.offset), 0) : undefined;
  const statusFilter = req.query.status ? String(req.query.status) : "all";
  const targetShopId = req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId;

  const where: any = { owner_id: req.auth!.ownerId };
  if (statusFilter !== "all") {
    where.status = statusFilter;
  }
  if (req.query.categoryId) where.category_id = Number(req.query.categoryId);
  if (req.query.productGroupId) where.product_group_id = Number(req.query.productGroupId);
  if (req.query.brand || req.query.company) where.brand = String(req.query.company || req.query.brand);

  let restrictedIds: Set<number> | null = null;
  const intersectIds = (ids: number[]) => {
    const next = new Set(ids);
    if (restrictedIds === null) {
      restrictedIds = next;
    } else {
      restrictedIds = new Set(Array.from(restrictedIds).filter((id) => next.has(id)));
    }
  };

  if (req.query.mobileModelId) {
    const links = await ProductMobileModel.findAll({
      where: { owner_id: req.auth!.ownerId, mobile_model_id: Number(req.query.mobileModelId) },
      attributes: ["product_id"],
    });
    intersectIds(links.map((l) => l.product_id));
  }

  if (req.query.boxNumber || req.query.rackNumber) {
    const boxWhere: any = { owner_id: req.auth!.ownerId };
    if (targetShopId) boxWhere.shop_id = targetShopId;
    if (req.query.boxNumber) boxWhere.box_number = normalizeBoxCode(String(req.query.boxNumber));
    if (req.query.rackNumber) boxWhere.rack_number = normalizeRackCode(String(req.query.rackNumber));
    const boxes = await ProductBoxStock.findAll({
      where: { ...boxWhere, quantity: { [Op.gt]: 0 } },
      attributes: ["product_id"],
    });
    intersectIds(boxes.map((b) => b.product_id));
  }

  if (restrictedIds !== null) {
    const idList = Array.from(restrictedIds);
    if (idList.length === 0) return res.json({ success: true, data: [] });
    where.id = idList;
  }

  const products = await Product.findAll({
    where,
    limit,
    offset,
    include: [
      { model: Category, as: "category" },
      { model: Subcategory, as: "subcategory" },
      { model: Supplier, as: "supplier", attributes: ["id", "name", "phone"] },
      { model: MobileModel, as: "compatibleModels", through: { attributes: [] } },
      orderedImagesInclude(),
      {
        model: ProductStock,
        as: "stocks",
        where: targetShopId ? { shop_id: targetShopId } : undefined,
        required: false,
        include: [{ model: Shop, as: "shop", attributes: ["id", "name", "code"] }],
      },
      {
        model: ProductBoxStock,
        as: "boxStocks",
        where: targetShopId ? { shop_id: targetShopId } : undefined,
        required: false,
      },
    ],
    // Recently edited products first (new products count as edited when created).
    order: [["updated_at", "DESC"], ["id", "DESC"]],
  });

  const allowedFields = await getAllowedFields(req, ["purchase_price", "profit", "supplier"]);

  const data = products.map((p) => {
    const json = p.toJSON() as any;
    const sp = Number(json.selling_price || 0);
    const pp = Number(json.purchase_price || 0);
    if (allowedFields.profit) {
      json.profit = sp - pp;
      json.margin_percent = sp > 0 ? Math.round(((sp - pp) / sp) * 1000) / 10 : 0;
    }
    if (!allowedFields.supplier) {
      delete json.supplier;
      delete json.supplier_id;
    }

    // Attach convenient top-level current_stock for the active shop
    const matchingStock = targetShopId && json.stocks
      ? json.stocks.find((st: any) => Number(st.shop_id) === Number(targetShopId))
      : json.stocks?.[0];
    json.current_stock = matchingStock ? Number(matchingStock.current_stock || 0) : 0;
    if (allowedFields.purchase_price) {
      json.stock_value = Math.round(Math.max(0, json.current_stock) * pp * 100) / 100;
    }

    return stripFields(json, { purchase_price: allowedFields.purchase_price, profit: allowedFields.profit });
  });

  return res.json({ success: true, data });
}

export async function getProductOwnerView(req: Request, res: Response) {
  const param = String(req.params.productId).trim();
  const isNumeric = /^\d+$/.test(param);
  const where: any = { owner_id: req.auth!.ownerId };
  if (isNumeric) {
    where.id = Number(param);
  } else {
    where.sku = param;
  }

  const product = await Product.findOne({
    where,
    include: [
      { model: Category, as: "category" },
      { model: Subcategory, as: "subcategory" },
      { model: Supplier, as: "supplier", attributes: ["id", "name", "phone"] },
      { model: MobileModel, as: "compatibleModels", through: { attributes: [] } },
      orderedImagesInclude(),
      { model: ProductVariant, as: "variants" },
      { model: ProductStock, as: "stocks", include: [{ model: Shop, as: "shop", attributes: ["id", "name", "code"] }] },
      { model: ProductBoxStock, as: "boxStocks" },
    ],
  });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  const allowedFields = await getAllowedFields(req, ["purchase_price", "profit", "supplier"]);
  const json = product.toJSON() as any;
  const sp = Number(json.selling_price || 0);
  const pp = Number(json.purchase_price || 0);
  if (allowedFields.profit) {
    json.profit = sp - pp;
    json.margin_percent = sp > 0 ? Math.round(((sp - pp) / sp) * 1000) / 10 : 0;
  }
  if (!allowedFields.supplier) {
    delete json.supplier;
    delete json.supplier_id;
  }

  const targetShopId = req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId;
  const matchingStock = targetShopId && json.stocks
    ? json.stocks.find((st: any) => Number(st.shop_id) === Number(targetShopId))
    : json.stocks?.[0];
  json.current_stock = matchingStock ? Number(matchingStock.current_stock || 0) : 0;
  if (allowedFields.purchase_price) {
    json.stock_value = Math.round(Math.max(0, json.current_stock) * pp * 100) / 100;
  }

  return res.json({ success: true, data: stripFields(json, { purchase_price: allowedFields.purchase_price, profit: allowedFields.profit }) });
}

export async function deleteProduct(req: Request, res: Response) {
  const productId = Number(req.params.productId);
  const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  const isPermanent = req.query.permanent === "true";
  if (isPermanent) {
    const hasSales = await SaleItem.count({ where: { product_id: productId } });
    const hasOrders = await OrderItem.count({ where: { product_id: productId } });
    const hasPurchases = await PurchaseItem.count({ where: { product_id: productId } });

    if (hasSales > 0 || hasOrders > 0 || hasPurchases > 0) {
      product.status = "inactive";
      await product.save();
      await logAudit({ req, module: "products", action: "deactivate", entityType: "Product", entityId: product.id });
      return res.json({
        success: true,
        message: "Product has sales, purchases, or order history; marked as inactive instead",
        data: { action: "deactivated" },
      });
    }

    await CustomerCartItem.destroy({ where: { product_id: productId } });
    await ProductStock.destroy({ where: { product_id: productId } });
    const images = await ProductImage.findAll({ where: { product_id: productId } });
    for (const img of images) {
      await removeImage(img.url);
    }
    await ProductImage.destroy({ where: { product_id: productId } });
    await InventoryTransaction.destroy({ where: { product_id: productId } });
    await Product.destroy({ where: { id: productId } });

    await logAudit({ req, module: "products", action: "delete", entityType: "Product", entityId: productId });
    return res.json({ success: true, message: "Product permanently deleted", data: { action: "deleted" } });
  }

  // Soft delete via status rather than a hard DELETE — preserves
  // inventory ledger / order history integrity that reference this product.
  product.status = "inactive";
  await product.save();

  await logAudit({ req, module: "products", action: "deactivate", entityType: "Product", entityId: product.id });
  return res.json({ success: true, message: "Product deactivated", data: { action: "deactivated" } });
}

/* ---------------- Images ---------------- */

export async function uploadProductImages(req: Request, res: Response) {
  const productId = Number(req.params.productId);
  const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  const files = (req.files as Express.Multer.File[]) || [];
  if (files.length === 0) {
    return res.status(400).json({ success: false, message: "No images uploaded" });
  }

  const existingCount = await ProductImage.count({ where: { product_id: productId } });
  if (existingCount + files.length > MAX_IMAGES_PER_PRODUCT) {
    return res.status(400).json({ success: false, message: `A product can have at most ${MAX_IMAGES_PER_PRODUCT} photos (it has ${existingCount}).` });
  }

  // Store every file first; only then create rows, so a failed upload leaves no broken rows.
  const urls: string[] = [];
  try {
    for (const file of files) {
      urls.push(await saveImage(file, `owners/${req.auth!.ownerId}/products/${productId}`));
    }
  } catch (err: any) {
    await Promise.all(urls.map((u) => removeImage(u)));
    return res.status(err?.status || 500).json({ success: false, message: err?.message || "Could not store the image" });
  }

  const created = await Promise.all(
    urls.map((url, idx) =>
      ProductImage.create({
        product_id: productId,
        url,
        is_primary: existingCount === 0 && idx === 0,
        sort_order: existingCount + idx,
      })
    )
  );

  await logAudit({ req, module: "products", action: "upload_images", entityType: "Product", entityId: productId, details: { count: created.length } });

  return res.status(201).json({ success: true, data: created });
}

/** Make one photo the product's main (cover) photo. */
export async function setPrimaryProductImage(req: Request, res: Response) {
  const imageId = Number(req.params.imageId);
  const image = await ProductImage.findByPk(imageId, { include: [{ model: Product, as: "product" }] });
  if (!image || (image as any).product.owner_id !== req.auth!.ownerId) {
    return res.status(404).json({ success: false, message: "Image not found" });
  }
  await ProductImage.update({ is_primary: false }, { where: { product_id: image.product_id } });
  image.is_primary = true;
  await image.save();
  await logAudit({ req, module: "products", action: "set_primary_image", entityType: "ProductImage", entityId: imageId });
  return res.json({ success: true, data: image });
}

/** Replace one image (delete old file + insert new) in a single call. */
export async function replaceProductImage(req: Request, res: Response) {
  const imageId = Number(req.params.imageId);
  const file = req.file as Express.Multer.File | undefined;
  if (!file) return res.status(400).json({ success: false, message: "No replacement image uploaded" });

  const image = await ProductImage.findByPk(imageId, { include: [{ model: Product, as: "product" }] });
  if (!image || (image as any).product.owner_id !== req.auth!.ownerId) {
    return res.status(404).json({ success: false, message: "Image not found" });
  }

  let newUrl: string;
  try {
    newUrl = await saveImage(file, `owners/${req.auth!.ownerId}/products/${image.product_id}`);
  } catch (err: any) {
    return res.status(err?.status || 500).json({ success: false, message: err?.message || "Could not store the image" });
  }
  const oldUrl = image.url;
  image.url = newUrl;
  await image.save();
  await removeImage(oldUrl); // best-effort cleanup, only after the new one is saved

  await logAudit({ req, module: "products", action: "replace_image", entityType: "ProductImage", entityId: imageId });

  return res.json({ success: true, data: image });
}

export async function deleteProductImage(req: Request, res: Response) {
  const imageId = Number(req.params.imageId);
  const image = await ProductImage.findByPk(imageId, { include: [{ model: Product, as: "product" }] });
  if (!image || (image as any).product.owner_id !== req.auth!.ownerId) {
    return res.status(404).json({ success: false, message: "Image not found" });
  }

  const wasPrimary = image.is_primary;
  const productId = image.product_id;
  const oldUrl = image.url;
  await image.destroy();
  await removeImage(oldUrl);

  // Keep a cover photo: promote the next image when the primary one is removed.
  if (wasPrimary) {
    const next = await ProductImage.findOne({ where: { product_id: productId }, order: [["sort_order", "ASC"], ["id", "ASC"]] });
    if (next) {
      next.is_primary = true;
      await next.save();
    }
  }

  await logAudit({ req, module: "products", action: "delete_image", entityType: "ProductImage", entityId: imageId });

  return res.json({ success: true, message: "Image deleted" });
}

/** Reorder product photos by updating their sort_order (1st, 2nd, 3rd, 4th, etc.). */
export async function reorderProductImages(req: Request, res: Response) {
  const productId = Number(req.params.productId);
  const { imageIds } = req.body;
  if (!Array.isArray(imageIds)) {
    return res.status(400).json({ success: false, message: "imageIds array is required" });
  }

  const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
  if (!product) {
    return res.status(404).json({ success: false, message: "Product not found" });
  }

  // Update sort_order for each image in the order given
  await Promise.all(
    imageIds.map((id: number, idx: number) =>
      ProductImage.update(
        { sort_order: idx },
        { where: { id, product_id: productId } }
      )
    )
  );

  const images = await ProductImage.findAll({
    where: { product_id: productId },
    order: PRODUCT_IMAGE_ORDER,
  });

  await logAudit({ req, module: "products", action: "reorder_images", entityType: "Product", entityId: productId, details: { imageIds } });

  return res.json({ success: true, data: images });
}

/* ---------------- Location ---------------- */

export async function setProductLocation(req: Request, res: Response) {
  const productId = Number(req.params.productId);
  const { shopId, rack, shelf, bin } = req.body;
  if (!shopId) return res.status(400).json({ success: false, message: "shopId is required" });

  const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  await logAudit({ req, module: "products", action: "set_location", entityType: "Product", entityId: productId, details: { shopId, rack, shelf, bin } });
  return res.status(200).json({ success: true, message: "Product location recorded" });
}

export async function getProductLocationHistory(req: Request, res: Response) {
  const productId = Number(req.params.productId);
  const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  return res.json({ success: true, data: [] });
}

/* ---------------- Customer-facing view ---------------- */

/**
 * Public storefront view — NEVER include purchase_price, profit,
 * supplier, internal notes, or stock valuation. `availability` is a
 * boolean derived from stock, not the raw count, so customers can't
 * infer exact inventory levels either.
 */
export async function listProductsCustomerView(req: Request, res: Response) {
  const shopId = Number(req.params.shopId);
  if (!shopId) return res.status(400).json({ success: false, message: "shopId is required" });

  const shop = await Shop.findOne({ where: { id: shopId, status: "active" } });
  if (!shop) return res.status(404).json({ success: false, message: "Shop not found" });

  const products = await Product.findAll({
    where: { owner_id: shop.owner_id, status: "active" },
    include: [
      { model: Category, as: "category", attributes: ["id", "name"] },
      orderedImagesInclude(["id", "url", "is_primary", "sort_order"]),
      { model: ProductStock, as: "stocks", where: { shop_id: shopId }, required: true, attributes: ["current_stock"] },
    ],
  });

  const data = products.map((p) => {
    const j = p.toJSON() as any;
    const stock = j.stocks?.[0]?.current_stock ?? 0;
    return {
      id: j.id,
      name: j.name,
      category: j.category ? { id: j.category.id, name: j.category.name } : null,
      brand: j.brand,
      description: j.description,
      images: j.images,
      selling_price: j.selling_price,
      mrp: j.mrp,
      discount: j.discount,
      availability: stock > 0,
    };
    // Deliberately excluded: purchase_price, profit, supplier, tax_percent,
    // internal notes, min_stock, raw stock count, location.
  });

  return res.json({ success: true, data });
}

/**
 * Analyze an uploaded spreadsheet (.xlsx, .xls, .csv) or text and produce an Import Preview
 * with 3-tier matching against database products, duplicate detection, and validation errors.
 */
export async function previewProductImportController(req: Request, res: Response) {
  try {
    let buffer: Buffer | null = null;
    if (req.file) {
      buffer = fs.readFileSync(req.file.path);
    } else if (req.body.csvText) {
      buffer = Buffer.from(String(req.body.csvText), "utf-8");
    }

    if (!buffer) {
      return res.status(400).json({
        success: false,
        message: "No spreadsheet file (.xlsx, .xls, .csv) or CSV text was provided for preview",
      });
    }

    const defaultBrand = req.body.defaultBrand || "ERD";
    const defaultMarginPercent = req.body.defaultMarginPercent ? Number(req.body.defaultMarginPercent) : 20;

    const parsed = parseSpreadsheetBuffer(buffer, { defaultBrand, defaultMarginPercent });

    const previewResult = await previewProductImport({
      ownerId: req.auth!.ownerId,
      items: parsed.items,
      invalidItems: parsed.invalidItems,
      format: parsed.format,
      categories: parsed.categories,
    });

    return res.json({
      success: true,
      data: previewResult,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: `Failed to analyze spreadsheet: ${err.message || String(err)}`,
    });
  }
}

/**
 * Bulk import products via pre-validated items from preview, or direct spreadsheet file upload.
 * Respects business rules:
 *  - No fake inventory / opening stock inflation.
 *  - Preserves selling prices by default (updateSellingPrice: false).
 *  - Logs purchase price changes in AuditLog.
 *  - Runs inside database transaction.
 */
export async function importProducts(req: Request, res: Response) {
  try {
    let items = req.body.items;

    if (!items || !Array.isArray(items) || items.length === 0) {
      let buffer: Buffer | null = null;
      if (req.file) {
        buffer = fs.readFileSync(req.file.path);
      } else if (req.body.csvText) {
        buffer = Buffer.from(String(req.body.csvText), "utf-8");
      }

      if (buffer) {
        const parsed = parseSpreadsheetBuffer(buffer, {
          defaultBrand: req.body.defaultBrand || "ERD",
          defaultMarginPercent: req.body.defaultMarginPercent ? Number(req.body.defaultMarginPercent) : 20,
        });
        const preview = await previewProductImport({
          ownerId: req.auth!.ownerId,
          items: parsed.items,
          invalidItems: parsed.invalidItems,
          format: parsed.format,
          categories: parsed.categories,
        });
        items = preview.items;
      }
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid product rows could be parsed from the provided data",
      });
    }

    const shopId = Number(req.body.shopId || req.auth!.shopId || 1);
    const updateExisting = req.body.updateExisting !== undefined ? Boolean(req.body.updateExisting) : true;
    const updatePurchasePrice = req.body.updatePurchasePrice !== undefined ? Boolean(req.body.updatePurchasePrice) : true;
    const updateSellingPrice = req.body.updateSellingPrice !== undefined ? Boolean(req.body.updateSellingPrice) : false;

    const result = await executeProductImport({
      ownerId: req.auth!.ownerId,
      shopId,
      items,
      actorType: req.auth!.isOwner ? "owner" : "employee",
      actorId: req.auth!.isOwner ? req.auth!.ownerId : req.auth!.employeeId!,
      updateExisting,
      updatePurchasePrice,
      updateSellingPrice,
    });

    return res.json({
      success: true,
      message: `Successfully processed ${result.total} products (${result.created} new created, ${result.updated} updated, ${result.priceChanges} price changes) across ${result.categories} categories`,
      data: result,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: `Failed to import products: ${err.message || String(err)}`,
    });
  }
}

/* ───────────────────────── Product Variants ───────────────────────── */

export async function listProductVariants(req: Request, res: Response) {
  try {
    const productId = Number(req.params.productId);
    const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });

    const variants = await ProductVariant.findAll({
      where: { product_id: productId },
      order: [["id", "ASC"]],
    });
    return res.json({ success: true, data: variants });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load variants" });
  }
}

export async function createProductVariant(req: Request, res: Response) {
  try {
    const productId = Number(req.params.productId);
    const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });

    const {
      sku,
      barcode,
      title,
      option1_name,
      option1_value,
      option2_name,
      option2_value,
      option3_name,
      option3_value,
      selling_price,
      mrp,
      current_stock,
      image_url,
      status,
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: "Variant title is required" });
    }

    const cleanTitle = String(title).trim();
    const cleanSku = sku ? String(sku).trim() : `${product.sku}-${Date.now().toString(36).toUpperCase()}`;

    const existingSku = await ProductVariant.findOne({ where: { sku: cleanSku } });
    if (existingSku) {
      return res.status(400).json({ success: false, message: "Variant SKU already exists" });
    }

    const variant = await ProductVariant.create({
      product_id: productId,
      sku: cleanSku,
      barcode: barcode ? String(barcode).trim() : null,
      title: cleanTitle,
      option1_name: option1_name ? String(option1_name).trim() : null,
      option1_value: option1_value ? String(option1_value).trim() : null,
      option2_name: option2_name ? String(option2_name).trim() : null,
      option2_value: option2_value ? String(option2_value).trim() : null,
      option3_name: option3_name ? String(option3_name).trim() : null,
      option3_value: option3_value ? String(option3_value).trim() : null,
      selling_price: Number(selling_price !== undefined && selling_price !== null ? selling_price : product.selling_price || 0),
      mrp: Number(mrp !== undefined && mrp !== null ? mrp : product.mrp || 0),
      current_stock: Number(current_stock || 0),
      image_url: image_url ? String(image_url).trim() : null,
      status: status === "inactive" ? "inactive" : "active",
    });

    await logAudit({
      req,
      module: "products",
      action: "create",
      entityType: "ProductVariant",
      entityId: variant.id,
      details: { productId, sku: cleanSku, title: cleanTitle },
    });

    return res.status(201).json({ success: true, data: variant, message: "Variant created successfully" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to create variant" });
  }
}

export async function updateProductVariant(req: Request, res: Response) {
  try {
    const productId = Number(req.params.productId);
    const variantId = Number(req.params.variantId);
    const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });

    const variant = await ProductVariant.findOne({ where: { id: variantId, product_id: productId } });
    if (!variant) return res.status(404).json({ success: false, message: "Variant not found" });

    const {
      sku,
      barcode,
      title,
      option1_name,
      option1_value,
      option2_name,
      option2_value,
      option3_name,
      option3_value,
      selling_price,
      mrp,
      current_stock,
      image_url,
      status,
    } = req.body;

    if (sku && String(sku).trim() !== variant.sku) {
      const clash = await ProductVariant.findOne({ where: { sku: String(sku).trim() } });
      if (clash && clash.id !== variant.id) {
        return res.status(400).json({ success: false, message: "Variant SKU already in use" });
      }
      variant.sku = String(sku).trim();
    }

    if (title !== undefined) variant.title = String(title).trim();
    if (barcode !== undefined) variant.barcode = barcode ? String(barcode).trim() : null;
    if (option1_name !== undefined) variant.option1_name = option1_name ? String(option1_name).trim() : null;
    if (option1_value !== undefined) variant.option1_value = option1_value ? String(option1_value).trim() : null;
    if (option2_name !== undefined) variant.option2_name = option2_name ? String(option2_name).trim() : null;
    if (option2_value !== undefined) variant.option2_value = option2_value ? String(option2_value).trim() : null;
    if (option3_name !== undefined) variant.option3_name = option3_name ? String(option3_name).trim() : null;
    if (option3_value !== undefined) variant.option3_value = option3_value ? String(option3_value).trim() : null;
    if (selling_price !== undefined) variant.selling_price = Number(selling_price);
    if (mrp !== undefined) variant.mrp = Number(mrp);
    if (current_stock !== undefined) variant.current_stock = Number(current_stock);
    if (image_url !== undefined) variant.image_url = image_url ? String(image_url).trim() : null;
    if (status !== undefined) variant.status = status === "inactive" ? "inactive" : "active";

    await variant.save();

    await logAudit({
      req,
      module: "products",
      action: "update",
      entityType: "ProductVariant",
      entityId: variant.id,
      details: { productId, variantId },
    });

    return res.json({ success: true, data: variant, message: "Variant updated successfully" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to update variant" });
  }
}

export async function deleteProductVariant(req: Request, res: Response) {
  try {
    const productId = Number(req.params.productId);
    const variantId = Number(req.params.variantId);
    const product = await Product.findOne({ where: { id: productId, owner_id: req.auth!.ownerId } });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });

    const variant = await ProductVariant.findOne({ where: { id: variantId, product_id: productId } });
    if (!variant) return res.status(404).json({ success: false, message: "Variant not found" });

    await variant.destroy();

    await logAudit({
      req,
      module: "products",
      action: "delete",
      entityType: "ProductVariant",
      entityId: variantId,
      details: { productId, sku: variant.sku },
    });

    return res.json({ success: true, message: "Variant deleted successfully" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to delete variant" });
  }
}

/**
 * Bulk update product prices, counter stocks, discounts, and statuses across multiple products.
 * (Features 147, 148: Bulk price & stock update)
 */
export async function bulkUpdateProducts(req: Request, res: Response) {
  const t = await sequelize.transaction();
  try {
    const { updates } = req.body;
    const shopId = req.auth!.shopId;
    const ownerId = req.auth!.ownerId;

    if (!Array.isArray(updates) || updates.length === 0) {
      await t.rollback();
      return res.status(400).json({ success: false, message: "No updates provided" });
    }

    let updatedCount = 0;
    for (const item of updates) {
      if (!item.productId) continue;

      const product = await Product.findOne({
        where: { id: Number(item.productId), owner_id: ownerId },
        transaction: t,
      });
      if (!product) continue;

      const prodPatch: any = {};
      if (item.sellingPrice !== undefined) prodPatch.selling_price = Number(item.sellingPrice);
      if (item.livePrice !== undefined) prodPatch.live_price = item.livePrice !== null ? Number(item.livePrice) : null;
      if (item.mrp !== undefined) prodPatch.mrp = Number(item.mrp);
      if (item.discount !== undefined) prodPatch.discount = Number(item.discount);
      if (item.minStock !== undefined) prodPatch.min_stock = Number(item.minStock);
      if (item.status !== undefined) prodPatch.status = item.status;
      if (item.visibility !== undefined) prodPatch.visibility = item.visibility;

      if (Object.keys(prodPatch).length > 0) {
        await product.update(prodPatch, { transaction: t });
      }

      if (item.currentStock !== undefined && shopId) {
        const stock = await ProductStock.findOne({
          where: { product_id: product.id, shop_id: shopId },
          transaction: t,
        });
        if (stock) {
          const oldStock = Number(stock.current_stock || 0);
          const newStock = Number(item.currentStock);
          if (oldStock !== newStock) {
            await stock.update({ current_stock: newStock }, { transaction: t });
            await InventoryTransaction.create(
              {
                owner_id: ownerId,
                product_id: product.id,
                shop_id: shopId,
                type: "adjustment",
                signed_quantity: newStock - oldStock,
                balance_after: newStock,
                reference_code: "BULK_UPDATE",
                notes: `Bulk stock adjustment from ${oldStock} to ${newStock}`,
                actor_type: "owner",
                actor_id: ownerId,
              },
              { transaction: t }
            );
          }
        } else {
          await ProductStock.create(
            {
              owner_id: ownerId,
              product_id: product.id,
              shop_id: shopId,
              current_stock: Number(item.currentStock),
              min_stock: product.min_stock || 5,
            },
            { transaction: t }
          );
        }
      }
      updatedCount++;
    }

    await t.commit();

    await logAudit({
      req,
      module: "products",
      action: "update",
      entityType: "Product",
      entityId: 0,
      details: { count: updatedCount },
    });

    return res.json({
      success: true,
      message: `Successfully updated ${updatedCount} product(s)!`,
      updatedCount,
    });
  } catch (err: any) {
    await t.rollback();
    return res.status(500).json({ success: false, message: err.message || "Bulk update failed" });
  }
}
