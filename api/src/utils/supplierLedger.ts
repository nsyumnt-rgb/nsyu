import { QueryTypes, Transaction } from "sequelize";
import { sequelize, Supplier, SupplierLedger, Purchase } from "../models";
import { nextStampNumber } from "./referenceCode";

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * The ONLY function allowed to change Supplier.current_balance.
 *
 * Inside the caller's transaction it row-locks the supplier
 * (SELECT … FOR UPDATE) so concurrent purchases/payments can't race,
 * appends one supplier_ledger row with the resulting balance, and
 * updates the cached Supplier.current_balance — so ledger and cache can
 * never drift apart.
 *
 * Callers state the business effect; the legacy accounting sign is
 * applied here in ONE place:
 *   effect "increase" → payable goes UP   → entry_type "credit" (purchase, opening payable)
 *   effect "decrease" → payable goes DOWN → entry_type "debit"  (payment, return, cancellation)
 */
export async function postSupplierLedgerEntry(params: {
  ownerId: number;
  shopId: number;
  supplierId: number;
  purchaseId?: number | null;
  effect: "increase" | "decrease";
  amount: number;
  referenceType: string;
  referenceId?: number | null;
  referenceCode?: string | null;
  description: string;
  paymentMethod?: string | null;
  transactionId?: string | null;
  idempotencyKey?: string | null;
  notes?: string | null;
  entryDate?: Date;
  actorType: "owner" | "employee";
  actorId: number;
  transaction: Transaction;
}) {
  const t = params.transaction;
  const amount = round2(params.amount);
  if (!(amount > 0)) {
    throw Object.assign(new Error("Ledger amount must be greater than zero"), { status: 400 });
  }

  const supplier = await Supplier.findOne({
    where: { id: params.supplierId, owner_id: params.ownerId },
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  if (!supplier) throw Object.assign(new Error("Supplier not found"), { status: 404 });

  const current = Number(supplier.current_balance) || 0;
  const next = round2(params.effect === "increase" ? current + amount : current - amount);

  const entry = await SupplierLedger.create(
    {
      owner_id: params.ownerId,
      shop_id: params.shopId,
      supplier_id: params.supplierId,
      purchase_id: params.purchaseId ?? null,
      entry_type: params.effect === "increase" ? "credit" : "debit",
      amount,
      running_balance: next,
      reference_type: params.referenceType,
      reference_id: params.referenceId ?? null,
      reference_code: params.referenceCode ?? null,
      description: params.description,
      payment_method: params.paymentMethod ?? null,
      transaction_id: params.transactionId ?? null,
      idempotency_key: params.idempotencyKey ?? null,
      notes: params.notes ?? null,
      entry_date: params.entryDate ?? new Date(),
      actor_type: params.actorType,
      actor_id: params.actorId,
    },
    { transaction: t }
  );

  supplier.current_balance = next;
  await supplier.save({ transaction: t });
  return entry;
}

/** Per-shop sequential purchase number, e.g. PUR000012 (atomic, concurrency-safe). */
/** Purchase number: "PU" + YYMMDDHHmmss in the shop timezone, e.g. PU261201094924. Older purchases keep PUR000001. */
export async function nextPurchaseNumber(ownerId: number, shopId: number, t: Transaction): Promise<string> {
  return nextStampNumber({
    prefix: "PU",
    isTaken: async (candidate) =>
      Boolean(await Purchase.findOne({ where: { owner_id: ownerId, purchase_number: candidate }, attributes: ["id"], transaction: t })),
  });
}


const METHOD_ALIASES: Record<string, string> = {
  bank: "bank_transfer",
  neft: "bank_transfer",
  rtgs: "bank_transfer",
  imps: "bank_transfer",
  gpay: "upi",
  phonepe: "upi",
  paytm: "upi",
};
const METHODS = ["cash", "upi", "bank_transfer", "card", "cheque", "other"];

export function normalizePaymentMethod(raw: unknown): string {
  const m = String(raw || "cash").trim().toLowerCase();
  if (METHODS.includes(m)) return m;
  return METHOD_ALIASES[m] || "other";
}

/** Resolves the shop a request is scoped to (owner may pick a shop or all shops; staff are pinned to theirs). */
export function resolveShopScope(req: { auth?: any; query: any }): number | undefined {
  const auth = req.auth!;
  if (!auth.isOwner) return auth.shopId ?? undefined;
  if (String(req.query.allShops) === "true") return undefined;
  return req.query.shopId ? Number(req.query.shopId) : auth.shopId ?? undefined;
}

export function actorFromReq(req: { auth?: any }) {
  return {
    actorType: (req.auth!.isOwner ? "owner" : "employee") as "owner" | "employee",
    actorId: req.auth!.isOwner ? req.auth!.ownerId : req.auth!.employeeId!,
  };
}
