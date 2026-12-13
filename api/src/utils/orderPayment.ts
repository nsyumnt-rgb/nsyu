import {
  CanonicalPaymentStatus,
  computeOrderAmounts,
  normalizePaymentStatusLabel,
} from "../constants/paymentStatus";

/**
 * Computes canonical Order Payment Status & balances.
 * When linked to a Bill (Sale), uses the real Sale totals/refunds; otherwise uses
 * the Order's own transaction-backed paid_amount, refunded_amount, and due_amount.
 */
type BillLike = {
  status?: string | null;
  payment_status?: string | null;
  total_amount?: unknown;
  paid_amount?: unknown;
  refunded_amount?: unknown;
  refund_pending?: boolean | null;
  payment_failed?: boolean | null;
} | null | undefined;

export function orderPaymentFromBill(sale: BillLike, orderStatus?: string | null): CanonicalPaymentStatus | null {
  if (!sale) return null;
  const total = Number(sale.total_amount) || 0;
  const paid = Number(sale.paid_amount) || 0;
  const refunded = Number(sale.refunded_amount) || 0;
  const explicitFlag =
    sale.refund_pending
      ? "Refund Pending"
      : sale.payment_failed
      ? "Failed"
      : normalizePaymentStatusLabel(sale.payment_status);

  return computeOrderAmounts({
    totalAmount: total,
    paidAmount: paid,
    refundedAmount: refunded,
    orderStatus: orderStatus || sale.status,
    currentPaymentStatus: explicitFlag,
  }).paymentStatus;
}

/** Returns order JSON enriched with canonical payment_status, paid_amount, due_amount, refunded_amount, and net_paid_amount. */
export function withBillPayment<T extends Record<string, any>>(json: T): T {
  const sale = json?.convertedSale;
  if (sale) {
    const total = Number(sale.total_amount ?? json.total_amount ?? 0) || 0;
    const paid = Number(sale.paid_amount ?? json.paid_amount ?? 0) || 0;
    const refunded = Number(sale.refunded_amount ?? json.refunded_amount ?? 0) || 0;
    const explicit =
      sale.refund_pending
        ? "Refund Pending"
        : sale.payment_failed
        ? "Failed"
        : normalizePaymentStatusLabel(sale.payment_status || json.payment_status);
    const computed = computeOrderAmounts({
      totalAmount: total,
      paidAmount: paid,
      refundedAmount: refunded,
      orderStatus: json.status === "BILLED" ? sale.status || json.status : json.status,
      currentPaymentStatus: explicit,
    });
    return {
      ...json,
      paid_amount: computed.paidAmount,
      due_amount: computed.dueAmount,
      refunded_amount: computed.refundedAmount,
      net_paid_amount: computed.netPaidAmount,
      overpaid_amount: computed.overpaidAmount,
      payment_status: computed.paymentStatus,
    };
  }

  const fallbackPaid = Number(json.paid_amount ?? json.advance_amount ?? 0) || 0;
  const fallbackRefunded = Number(json.refunded_amount ?? 0) || 0;
  const computed = computeOrderAmounts({
    totalAmount: Number(json.total_amount || 0),
    paidAmount: fallbackPaid,
    refundedAmount: fallbackRefunded,
    orderStatus: json.status,
    currentPaymentStatus: json.payment_status,
  });

  return {
    ...json,
    paid_amount: computed.paidAmount,
    due_amount: computed.dueAmount,
    refunded_amount: computed.refundedAmount,
    net_paid_amount: computed.netPaidAmount,
    overpaid_amount: computed.overpaidAmount,
    payment_status: computed.paymentStatus,
  };
}

/** Sequelize include for the bill linked to an order (money fields + payment flags). */
export const CONVERTED_SALE_ATTRS = [
  "id",
  "invoice_number",
  "status",
  "payment_status",
  "payment_method",
  "total_amount",
  "paid_amount",
  "due_amount",
  "refunded_amount",
  "refund_pending",
  "payment_failed",
];
