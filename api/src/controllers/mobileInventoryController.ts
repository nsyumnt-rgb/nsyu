import { Request, Response } from "express";
import { Op } from "sequelize";
import {
  sequelize,
  MobileModel,
  ProductMobileModel,
  ProductGroup,
  StorageBox,
  StorageRack,
  Product,
  Category,
  ProductStock,
  ProductBoxStock,
  BoxMovement,
  Shop,
} from "../models";
import {
  DEFAULT_MOBILE_CATEGORIES,
  ALLOWED_UNITS,
  UNIT_PRECISION,
  resolveOrCreateProductGroup,
} from "../utils/mobileInventoryConfig";
import {
  adjustSingleBoxStock,
  normalizeBoxCode,
  normalizeRackCode,
  resolveOrCreateLocationMasters,
  transferBetweenBoxes,
} from "../utils/boxStock";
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
    include: [{ model: ProductGroup, as: "productGroup", attributes: ["id", "name", "code"], required: false }],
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
  const productGroupId = req.body.product_group_id ? Number(req.body.product_group_id) : undefined;
  const rawBrand = String(req.body.brand || "Generic").trim() || "Generic";
  const modelCode = req.body.model_code ? String(req.body.model_code).trim() : null;
  const status = req.body.status === "inactive" ? "inactive" : "active";

  if (!name) {
    return res.status(400).json({ success: false, message: "Mobile model name is required" });
  }

  const group = await resolveOrCreateProductGroup({
    ownerId,
    productGroupId,
    companyName: productGroupId ? undefined : rawBrand,
  });
  const brand = group?.name || rawBrand;

  const existing = await MobileModel.findAll({ where: { owner_id: ownerId } });
  const dup = existing.find(
    (m) => m.name.trim().toLowerCase() === name.toLowerCase() && m.brand.trim().toLowerCase() === brand.toLowerCase()
  );
  if (dup) {
    return res.status(409).json({ success: false, message: `Mobile model "${brand} ${name}" already exists` });
  }

  const created = await MobileModel.create({
    owner_id: ownerId,
    product_group_id: group?.id ?? null,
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

  if (req.body.product_group_id !== undefined || req.body.brand !== undefined) {
    const group = await resolveOrCreateProductGroup({
      ownerId,
      productGroupId: req.body.product_group_id ? Number(req.body.product_group_id) : undefined,
      companyName: req.body.brand !== undefined ? String(req.body.brand || "Generic").trim() || "Generic" : undefined,
    });
    if (group) {
      model.product_group_id = group.id;
      model.brand = group.name;
    }
  }
  const targetName = req.body.name !== undefined ? String(req.body.name).trim() : model.name;
  if (!targetName) return res.status(400).json({ success: false, message: "Model name cannot be empty" });
  const others = await MobileModel.findAll({ where: { owner_id: ownerId, id: { [Op.ne]: id } } });
  if (others.some((m) => m.name.trim().toLowerCase() === targetName.toLowerCase() && m.brand.trim().toLowerCase() === model.brand.trim().toLowerCase())) {
    return res.status(409).json({ success: false, message: `Mobile model "${model.brand} ${targetName}" already exists` });
  }
  model.name = targetName;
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

  const boxRowsAll = await ProductBoxStock.findAll({
    where,
    include: [
      {
        model: Product,
        as: "product",
        attributes: ["id", "name", "sku", "brand", "min_stock", "selling_price", "purchase_price", "category_id", "category_attributes", "product_group_id"],
        include: [
          { model: Category, as: "category", attributes: ["id", "name", "alias"] },
          { model: ProductGroup, as: "productGroup", attributes: ["id", "name", "code"], required: false },
          { model: MobileModel, as: "compatibleModels", attributes: ["id", "name", "brand", "model_code"], through: { attributes: [] }, required: false },
        ],
      },
      { model: Shop, as: "shop", attributes: ["id", "name", "code"] },
    ],
    order: [["box_number", "ASC"], ["rack_number", "ASC"], ["id", "ASC"]],
  });

  const companyFilter = String(req.query.company || req.query.brand || "").trim().toLowerCase();
  const modelFilter = String(req.query.model || "").trim().toLowerCase();
  const searchFilter = String(req.query.search || "").trim().toLowerCase();

  const boxRows = boxRowsAll.filter((row: any) => {
    const prod = row.product;
    const companyName = String(prod?.productGroup?.name || prod?.brand || prod?.category_attributes?.brand || "").toLowerCase();
    const compatModels = (prod?.compatibleModels || []).map((m: any) => String(m.name || "").toLowerCase());
    const directModel = String(prod?.category_attributes?.model || "").toLowerCase();
    const allModels = [...compatModels, ...(directModel ? [directModel] : [])];

    if (companyFilter && !companyName.includes(companyFilter)) return false;
    if (modelFilter && !allModels.some((m) => m.includes(modelFilter))) return false;
    if (searchFilter) {
      const hay = [
        row.box_number,
        row.rack_number,
        companyName,
        ...allModels,
        prod?.name,
        prod?.sku,
        prod?.category?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(searchFilter)) return false;
    }
    return true;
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

/* ───────────────────────── Product Group (Company) & Storage Box/Rack Masters ───────────────────────── */

/** GET /api/inventory/product-groups */
export async function listProductGroups(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const where: any = { owner_id: ownerId };
  if (req.query.status && req.query.status !== "all") where.status = String(req.query.status);
  if (req.query.search && String(req.query.search).trim()) {
    const s = `%${String(req.query.search).trim()}%`;
    where[Op.or] = [{ name: { [ILIKE]: s } }, { code: { [ILIKE]: s } }];
  }

  const groups = await ProductGroup.findAll({
    where,
    include: [{ model: MobileModel, as: "modelGroups", attributes: ["id", "name", "model_code", "status"], required: false }],
    order: [["name", "ASC"]],
  });

  const prodCounts = (await Product.findAll({
    attributes: ["product_group_id", [sequelize.fn("COUNT", sequelize.col("id")), "cnt"]],
    where: { owner_id: ownerId, product_group_id: { [Op.ne]: null } },
    group: ["product_group_id"],
    raw: true,
  })) as any[];
  const countMap = new Map(prodCounts.map((r) => [Number(r.product_group_id), Number(r.cnt || 0)]));

  const data = groups.map((g: any) => ({
    ...g.toJSON(),
    model_count: Array.isArray(g.modelGroups) ? g.modelGroups.length : 0,
    product_count: countMap.get(g.id) || 0,
  }));

  return res.json({ success: true, data });
}

/** POST /api/inventory/product-groups */
export async function createProductGroup(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ success: false, message: "Company / Product Group name is required" });

    const existing = await ProductGroup.findAll({ where: { owner_id: ownerId } });
    if (existing.some((g) => g.name.trim().toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ success: false, message: `Company "${name}" already exists` });
    }

    const created = await ProductGroup.create({
      owner_id: ownerId,
      name: name.slice(0, 100),
      code: req.body.code ? String(req.body.code).trim().slice(0, 40) : null,
      description: req.body.description ? String(req.body.description).trim().slice(0, 255) : null,
      status: req.body.status === "inactive" ? "inactive" : "active",
    });

    await logAudit({ req, module: "products", action: "create_product_group", entityType: "ProductGroup", entityId: created.id });
    return res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Could not create product group" });
  }
}

