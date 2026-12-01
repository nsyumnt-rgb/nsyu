import { Op, Transaction } from "sequelize";
import { sequelize, CustomerLedger, Sale } from "../models";
import { computeBillPaymentStatus, computeSaleStatus } from "../models/Sale";
import { recordCustomerPaymentTransaction, recordLedgerEntry } from "./ledger";

/**
 * Edit / delete of khata transactions from the customer ledger.
 *
 * Only money entries can be changed here: "Give" (ManualGive debit) and
 * payments received (Payment / SalePayment credit). Bills are changed from the
 * bill itself (cancel / return).
 *
 * Nothing is erased: deleting posts an offsetting entry and marks the original
 * "reversed" (same as cancelling a payment), so balances and the audit trail
 * stay correct. The app hides reversed entries and their offsets.
 */

export const EDITABLE_TYPES = ["ManualGive", "Payment", "SalePayment"];
/** Offset rows posted when a Give / payment is deleted or its amount edited. */
export const OFFSET_TYPES = ["GiveDeleted", "PaymentCancellation"];

const round2 = (n: number) => Math.round(n * 100) / 100;

type Actor = { actorType: "owner" | "employee"; actorId: number };

async function loadEditable(entryId: number, ownerId: number, t: Transaction) {
  const entry = await CustomerLedger.findOne({
    where: { id: entryId, owner_id: ownerId },
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  if (!entry) throw Object.assign(new Error("Entry not found"), { status: 404 });
  if (entry.status === "reversed") throw Object.assign(new Error("This entry was already deleted"), { status: 400 });
  const isGive = entry.reference_type === "ManualGive" && entry.entry_type === "debit";
  const isPayment = entry.entry_type === "credit" && (entry.reference_type === "Payment" || entry.reference_type === "SalePayment");
  if (!isGive && !isPayment) {
    throw Object.assign(new Error("Only Received and Give entries can be changed here. Bills are changed from the bill."), { status: 400 });
  }
  return { entry, isGive };
}

/**
 * A deleted payment no longer pays the bills it paid. A payment for one bill
 * gives the amount back to that bill; a payment spread over several bills
 * gives it back newest bill first. Anything left over was advance.
 */
async function giveBackToBills(entry: CustomerLedger, t: Transaction) {
  let remaining = round2(Number(entry.amount));
  const where: any = { owner_id: entry.owner_id, customer_id: entry.customer_id, status: { [Op.notIn]: ["cancelled", "returned"] } };
  if (entry.sale_id) where.id = entry.sale_id;
  const sales = await Sale.findAll({
    where: { ...where, paid_amount: { [Op.gt]: 0 } },
    order: [["created_at", "DESC"], ["id", "DESC"]],
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  for (const s of sales) {
    if (remaining <= 0.01) break;
    const total = round2(Number(s.total_amount || 0));
    const paid = round2(Number(s.paid_amount || 0));
    const take = Math.min(remaining, paid);
    s.paid_amount = round2(paid - take);
    s.due_amount = Math.max(0, round2(total - s.paid_amount));
    s.status = computeSaleStatus(total, s.paid_amount);
    s.payment_status = computeBillPaymentStatus(total, s.paid_amount, s.status);
    await s.save({ transaction: t });
    remaining = round2(remaining - take);
  }
}

/** Posts the offset for [entry] and marks it reversed. */
async function undoEntry(entry: CustomerLedger, isGive: boolean, why: string, actor: Actor, t: Transaction) {
  await recordLedgerEntry({
    ownerId: entry.owner_id,
    shopId: entry.shop_id,
    customerId: entry.customer_id,
    entryType: isGive ? "credit" : "debit",
    amount: Number(entry.amount),
    referenceType: isGive ? "GiveDeleted" : "PaymentCancellation",
    referenceId: Number(entry.id),
    description: `${why} ${isGive ? "Give" : "payment"} #${entry.id}`,
    actorType: actor.actorType,
    actorId: actor.actorId,
    externalTransaction: t,
  });
  entry.status = "reversed";
  await entry.save({ transaction: t });
  if (!isGive) await giveBackToBills(entry, t);
}

export async function deleteKhataEntry(params: { entryId: number; ownerId: number } & Actor) {
  return sequelize.transaction(async (t) => {
    const { entry, isGive } = await loadEditable(params.entryId, params.ownerId, t);
    await undoEntry(entry, isGive, "Deleted", params, t);
    return entry;
  });
}

/**
 * Edits amount, notes and/or date. Notes and date change in place; a new
 * amount replaces the entry (old one undone, new one posted with the same
 * payment number, notes, date and photo) in one transaction.
 */
export async function editKhataEntry(params: {
  entryId: number;
  ownerId: number;
  amount?: number;
  notes?: string | null;
  date?: Date;
} & Actor) {
  return sequelize.transaction(async (t) => {
    const { entry, isGive } = await loadEditable(params.entryId, params.ownerId, t);
    const notes = params.notes !== undefined ? params.notes : entry.notes ?? null;
    const date = params.date ?? new Date(entry.entry_date);
    const amount = params.amount !== undefined ? round2(params.amount) : Number(entry.amount);
    if (!amount || amount <= 0) throw Object.assign(new Error("Enter an amount above 0"), { status: 400 });

    if (Math.abs(amount - Number(entry.amount)) < 0.005) {
      entry.notes = notes;
      entry.entry_date = date;
      if (isGive) entry.description = notes ? `Given: ${notes}`.slice(0, 255) : "Given";
      else if (entry.reference_type === "Payment") entry.description = (notes || "Payment received").slice(0, 255);
      await entry.save({ transaction: t });
      return entry;
    }

    await undoEntry(entry, isGive, "Edited", params, t);

    if (isGive) {
      const { entry: fresh } = await recordLedgerEntry({
        ownerId: entry.owner_id,
        shopId: entry.shop_id,
        customerId: entry.customer_id,
        entryType: "debit",
        amount,
        referenceType: "ManualGive",
        description: notes ? `Given: ${notes}`.slice(0, 255) : "Given",
        notes: notes ?? undefined,
        entryDate: date,
        actorType: params.actorType,
        actorId: params.actorId,
        externalTransaction: t,
      });
      fresh.attachment_url = entry.attachment_url ?? null;
      await fresh.save({ transaction: t });
      return fresh;
    }

    const result = await recordCustomerPaymentTransaction({
      ownerId: entry.owner_id,
      shopId: entry.shop_id,
      customerId: entry.customer_id,
      saleId: entry.reference_type === "SalePayment" ? entry.sale_id : null,
      amount,
      paymentMethod: entry.payment_method || "cash",
      referenceCode: entry.reference_code,
      notes: notes || "Payment received",
      paymentDate: date,
      actorType: params.actorType,
      actorId: params.actorId,
      allowAdvance: true,
      externalTransaction: t,
    });
    result.entry.attachment_url = entry.attachment_url ?? null;
    await result.entry.save({ transaction: t });
    return result.entry;
  });
}
