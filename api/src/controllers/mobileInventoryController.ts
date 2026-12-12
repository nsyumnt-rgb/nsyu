import { Request, Response } from "express";
import { Op } from "sequelize";
import {
  sequelize,
  MobileModel,
  ProductMobileModel,
  Product,
  Category,
  ProductStock,
  ProductBoxStock,
  BoxMovement,
  Shop,
} from "../models";
import { DEFAULT_MOBILE_CATEGORIES, ALLOWED_UNITS, UNIT_PRECISION } from "../utils/mobileInventoryConfig";
import { adjustSingleBoxStock, normalizeBoxCode, normalizeRackCode, transferBetweenBoxes } from "../utils/boxStock";
import { logAudit } from "../utils/audit";
import { ILIKE } from "../utils/dbLike";

function actorFromReq(req: Request) {
  return {
    actorType: (req.auth!.isOwner ? "owner" : "employee") as "owner" | "employee",
    actorId: req.auth!.isOwner ? req.auth!.ownerId : req.auth!.employeeId!,
  };
}

/** GET /api/inventory/mobile-config — returns category attribute definitions and unit precision rules */
export function getMobileInventoryConfig(_req: Request, res: Response) {
  return res.json({
    success: true,
    data: {
      categories: DEFAULT_MOBILE_CATEGORIES,
      units: ALLOWED_UNITS,
      unitPrecision: UNIT_PRECISION,
    },
  });
}

/* ───────────────────────── Mobile Model Master ───────────────────────── */

/** GET /api/inventory/mobile-models */
export async function listMobileModels(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const where: any = { owner_id: ownerId };
  if (req.query.status && req.query.status !== "all") {
    where.status = String(req.query.status);
  }
  if (req.query.brand && req.query.brand !== "all") {
    where.brand = String(req.query.brand);
  }
  if (req.query.search && String(req.query.search).trim()) {
    const s = `%${String(req.query.search).trim()}%`;
    where[Op.or] = [{ name: { [ILIKE]: s } }, { brand: { [ILIKE]: s } }, { model_code: { [ILIKE]: s } }];
  }

  const models = await MobileModel.findAll({
    where,
    order: [["brand", "ASC"], ["name", "ASC"]],
  });

  const modelIds = models.map((m) => m.id);
  const countMap: Record<number, number> = {};
  if (modelIds.length > 0) {
    const links = (await ProductMobileModel.findAll({
      attributes: ["mobile_model_id", [sequelize.fn("COUNT", sequelize.col("product_id")), "product_count"]],
      where: { owner_id: ownerId, mobile_model_id: modelIds },
      group: ["mobile_model_id"],
      raw: true,
    })) as any[];
    for (const r of links) {
      countMap[Number(r.mobile_model_id)] = Number(r.product_count || 0);
    }
  }

  const data = models.map((m) => ({
    ...m.toJSON(),
    compatible_product_count: countMap[m.id] || 0,
  }));

  return res.json({ success: true, data });
}

/** POST /api/inventory/mobile-models */
export async function createMobileModel(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const name = String(req.body.name || "").trim();
  const brand = String(req.body.brand || "Generic").trim() || "Generic";
  const modelCode = req.body.model_code ? String(req.body.model_code).trim() : null;
  const status = req.body.status === "inactive" ? "inactive" : "active";

  if (!name) {
    return res.status(400).json({ success: false, message: "Mobile model name is required" });
  }

  const existing = await MobileModel.findAll({ where: { owner_id: ownerId } });
  const dup = existing.find((m) => m.name.trim().toLowerCase() === name.toLowerCase());
  if (dup) {
    return res.status(409).json({ success: false, message: `Mobile model "${name}" already exists` });
  }

  const created = await MobileModel.create({
    owner_id: ownerId,
    brand,
    name,
    model_code: modelCode,
    status,
  });

  await logAudit({ req, module: "products", action: "create_mobile_model", entityType: "MobileModel", entityId: created.id });
  return res.status(201).json({ success: true, data: created });
}