/** PUT /api/inventory/product-groups/:id */
export async function updateProductGroup(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const id = Number(req.params.id);
  const group = await ProductGroup.findOne({ where: { id, owner_id: ownerId } });
  if (!group) return res.status(404).json({ success: false, message: "Product Group not found" });

  let newName: string | undefined;
  if (req.body.name !== undefined) {
    newName = String(req.body.name).trim();
    if (!newName) return res.status(400).json({ success: false, message: "Name cannot be empty" });
    const others = await ProductGroup.findAll({ where: { owner_id: ownerId, id: { [Op.ne]: id } } });
    if (others.some((g) => g.name.trim().toLowerCase() === newName!.toLowerCase())) {
      return res.status(409).json({ success: false, message: `Company "${newName}" already exists` });
    }
    group.name = newName.slice(0, 100);
  }
  if (req.body.code !== undefined) group.code = req.body.code ? String(req.body.code).trim().slice(0, 40) : null;
  if (req.body.description !== undefined) group.description = req.body.description ? String(req.body.description).trim().slice(0, 255) : null;
  if (req.body.status === "active" || req.body.status === "inactive") group.status = req.body.status;

  await group.save();
  if (newName) {
    await MobileModel.update({ brand: newName }, { where: { owner_id: ownerId, product_group_id: group.id } });
    await Product.update({ brand: newName }, { where: { owner_id: ownerId, product_group_id: group.id } });
  }

  await logAudit({ req, module: "products", action: "update_product_group", entityType: "ProductGroup", entityId: group.id });
  return res.json({ success: true, data: group });
}

