import { Transaction } from "sequelize";
import { sequelize, ProductStock, InventoryTransaction } from "../models";
import { MovementType } from "../models/InventoryTransaction";
import { syncBoxOnStockChange } from "./boxStock";
import type { BoxMovementType } from "../models/BoxMovement";

interface RecordMovementParams {
  ownerId: number;
  shopId: number;
  productId: number;
  type: MovementType;
  quantity: number; // always a positive magnitude — direction is derived from `type`
  actorType: "owner" | "employee";
  actorId: number;
  referenceType?: string;
  referenceId?: number;
  notes?: string;
  allowNegative?: boolean; // only ever true for corrective "adjustment" entries, and only if explicitly opted in
  externalTransaction?: Transaction; // pass in when this call must be atomic with other writes (e.g. a transfer's two legs)
  /** The stock the caller based this change on. If the real stock differs, the change is refused (409) instead of applied to a stale base. */
  expectedCurrent?: number;
  boxNumber?: string | null;
  rackNumber?: string | null;
}

const DECREASING_TYPES: MovementType[] = [
  "sale",
  "sale_out",
  "purchase_return",
  "damage",
  "damaged",
  "transfer_out",
  "adjustment_out",
];
const INCREASING_TYPES: MovementType[] = [
  "opening",
  "purchase",
  "purchase_in",
  "customer_return",
  "sale_reversal",
  "transfer_in",
  "adjustment_in",
];

/**
 * The ONLY function in the codebase allowed to change
 * ProductStock.current_stock. It:
 *
 *  1. Row-locks the ProductStock record (SELECT ... FOR UPDATE) so
 *     concurrent sales/transfers on the same product+shop can't race
 *     each other into an inconsistent balance.
 *  2. Computes the new balance from the current one.
 *  3. Refuses to let stock go negative UNLESS allowNegative is
 *     explicitly passed (reserved for owner-initiated corrective
 *     adjustments — never for sale/transfer/damage).
 *  4. Writes the ProductStock update AND the InventoryTransaction
 *     ledger row in the same DB transaction, so they can never
 *     drift apart.
 *
 * `type: "adjustment"` can move stock in either direction — pass a
 * negative `quantity` for a downward adjustment, positive for upward.
 * All other types have a fixed direction (see DECREASING/INCREASING
 * arrays above) and `quantity` must be given as a positive magnitude.
 */
export async function recordStockMovement(params: RecordMovementParams) {
  const {
    ownerId,
    shopId,
    productId,
    type,
    quantity,
    actorType,
    actorId,
    referenceType,
    referenceId,
    notes,
    allowNegative = false,
    externalTransaction,
    expectedCurrent,
    boxNumber,
    rackNumber,
  } = params;

  const run = async (t: Transaction) => {
    await ProductStock.findOrCreate({
      where: { product_id: productId, shop_id: shopId },
      defaults: { owner_id: ownerId, product_id: productId, shop_id: shopId, current_stock: 0 },
      transaction: t,
    });

    // Re-select with an explicit row lock (findOrCreate's lock
    // guarantee isn't reliable across dialects on the SELECT branch).
    const stock = (await ProductStock.findOne({
      where: { product_id: productId, shop_id: shopId },
      transaction: t,
      lock: t.LOCK.UPDATE,
    }))!;

    if (expectedCurrent !== undefined && Number(stock.current_stock) !== Number(expectedCurrent)) {
      throw Object.assign(
        new Error(`Stock has changed to ${stock.current_stock} (you saw ${expectedCurrent}). Refresh and try again.`),
        { status: 409, currentStock: Number(stock.current_stock) }
      );
    }

    let signedQuantity: number;
    if (type === "adjustment") {
      signedQuantity = quantity; // caller supplies sign directly for adjustments
    } else if (DECREASING_TYPES.includes(type)) {
      signedQuantity = -Math.abs(quantity);
    } else if (INCREASING_TYPES.includes(type)) {
      signedQuantity = Math.abs(quantity);
    } else {
      throw Object.assign(new Error(`Unknown movement type: ${type}`), { status: 400 });
    }

    const newBalance = stock.current_stock + signedQuantity;

    // Sales and reversals are allowed to operate on negative stock (short stock / backorders per business requirement).
    // Also, stock-increasing movements (signedQuantity > 0) restore inventory and must never be blocked by a negative starting balance.
    if (
      newBalance < 0 &&
      !allowNegative &&
      type !== "sale" &&
      type !== "sale_reversal" &&
      type !== "customer_return" &&
      signedQuantity < 0
    ) {
      throw Object.assign(
        new Error(
          `Insufficient stock: current ${stock.current_stock}, attempted change ${signedQuantity}. Negative stock is not allowed.`
        ),
        { status: 400 }
      );
    }

    stock.current_stock = newBalance;
    await stock.save({ transaction: t });

    const txn = await InventoryTransaction.create(
      {
        owner_id: ownerId,
        shop_id: shopId,
        product_id: productId,
        type,
        signed_quantity: signedQuantity,
        balance_after: newBalance,
        reference_type: referenceType ?? null,
        reference_id: referenceId ?? null,
        notes: notes ?? null,
        actor_type: actorType,
        actor_id: actorId,
        box_number: boxNumber ? String(boxNumber).trim().toUpperCase() : null,
        rack_number: rackNumber ? String(rackNumber).trim().toUpperCase() : null,
      },
      { transaction: t }
    );

    const boxMoveType: BoxMovementType =
      type === "opening"
        ? "opening"
        : type === "purchase" || type === "purchase_in"
        ? "purchase"
        : type === "sale" || type === "sale_out"
        ? "sale"
        : type === "customer_return" || type === "sale_reversal"
        ? "sale_return"
        : "adjustment";

    await syncBoxOnStockChange({
      ownerId,
      shopId,
      productId,
      boxNumber,
      rackNumber,
      type: boxMoveType,
      signedQuantity,
      actorType,
      actorId,
      referenceType,
      referenceId,
      notes,
      allowNegative: allowNegative || type === "sale" || type === "sale_reversal" || type === "customer_return",
      transaction: t,
    });

    return { stock, transaction: txn };
  };

  if (externalTransaction) {
    return run(externalTransaction);
  }
  return sequelize.transaction(run);
}