/** PUT /api/inventory/mobile-models/:id */
export async function updateMobileModel(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const id = Number(req.params.id);
  const model = await MobileModel.findOne({ where: { id, owner_id: ownerId } });
  if (!model) return res.status(404).json({ success: false, message: "Mobile model not found" });

  if (req.body.name !== undefined) {
    const newName = String(req.body.name).trim();
    if (!newName) return res.status(400).json({ success: false, message: "Model name cannot be empty" });
    const others = await MobileModel.findAll({ where: { owner_id: ownerId, id: { [Op.ne]: id } } });
    if (others.some((m) => m.name.trim().toLowerCase() === newName.toLowerCase())) {
      return res.status(409).json({ success: false, message: `Mobile model "${newName}" already exists` });
    }
    model.name = newName;
  }
  if (req.body.brand !== undefined) model.brand = String(req.body.brand || "Generic").trim() || "Generic";
  if (req.body.model_code !== undefined) model.model_code = req.body.model_code ? String(req.body.model_code).trim() : null;
  if (req.body.status === "active" || req.body.status === "inactive") model.status = req.body.status;

  await model.save();
  await logAudit({ req, module: "products", action: "update_mobile_model", entityType: "MobileModel", entityId: model.id });
  return res.json({ success: true, data: model });
}

/** DELETE /api/inventory/mobile-models/:id */
export async function deleteMobileModel(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const id = Number(req.params.id);
  const model = await MobileModel.findOne({ where: { id, owner_id: ownerId } });
  if (!model) return res.status(404).json({ success: false, message: "Mobile model not found" });

  const usedCount = await ProductMobileModel.count({ where: { owner_id: ownerId, mobile_model_id: id } });
  if (usedCount > 0 && req.query.force !== "true") {
    model.status = "inactive";
    await model.save();
    return res.json({
      success: true,
      message: `Mobile model is linked to ${usedCount} product(s); marked inactive instead`,
      data: { action: "deactivated", model },
    });
  }

  await ProductMobileModel.destroy({ where: { owner_id: ownerId, mobile_model_id: id } });
  await model.destroy();
  await logAudit({ req, module: "products", action: "delete_mobile_model", entityType: "MobileModel", entityId: id });
  return res.json({ success: true, message: "Mobile model deleted", data: { action: "deleted", id } });
}

/** GET /api/inventory/mobile-models/:id/compatible-products */
export async function getCompatibleProductsForModel(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const modelId = Number(req.params.id);
  const targetShopId = req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId;

  const model = await MobileModel.findOne({ where: { id: modelId, owner_id: ownerId } });
  if (!model) return res.status(404).json({ success: false, message: "Mobile model not found" });

  const links = await ProductMobileModel.findAll({
    where: { owner_id: ownerId, mobile_model_id: modelId },
  });
  const productIds = links.map((l) => l.product_id);
  if (productIds.length === 0) {
    return res.json({ success: true, data: { model, products: [] } });
  }

  const products = await Product.findAll({
    where: { id: productIds, owner_id: ownerId, status: "active" },
    include: [
      { model: Category, as: "category" },
      { model: MobileModel, as: "compatibleModels", through: { attributes: [] } },
      {
        model: ProductStock,
        as: "stocks",
        where: targetShopId ? { shop_id: targetShopId } : undefined,
        required: false,
      },
      {
        model: ProductBoxStock,
        as: "boxStocks",
        where: targetShopId ? { shop_id: targetShopId } : undefined,
        required: false,
      },
    ],
    order: [["name", "ASC"]],
  });

  const enriched = products.map((p) => {
    const j = p.toJSON() as any;
    const matchStock = targetShopId && j.stocks
      ? j.stocks.find((s: any) => Number(s.shop_id) === Number(targetShopId))
      : j.stocks?.[0];
    j.current_stock = matchStock ? Number(matchStock.current_stock || 0) : 0;
    return j;
  });

  return res.json({ success: true, data: { model, products: enriched } });
}