/** DELETE /api/inventory/product-groups/:id */
export async function deleteProductGroup(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const id = Number(req.params.id);
  const group = await ProductGroup.findOne({ where: { id, owner_id: ownerId } });
  if (!group) return res.status(404).json({ success: false, message: "Product Group not found" });

  const [modelsUsed, prodsUsed] = await Promise.all([
    MobileModel.count({ where: { owner_id: ownerId, product_group_id: id } }),
    Product.count({ where: { owner_id: ownerId, product_group_id: id } }),
  ]);
  if (modelsUsed > 0 || prodsUsed > 0) {
    group.status = "inactive";
    await group.save();
    return res.json({
      success: true,
      message: `Company is linked to ${modelsUsed} model(s) and ${prodsUsed} product(s); marked inactive instead`,
      data: { action: "deactivated", group },
    });
  }
  await group.destroy();
  return res.json({ success: true, message: "Product Group deleted", data: { action: "deleted", id } });
}

/** GET /api/inventory/storage-locations — Lists Box -> Rack storage masters */
export async function listStorageLocations(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.isOwner
    ? (req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId)
    : req.auth!.shopId;
  if (!shopId) return res.status(400).json({ success: false, message: "shopId is required" });

  const boxes = await StorageBox.findAll({
    where: { owner_id: ownerId, shop_id: shopId },
    include: [{ model: StorageRack, as: "racks", required: false }],
    order: [["box_number", "ASC"]],
  });
  return res.json({ success: true, data: boxes });
}

/** POST /api/inventory/storage-boxes — Creates a StorageBox master and optional initial StorageRacks */
export async function createStorageBox(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const shopId = req.auth!.isOwner
      ? Number(req.body.shopId || req.auth!.shopId)
      : Number(req.auth!.shopId);
    if (!shopId) return res.status(400).json({ success: false, message: "shopId is required" });

    const boxNumber = normalizeBoxCode(req.body.box_number || req.body.boxNumber);
    if (!boxNumber) return res.status(400).json({ success: false, message: "Box Number is required" });

    const { boxRecord } = await resolveOrCreateLocationMasters({
      ownerId,
      shopId,
      boxNumber,
    });
    if (req.body.label !== undefined) {
      boxRecord.label = req.body.label ? String(req.body.label).trim().slice(0, 120) : null;
      await boxRecord.save();
    }

    const rackList: string[] = Array.isArray(req.body.racks)
      ? req.body.racks
      : req.body.rack_number || req.body.rackNumber
      ? [String(req.body.rack_number || req.body.rackNumber)]
      : [];
    for (const r of rackList) {
      if (normalizeRackCode(r)) {
        await resolveOrCreateLocationMasters({ ownerId, shopId, boxNumber, rackNumber: r });
      }
    }

    const full = await StorageBox.findByPk(boxRecord.id, {
      include: [{ model: StorageRack, as: "racks", required: false }],
    });
    return res.status(201).json({ success: true, data: full });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Could not create storage box" });
  }
}

