import { Op } from "sequelize";
import { sequelize, Customer, CustomerLedger, Sale } from "../models";
import { recordLedgerEntry } from "./ledger";

/**
 * Rebuilds customer-ledger entries for bills that have none at all (for
 * example after ledger rows were lost in a data reset). Posts what
 * saleController.createSale / cancelSale would have posted:
 *
 *   every bill   -> debit  total_amount  ("Sale", dated invoice_date)
 *   paid > 0     -> credit paid_amount   ("SalePayment")
 *   cancelled    -> credit total_amount  ("SaleCancellation") instead of the
 *                   payment + payment-reversal pair, which the ledger reader
 *                   would count as still owed.
 *
 * A bill with any ledger entry (debit, payment, cancellation...) is left
 * alone, so later payments already on the ledger are never doubled. A
 * customer is only repaired when the result equals their opening balance
 * plus the due amount on their open bills; otherwise it is reported and
 * skipped. Each repaired entry carries an idempotency key, so running the
 * repair twice adds nothing the second time.
 */

export interface PlannedEntry {
  saleId: number;
  invoiceNumber: string;
  customerId: number;
  shopId: number;
  entryType: "debit" | "credit";
  amount: number;
  referenceType: "Sale" | "SalePayment" | "SaleCancellation";
  entryDate: Date;
  description: string;
  idempotencyKey: string;
}

export interface CustomerRepairSummary {
  customerId: number;
  name: string;
  balanceNow: number;
  balanceAfter: number;
  dueOnBills: number;
  matches: boolean;
  entries: PlannedEntry[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Same rule as ledgerController.getCustomerLedger: +1 owes more, -1 owes less. */
function effect(e: CustomerLedger): 1 | -1 | 0 {
  if (e.status !== "active") return 0;
  if (e.entry_type === "debit") return 1;
  if (e.entry_type === "credit") return -1;
  if (e.entry_type === "reversal") {
    if (e.reference_type === "PaymentReversal") return 1;
    if (["SaleCancellation", "Return", "SaleReturn"].includes(e.reference_type)) return -1;
  }
  return 0;
}

export async function planLedgerRepair(ownerId: number): Promise<CustomerRepairSummary[]> {
  const [customers, sales, entries] = await Promise.all([
    Customer.findAll({ where: { owner_id: ownerId } }),
    Sale.findAll({ where: { owner_id: ownerId }, order: [["invoice_date", "ASC"], ["id", "ASC"]] }),
    CustomerLedger.findAll({ where: { owner_id: ownerId } }),
  ]);

  // Bills that already have at least one ledger row of any kind.
  const touchedSales = new Set<number>();
  for (const e of entries) {
    if (e.sale_id) touchedSales.add(Number(e.sale_id));
    if (e.reference_id && ["Sale", "SalePayment", "SaleCancellation"].includes(e.reference_type)) {
      touchedSales.add(Number(e.reference_id));
    }
  }

  const result: CustomerRepairSummary[] = [];
  for (const c of customers) {
    const cid = Number(c.id);
    const own = entries.filter((e) => Number(e.customer_id) === cid);
    const hasOpeningEntry = own.some(
      (e) => e.reference_type === "Opening_Balance" || Boolean(e.description?.toLowerCase().includes("opening"))
    );
    const opening = hasOpeningEntry ? 0 : Number(c.opening_balance) || 0;
    const balanceNow = round2(opening + own.reduce((s, e) => s + effect(e) * Number(e.amount), 0));

    const planned: PlannedEntry[] = [];
    const custSales = sales.filter((s) => Number(s.customer_id) === cid);
    for (const s of custSales) {
      const saleId = Number(s.id);
      if (touchedSales.has(saleId)) continue;
      const total = round2(Number(s.total_amount));
      const paid = round2(Number(s.paid_amount));
      if (total <= 0) continue;
      const base = {
        saleId,
        invoiceNumber: s.invoice_number,
        customerId: cid,
        shopId: Number(s.shop_id),
        entryDate: s.invoice_date,
      };
      planned.push({
        ...base,
        entryType: "debit",
        amount: total,
        referenceType: "Sale",
        description: `Sale ${s.invoice_number}`,
        idempotencyKey: `repair:sale-debit:${saleId}`,
      });
      if (s.status === "cancelled") {
        planned.push({
          ...base,
          entryType: "credit",
          amount: total,
          referenceType: "SaleCancellation",
          description: `Cancellation of bill ${s.invoice_number}`,
          idempotencyKey: `repair:sale-cancel:${saleId}`,
        });
      } else if (paid > 0) {
        planned.push({
          ...base,
          entryType: "credit",
          amount: Math.min(paid, total),
          referenceType: "SalePayment",
          description: `Payment for ${s.invoice_number}`,
          idempotencyKey: `repair:sale-credit:${saleId}`,
        });
      }
    }

    const delta = planned.reduce((sum, p) => sum + (p.entryType === "debit" ? p.amount : -p.amount), 0);
    const balanceAfter = round2(balanceNow + delta);
    const dueOnBills = round2(
      opening + custSales.filter((s) => s.status !== "cancelled").reduce((sum, s) => sum + Number(s.due_amount || 0), 0)
    );
    if (planned.length === 0 && Math.abs(balanceNow - dueOnBills) < 0.01) continue;
    result.push({
      customerId: cid,
      name: c.name,
      balanceNow,
      balanceAfter,
      dueOnBills,
      matches: Math.abs(balanceAfter - dueOnBills) < 0.01,
      entries: planned,
    });
  }
  return result;
}

/** Applies the plan for customers whose result matches their open bills. */
export async function applyLedgerRepair(params: {
  ownerId: number;
  actorType: "owner" | "employee";
  actorId: number;
}): Promise<{ applied: CustomerRepairSummary[]; skipped: CustomerRepairSummary[] }> {
  const plan = await planLedgerRepair(params.ownerId);
  const applied: CustomerRepairSummary[] = [];
  const skipped: CustomerRepairSummary[] = [];

  for (const cust of plan) {
    if (!cust.matches || cust.entries.length === 0) {
      skipped.push(cust);
      continue;
    }
    await sequelize.transaction(async (t) => {
      for (const p of cust.entries) {
        const exists = await CustomerLedger.findOne({
          where: { owner_id: params.ownerId, idempotency_key: p.idempotencyKey, status: { [Op.ne]: "reversed" } },
          transaction: t,
        });
        if (exists) continue;
        await recordLedgerEntry({
          ownerId: params.ownerId,
          shopId: p.shopId,
          customerId: p.customerId,
          saleId: p.saleId,
          entryType: p.entryType,
          amount: p.amount,
          referenceType: p.referenceType,
          referenceId: p.saleId,
          description: p.description,
          notes: "Restored by ledger repair",
          idempotencyKey: p.idempotencyKey,
          actorType: params.actorType,
          actorId: params.actorId,
          entryDate: p.entryDate,
          externalTransaction: t,
        });
      }
      // Cached balance = ledger total, exactly as the ledger view computes it.
      const customer = await Customer.findByPk(cust.customerId, { transaction: t, lock: t.LOCK.UPDATE });
      if (customer) {
        customer.current_balance = cust.balanceAfter;
        await customer.save({ transaction: t });
      }
    });
    applied.push(cust);
  }
  return { applied, skipped };
}
