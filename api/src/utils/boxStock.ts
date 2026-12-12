import { Transaction } from "sequelize";
import { ProductBoxStock, BoxMovement, ProductStock, StorageBox, StorageRack, sequelize } from "../models";
import type { BoxMovementType } from "../models/BoxMovement";

export function normalizeBoxCode(val?: string | null): string {
  return String(val || "").trim().toUpperCase().slice(0, 60);
}

export function normalizeRackCode(val?: string | null): string {
  return String(val || "").trim().toUpperCase().slice(0, 60);
}

/**
 * Ensures separate StorageBox and StorageRack location master entities exist for (shopId, boxNumber, rackNumber).
 * One Box can have multiple Racks (Box -> Multiple Racks).
 */
export async function resolveOrCreateLocationMasters(params: {
  ownerId: number;
  shopId: number;
  boxNumber: string;
  rackNumber?: string | null;
  transaction?: Transaction;
}): Promise<{ boxRecord: StorageBox; rackRecord: StorageRack | null }> {
  const box = normalizeBoxCode(params.boxNumber);
  const rack = normalizeRackCode(params.rackNumber);
  if (!box) {
    throw Object.assign(new Error("Box number is required"), { status: 400 });
  }

  const [boxRecord] = await StorageBox.findOrCreate({
    where: { shop_id: params.shopId, box_number: box },
    defaults: {
      owner_id: params.ownerId,
      shop_id: params.shopId,
      box_number: box,
      status: "active",
    },
    transaction: params.transaction,
  });

  let rackRecord: StorageRack | null = null;
  if (rack) {
    const [r] = await StorageRack.findOrCreate({
      where: { box_id: boxRecord.id, rack_number: rack },
      defaults: {
        owner_id: params.ownerId,
        shop_id: params.shopId,
        box_id: boxRecord.id,
        rack_number: rack,
        status: "active",
      },
      transaction: params.transaction,
    });
    rackRecord = r;
  }

  return { boxRecord, rackRecord };
}

export async function adjustSingleBoxStock(params: {
  ownerId: number;
  shopId: number;
  productId: number;
  boxNumber: string;
  rackNumber?: string | null;
  type: BoxMovementType;
  signedQuantity: number;
  actorType: "owner" | "employee";
  actorId: number;
  referenceType?: string;
  referenceId?: number;
  notes?: string;
  allowNegative?: boolean;
  transaction: Transaction;
}) {
  const box = normalizeBoxCode(params.boxNumber);
  const rack = normalizeRackCode(params.rackNumber);
  if (!box) {
    throw Object.assign(new Error("Box number is required"), { status: 400 });
  }

  const { boxRecord, rackRecord } = await resolveOrCreateLocationMasters({
    ownerId: params.ownerId,
    shopId: params.shopId,
    boxNumber: box,
    rackNumber: rack,
    transaction: params.transaction,
  });

  await ProductBoxStock.findOrCreate({
    where: {
      shop_id: params.shopId,
      product_id: params.productId,
      box_number: box,
      rack_number: rack,
    },
    defaults: {
      owner_id: params.ownerId,
      shop_id: params.shopId,
      product_id: params.productId,
      box_id: boxRecord.id,
      rack_id: rackRecord ? rackRecord.id : null,
      box_number: box,
      rack_number: rack,
      quantity: 0,
    },
    transaction: params.transaction,
  });

  const row = (await ProductBoxStock.findOne({
    where: {
      shop_id: params.shopId,
      product_id: params.productId,
      box_number: box,
      rack_number: rack,
    },
    transaction: params.transaction,
    lock: params.transaction.LOCK.UPDATE,
  }))!;

  if (row.box_id !== boxRecord.id || row.rack_id !== (rackRecord ? rackRecord.id : null)) {
    row.box_id = boxRecord.id;
    row.rack_id = rackRecord ? rackRecord.id : null;
  }

  const newQty = Number(row.quantity || 0) + Number(params.signedQuantity);
  if (newQty < 0 && !params.allowNegative) {
    throw Object.assign(
      new Error(`Insufficient stock in Box ${box}${rack ? ` (Rack ${rack})` : ""}: available ${row.quantity}, requested ${Math.abs(params.signedQuantity)}`),
      { status: 400 }
    );
  }

  row.quantity = newQty;
  await row.save({ transaction: params.transaction });

  const movement = await BoxMovement.create(
    {
      owner_id: params.ownerId,
      shop_id: params.shopId,
      product_id: params.productId,
      box_number: box,
      rack_number: rack,
      type: params.type,
      signed_quantity: params.signedQuantity,
      balance_after: newQty,
      reference_type: params.referenceType ?? null,
      reference_id: params.referenceId ?? null,
      notes: params.notes ?? null,
      actor_type: params.actorType,
      actor_id: params.actorId,
    },
    { transaction: params.transaction }
  );

  return { boxStock: row, movement };
}

/**
 * Keeps box-wise totals synchronized with ProductStock when a product already uses boxes.
 * - If `boxNumber` is given: adjusts that exact box (creating it on positive movements).
 * - If `boxNumber` is omitted: if boxes already exist for (product, shop), updates the first/largest box so
 *   sum(box_stocks.quantity) continues to equal ProductStock.current_stock.
 */