/** POST /api/inventory/storage-racks — Creates a StorageRack inside a StorageBox */
export async function createStorageRack(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const shopId = req.auth!.isOwner
      ? Number(req.body.shopId || req.auth!.shopId)
      : Number(req.auth!.shopId);
    if (!shopId) return res.status(400).json({ success: false, message: "shopId is required" });

    const boxNumber = normalizeBoxCode(req.body.box_number || req.body.boxNumber);
    const rackNumber = normalizeRackCode(req.body.rack_number || req.body.rackNumber);
    if (!boxNumber || !rackNumber) {
      return res.status(400).json({ success: false, message: "Both Box Number and Rack Number are required" });
    }

    const { rackRecord } = await resolveOrCreateLocationMasters({
      ownerId,
      shopId,
      boxNumber,
      rackNumber,
    });
    if (rackRecord && req.body.label !== undefined) {
      rackRecord.label = req.body.label ? String(req.body.label).trim().slice(0, 120) : null;
      await rackRecord.save();
    }
    return res.status(201).json({ success: true, data: rackRecord });
  } catch (err: any) {
    return res.status(err.status || 500).json({ success: false, message: err.message || "Could not create storage rack" });
  }
}

/**
 * GET /api/inventory/boxes/hierarchy
 * Returns the hierarchical structure:
 *   Box -> Rack -> Product Group (Company) -> Model Group -> Products / Stock Items
 * Supports filtering by boxNumber, rackNumber, company (brand/productGroup), model, and unified search.
 */