/* ───────────────────────── Box & Rack Management ───────────────────────── */

/** GET /api/inventory/boxes */
export async function listBoxes(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.isOwner
    ? (req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId)
    : req.auth!.shopId;

  const where: any = { owner_id: ownerId };
  if (shopId) where.shop_id = shopId;
  if (req.query.productId) where.product_id = Number(req.query.productId);
  if (req.query.boxNumber) where.box_number = normalizeBoxCode(String(req.query.boxNumber));
  if (req.query.rackNumber) where.rack_number = normalizeRackCode(String(req.query.rackNumber));

  const boxRows = await ProductBoxStock.findAll({
    where,
    include: [
      {
        model: Product,
        as: "product",
        attributes: ["id", "name", "sku", "brand", "min_stock", "selling_price", "purchase_price", "category_id"],
        include: [{ model: Category, as: "category", attributes: ["id", "name", "alias"] }],
      },
      { model: Shop, as: "shop", attributes: ["id", "name", "code"] },
    ],
    order: [["box_number", "ASC"], ["rack_number", "ASC"], ["id", "ASC"]],
  });

  const summaryMap = new Map<string, { box_number: string; rack_number: string; productCount: number; totalUnits: number }>();
  for (const row of boxRows) {
    const key = `${row.box_number}|${row.rack_number}`;
    const cur = summaryMap.get(key) || {
      box_number: row.box_number,
      rack_number: row.rack_number,
      productCount: 0,
      totalUnits: 0,
    };
    if (Number(row.quantity) > 0) {
      cur.productCount += 1;
      cur.totalUnits += Number(row.quantity);
    }
    summaryMap.set(key, cur);
  }

  return res.json({
    success: true,
    data: {
      items: boxRows,
      boxes: Array.from(summaryMap.values()),
    },
  });
}

/**
 * POST /api/inventory/boxes/allocate
 * Reconciles box allocations for a product in a shop.
 * Rule: Sum of box quantities MUST equal ProductStock.current_stock!
 */