export async function syncBoxOnStockChange(params: {
  ownerId: number;
  shopId: number;
  productId: number;
  boxNumber?: string | null;
  rackNumber?: string | null;
  type: BoxMovementType;
  signedQuantity: number;
  actorType: "owner" | "employee";
  actorId: number;
  referenceType?: string;
  referenceId?: number;
  notes?: string;
  allowNegative?: boolean;
  transaction: Transaction;
}) {
  if (params.signedQuantity === 0) return;

  const box = normalizeBoxCode(params.boxNumber);
  const rack = normalizeRackCode(params.rackNumber);

  if (box) {
    const existingBoxes = await ProductBoxStock.findAll({
      where: { shop_id: params.shopId, product_id: params.productId },
      transaction: params.transaction,
    });
    const stockRow = await ProductStock.findOne({
      where: { shop_id: params.shopId, product_id: params.productId },
      transaction: params.transaction,
    });
    const currentTotal = Number(stockRow?.current_stock ?? 0);
    // If this is the first time assigning a box to an existing unboxed product,
    // place any pre-existing unallocated stock into UNASSIGNED or the same box if needed.
    if (existingBoxes.length === 0 && params.signedQuantity > 0 && currentTotal > params.signedQuantity) {
      const priorUnboxed = currentTotal - params.signedQuantity;
      if (priorUnboxed > 0) {
        await adjustSingleBoxStock({
          ...params,
          boxNumber: "UNBOXED",
          rackNumber: "",
          type: "allocate",
          signedQuantity: priorUnboxed,
          notes: "Auto-tracked prior unboxed stock",
        });
      }
    }
    await adjustSingleBoxStock({
      ...params,
      boxNumber: box,
      rackNumber: rack,
    });
    return;
  }

  // No explicit box supplied — check if product already has boxes
  const existingBoxes = await ProductBoxStock.findAll({
    where: { shop_id: params.shopId, product_id: params.productId },
    order: [["quantity", "DESC"], ["id", "ASC"]],
    transaction: params.transaction,
    lock: params.transaction.LOCK.UPDATE,
  });

  if (existingBoxes.length === 0) return;

  if (params.signedQuantity > 0) {
    const target = existingBoxes[0];
    await adjustSingleBoxStock({
      ...params,
      boxNumber: target.box_number,
      rackNumber: target.rack_number,
    });
  } else {
    // Deduct across boxes starting with the largest box (or allowNegative on first box if enabled)
    let remaining = Math.abs(params.signedQuantity);
    for (const b of existingBoxes) {
      if (remaining <= 0) break;
      const avail = Number(b.quantity || 0);
      if (avail <= 0) continue;
      const take = Math.min(avail, remaining);
      await adjustSingleBoxStock({
        ...params,
        boxNumber: b.box_number,
        rackNumber: b.rack_number,
        signedQuantity: -take,
      });
      remaining -= take;
    }
    if (remaining > 0 && params.allowNegative) {
      const first = existingBoxes[0];
      await adjustSingleBoxStock({
        ...params,
        boxNumber: first.box_number,
        rackNumber: first.rack_number,
        signedQuantity: -remaining,
        allowNegative: true,
      });
    }
  }
}

/**
 * Transfers stock between two physical boxes of the SAME product in the SAME shop.
 * Invariant: Total ProductStock.current_stock NEVER changes.
 */
export async function transferBetweenBoxes(params: {
  ownerId: number;
  shopId: number;
  productId: number;
  fromBox: string;
  fromRack?: string | null;
  toBox: string;
  toRack?: string | null;
  quantity: number;
  notes?: string;
  actorType: "owner" | "employee";
  actorId: number;
  externalTransaction?: Transaction;
}) {
  const qty = Math.trunc(Number(params.quantity));
  if (!Number.isFinite(qty) || qty <= 0) {
    throw Object.assign(new Error("Transfer quantity must be a positive integer"), { status: 400 });
  }

  const fromBox = normalizeBoxCode(params.fromBox);
  const fromRack = normalizeRackCode(params.fromRack);
  const toBox = normalizeBoxCode(params.toBox);
  const toRack = normalizeRackCode(params.toRack);

  if (!fromBox || !toBox) {
    throw Object.assign(new Error("Both source and destination box numbers are required"), { status: 400 });
  }
  if (fromBox === toBox && fromRack === toRack) {
    throw Object.assign(new Error("Source and destination box/rack must be different"), { status: 400 });
  }

  const run = async (t: Transaction) => {
    const outRes = await adjustSingleBoxStock({
      ownerId: params.ownerId,
      shopId: params.shopId,
      productId: params.productId,
      boxNumber: fromBox,
      rackNumber: fromRack,
      type: "box_transfer_out",
      signedQuantity: -qty,
      actorType: params.actorType,
      actorId: params.actorId,
      referenceType: "BoxTransfer",
      notes: params.notes || `Transfer to Box ${toBox}${toRack ? ` (Rack ${toRack})` : ""}`,
      allowNegative: false,
      transaction: t,
    });

    const inRes = await adjustSingleBoxStock({
      ownerId: params.ownerId,
      shopId: params.shopId,
      productId: params.productId,
      boxNumber: toBox,
      rackNumber: toRack,
      type: "box_transfer_in",
      signedQuantity: qty,
      actorType: params.actorType,
      actorId: params.actorId,
      referenceType: "BoxTransfer",
      notes: params.notes || `Transfer from Box ${fromBox}${fromRack ? ` (Rack ${fromRack})` : ""}`,
      allowNegative: false,
      transaction: t,
    });

    return { from: outRes.boxStock, to: inRes.boxStock };
  };

  if (params.externalTransaction) return run(params.externalTransaction);
  return sequelize.transaction(run);
}