export async function getBoxHierarchy(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const shopId = req.auth!.isOwner
    ? (req.query.shopId ? Number(req.query.shopId) : req.auth!.shopId)
    : req.auth!.shopId;

  const boxFilter = normalizeBoxCode(req.query.boxNumber ? String(req.query.boxNumber) : "");
  const rackFilter = normalizeRackCode(req.query.rackNumber ? String(req.query.rackNumber) : "");
  const companyFilter = String(req.query.company || req.query.brand || "").trim().toLowerCase();
  const modelFilter = String(req.query.model || "").trim().toLowerCase();
  const searchFilter = String(req.query.search || "").trim().toLowerCase();
  const includeZero = req.query.includeZero === "true";

  const where: any = { owner_id: ownerId };
  if (shopId) where.shop_id = shopId;

  const [boxStocks, storageBoxes] = await Promise.all([
    ProductBoxStock.findAll({
      where,
      include: [
        {
          model: Product,
          as: "product",
          attributes: [
            "id",
            "name",
            "sku",
            "product_code",
            "brand",
            "unit",
            "purchase_price",
            "selling_price",
            "min_stock",
            "category_id",
            "product_group_id",
            "category_attributes",
          ],
          include: [
            { model: Category, as: "category", attributes: ["id", "name", "alias"] },
            { model: ProductGroup, as: "productGroup", attributes: ["id", "name", "code"], required: false },
            { model: MobileModel, as: "compatibleModels", attributes: ["id", "name", "brand", "model_code"], through: { attributes: [] }, required: false },
            {
              model: ProductStock,
              as: "stocks",
              where: shopId ? { shop_id: shopId } : undefined,
              required: false,
            },
          ],
        },
      ],
      order: [["box_number", "ASC"], ["rack_number", "ASC"], ["id", "ASC"]],
    }),
    shopId
      ? StorageBox.findAll({
          where: { owner_id: ownerId, shop_id: shopId },
          include: [{ model: StorageRack, as: "racks", required: false }],
          order: [["box_number", "ASC"]],
        })
      : Promise.resolve([]),
  ]);

  type LeafProduct = {
    box_stock_id: number;
    product_id: number;
    product_name: string;
    sku: string;
    category: string;
    unit: string;
    box_quantity: number;
    total_sku_stock: number;
    selling_price: number;
    purchase_price: number;
  };
  type ModelNode = { model_name: string; total_units: number; items: LeafProduct[] };
  type CompanyNode = { company_name: string; total_units: number; models: ModelNode[] };
  type RackNode = { rack_number: string; total_units: number; companies: CompanyNode[] };
  type BoxNode = { box_number: string; label?: string | null; total_units: number; racks: RackNode[] };

  const boxMap = new Map<
    string,
    {
      box_number: string;
      label?: string | null;
      uniqueKeys: Set<string>;
      total_units: number;
      racks: Map<
        string,
        {
          rack_number: string;
          uniqueKeys: Set<string>;
          total_units: number;
          companies: Map<
            string,
            {
              company_name: string;
              uniqueKeys: Set<string>;
              total_units: number;
              models: Map<string, { model_name: string; uniqueKeys: Set<string>; total_units: number; items: LeafProduct[] }>;
            }
          >;
        }
      >;
    }
  >();

  // Seed defined StorageBox & StorageRack masters when no company/model/search filter is active
  const hasProductLevelFilter = Boolean(companyFilter || modelFilter || searchFilter);
  if (!hasProductLevelFilter) {
    for (const sb of storageBoxes as any[]) {
      if (boxFilter && !sb.box_number.includes(boxFilter)) continue;
      if (!boxMap.has(sb.box_number)) {
        boxMap.set(sb.box_number, {
          box_number: sb.box_number,
          label: sb.label ?? null,
          uniqueKeys: new Set(),
          total_units: 0,
          racks: new Map(),
        });
      }
      const bEntry = boxMap.get(sb.box_number)!;
      for (const rk of sb.racks || []) {
        if (rackFilter && !rk.rack_number.includes(rackFilter)) continue;
        if (!bEntry.racks.has(rk.rack_number)) {
          bEntry.racks.set(rk.rack_number, {
            rack_number: rk.rack_number,
            uniqueKeys: new Set(),
            total_units: 0,
            companies: new Map(),
          });
        }
      }
    }
  }

  const flatRows: Array<{
    box_number: string;
    rack_number: string;
    company: string;
    model_group: string;
    product_id: number;
    product_name: string;
    sku: string;
    category: string;
    unit: string;
    box_quantity: number;
    total_sku_stock: number;
  }> = [];

  const distinctCompanies = new Set<string>();
  const distinctModels = new Set<string>();
  const distinctProductIds = new Set<number>();

  for (const bs of boxStocks as any[]) {
    const qty = Number(bs.quantity || 0);
    if (!includeZero && qty === 0) continue;

    const prod = bs.product;
    if (!prod) continue;

    const boxNum = bs.box_number;
    const rackNum = bs.rack_number || "GENERAL";

    if (boxFilter && !boxNum.includes(boxFilter)) continue;
    if (rackFilter && !rackNum.includes(rackFilter)) continue;

    const companyName = String(
      prod.productGroup?.name || prod.brand || prod.category_attributes?.brand || "General"
    ).trim() || "General";

    const compatList: string[] = (prod.compatibleModels || []).map((m: any) => String(m.name || "").trim()).filter(Boolean);
    const directModel = String(prod.category_attributes?.model || "").trim();
    const modelNamesRaw = Array.from(new Set([...(directModel ? [directModel] : []), ...compatList]));
    const effectiveModels =
      modelNamesRaw.length > 0 ? modelNamesRaw : [prod.category?.name || "General / Universal"];

    const matchedModels = modelFilter
      ? effectiveModels.filter((m) => m.toLowerCase().includes(modelFilter))
      : effectiveModels;
    if (modelFilter && matchedModels.length === 0) continue;

    if (companyFilter && !companyName.toLowerCase().includes(companyFilter)) continue;

    if (searchFilter) {
      const hay = [
        boxNum,
        rackNum,
        companyName,
        ...matchedModels,
        prod.name,
        prod.sku,
        prod.category?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(searchFilter)) continue;
    }

    const totalSkuStock = Number(prod.stocks?.[0]?.current_stock ?? 0);
    const catName = prod.category?.name || "Other";
    const uniqueKey = `${bs.id}`;

    if (!boxMap.has(boxNum)) {
      boxMap.set(boxNum, {
        box_number: boxNum,
        label: null,
        uniqueKeys: new Set(),
        total_units: 0,
        racks: new Map(),
      });
    }
    const bEntry = boxMap.get(boxNum)!;
    if (!bEntry.uniqueKeys.has(uniqueKey)) {
      bEntry.uniqueKeys.add(uniqueKey);
      bEntry.total_units += qty;
    }

    if (!bEntry.racks.has(rackNum)) {
      bEntry.racks.set(rackNum, {
        rack_number: rackNum,
        uniqueKeys: new Set(),
        total_units: 0,
        companies: new Map(),
      });
    }
    const rEntry = bEntry.racks.get(rackNum)!;
    if (!rEntry.uniqueKeys.has(uniqueKey)) {
      rEntry.uniqueKeys.add(uniqueKey);
      rEntry.total_units += qty;
    }

    if (!rEntry.companies.has(companyName)) {
      rEntry.companies.set(companyName, {
        company_name: companyName,
        uniqueKeys: new Set(),
        total_units: 0,
        models: new Map(),
      });
    }
    const cEntry = rEntry.companies.get(companyName)!;
    if (!cEntry.uniqueKeys.has(uniqueKey)) {
      cEntry.uniqueKeys.add(uniqueKey);
      cEntry.total_units += qty;
    }

    distinctCompanies.add(companyName);
    distinctProductIds.add(prod.id);

    const leaf: LeafProduct = {
      box_stock_id: bs.id,
      product_id: prod.id,
      product_name: prod.name,
      sku: prod.sku,
      category: catName,
      unit: prod.unit || "PCS",
      box_quantity: qty,
      total_sku_stock: totalSkuStock,
      selling_price: Number(prod.selling_price || 0),
      purchase_price: Number(prod.purchase_price || 0),
    };

    for (const modelName of matchedModels) {
      distinctModels.add(modelName);
      if (!cEntry.models.has(modelName)) {
        cEntry.models.set(modelName, {
          model_name: modelName,
          uniqueKeys: new Set(),
          total_units: 0,
          items: [],
        });
      }
      const mEntry = cEntry.models.get(modelName)!;
      if (!mEntry.uniqueKeys.has(uniqueKey)) {
        mEntry.uniqueKeys.add(uniqueKey);
        mEntry.total_units += qty;
        mEntry.items.push(leaf);
      }

      flatRows.push({
        box_number: boxNum,
        rack_number: rackNum,
        company: companyName,
        model_group: modelName,
        product_id: prod.id,
        product_name: prod.name,
        sku: prod.sku,
        category: catName,
        unit: prod.unit || "PCS",
        box_quantity: qty,
        total_sku_stock: totalSkuStock,
      });
    }
  }

  const boxes: BoxNode[] = Array.from(boxMap.values())
    .sort((a, b) => a.box_number.localeCompare(b.box_number))
    .map((b) => ({
      box_number: b.box_number,
      label: b.label,
      total_units: b.total_units,
      racks: Array.from(b.racks.values())
        .sort((a, c) => a.rack_number.localeCompare(c.rack_number))
        .map((r) => ({
          rack_number: r.rack_number,
          total_units: r.total_units,
          companies: Array.from(r.companies.values())
            .sort((a, c) => a.company_name.localeCompare(c.company_name))
            .map((c) => ({
              company_name: c.company_name,
              total_units: c.total_units,
              models: Array.from(c.models.values())
                .sort((a, d) => a.model_name.localeCompare(d.model_name))
                .map((m) => ({
                  model_name: m.model_name,
                  total_units: m.total_units,
                  items: m.items,
                })),
            })),
        })),
    }));

  const totalRacks = boxes.reduce((s, b) => s + b.racks.length, 0);
  const totalUnits = boxes.reduce((s, b) => s + b.total_units, 0);

  return res.json({
    success: true,
    data: {
      boxes,
      flatRows,
      stats: {
        totalBoxes: boxes.length,
        totalRacks,
        totalCompanies: distinctCompanies.size,
        totalModels: distinctModels.size,
        totalProducts: distinctProductIds.size,
        totalUnits,
      },
    },
  });
}