export async function allocateBoxStock(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.isOwner
    ? Number(req.body.shopId || req.auth!.shopId)
    : Number(req.auth!.shopId);
  const productId = Number(req.body.productId);
  const allocations: Array<{ boxNumber: string; rackNumber?: string; quantity: number }> = req.body.allocations || [];

  if (!shopId || !productId || !Array.isArray(allocations) || allocations.length === 0) {
    return res.status(400).json({ success: false, message: "shopId, productId, and non-empty allocations are required" });
  }

  const product = await Product.findOne({ where: { id: productId, owner_id: ownerId } });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  // Validate boxes and non-negative integers
  const seen = new Set<string>();
  let sumAlloc = 0;
  const normalized = allocations.map((a) => {
    const box = normalizeBoxCode(a.boxNumber);
    const rack = normalizeRackCode(a.rackNumber);
    const qty = Number(a.quantity);
    if (!box) throw Object.assign(new Error("Every allocation needs a Box Number"), { status: 400 });
    if (!Number.isInteger(qty) || qty < 0) {
      throw Object.assign(new Error(`Box ${box} quantity must be a non-negative whole number`), { status: 400 });
    }
    const key = `${box}|${rack}`;
    if (seen.has(key)) throw Object.assign(new Error(`Duplicate box/rack entry: ${box}${rack ? ` / ${rack}` : ""}`), { status: 400 });
    seen.add(key);
    sumAlloc += qty;
    return { box, rack, qty };
  });

  const stockRow = await ProductStock.findOne({ where: { product_id: productId, shop_id: shopId } });
  const skuTotal = Number(stockRow?.current_stock ?? 0);
  if (sumAlloc !== skuTotal) {
    return res.status(400).json({
      success: false,
      message: `Box-wise total (${sumAlloc}) must equal SKU current stock (${skuTotal})`,
    });
  }

  const { actorType, actorId } = actorFromReq(req);

  const updated = await sequelize.transaction(async (t) => {
    const existing = await ProductBoxStock.findAll({
      where: { shop_id: shopId, product_id: productId },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    const existingMap = new Map(existing.map((e) => [`${e.box_number}|${e.rack_number}`, e]));

    // Zero out removed boxes
    for (const oldRow of existing) {
      const k = `${oldRow.box_number}|${oldRow.rack_number}`;
      if (!seen.has(k) && oldRow.quantity !== 0) {
        await adjustSingleBoxStock({
          ownerId,
          shopId,
          productId,
          boxNumber: oldRow.box_number,
          rackNumber: oldRow.rack_number,
          type: "allocate",
          signedQuantity: -oldRow.quantity,
          actorType,
          actorId,
          notes: "Re-allocated product box distribution",
          transaction: t,
        });
      }
    }

    const resultRows: ProductBoxStock[] = [];
    for (const item of normalized) {
      const prev = existingMap.get(`${item.box}|${item.rack}`);
      const delta = item.qty - Number(prev?.quantity ?? 0);
      if (delta !== 0 || !prev) {
        const resBox = await adjustSingleBoxStock({
          ownerId,
          shopId,
          productId,
          boxNumber: item.box,
          rackNumber: item.rack,
          type: "allocate",
          signedQuantity: delta,
          actorType,
          actorId,
          notes: "Box stock allocation",
          transaction: t,
        });
        resultRows.push(resBox.boxStock);
      } else {
        resultRows.push(prev);
      }
    }
    return resultRows;
  });

  await logAudit({ req, module: "inventory", action: "allocate_boxes", entityType: "Product", entityId: productId, details: { shopId, allocations: normalized } });
  return res.json({ success: true, data: updated, message: "Box allocations updated" });
}

/** POST /api/inventory/boxes/transfer */
export async function transferBoxStockController(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const shopId = req.auth!.isOwner
      ? Number(req.body.shopId || req.auth!.shopId)
      : Number(req.auth!.shopId);
    const productId = Number(req.body.productId);
    const { fromBox, fromRack, toBox, toRack, quantity, notes } = req.body;

    if (!shopId || !productId) {
      return res.status(400).json({ success: false, message: "shopId and productId are required" });
    }
    const product = await Product.findOne({ where: { id: productId, owner_id: ownerId } });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });

    const { actorType, actorId } = actorFromReq(req);
    const result = await transferBetweenBoxes({
      ownerId,
      shopId,
      productId,
      fromBox,
      fromRack,
      toBox,
      toRack,
      quantity: Number(quantity),
      notes,
      actorType,
      actorId,
    });

    await logAudit({
      req,
      module: "inventory",
      action: "box_transfer",
      entityType: "Product",
      entityId: productId,
      details: { shopId, fromBox, fromRack, toBox, toRack, quantity },
    });

    return res.json({
      success: true,
      message: `Transferred ${quantity} unit(s) from Box ${normalizeBoxCode(fromBox)} to Box ${normalizeBoxCode(toBox)}`,
      data: result,
    });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Box transfer failed" });
  }
}

/** GET /api/inventory/boxes/movements */
export async function listBoxMovements(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.isOwner
    ? (req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId)
    : req.auth!.shopId;

  const where: any = { owner_id: ownerId };
  if (shopId) where.shop_id = shopId;
  if (req.query.productId) where.product_id = Number(req.query.productId);
  if (req.query.boxNumber) where.box_number = normalizeBoxCode(String(req.query.boxNumber));

  const rows = await BoxMovement.findAll({
    where,
    include: [
      { model: Product, as: "product", attributes: ["id", "name", "sku"] },
      { model: Shop, as: "shop", attributes: ["id", "name", "code"] },
    ],
    order: [["created_at", "DESC"], ["id", "DESC"]],
    limit: Math.min(Number(req.query.limit) || 100, 500),
  });

  return res.json({ success: true, data: rows });
}
