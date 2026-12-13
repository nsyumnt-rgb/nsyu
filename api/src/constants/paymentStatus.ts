export const ORDER_STATUS_DEFINITIONS = [
  { key: "draft", label: "Draft", description: "Order created but not confirmed" },
  { key: "pending", label: "Pending", description: "Waiting for confirmation" },
  { key: "confirmed", label: "Confirmed", description: "Order confirmed" },
  { key: "processing", label: "Processing", description: "Order is being prepared" },
  { key: "ready_for_pickup", label: "Ready for Pickup", description: "Ready for customer collection" },
  { key: "dispatched", label: "Dispatched", description: "Handed over to delivery" },
  { key: "shipped", label: "Shipped", description: "In transit" },
  { key: "delivered", label: "Delivered", description: "Successfully delivered" },
  { key: "on_hold", label: "On Hold", description: "Temporarily stopped" },
  { key: "returned", label: "Returned", description: "Order returned by customer" },
  { key: "cancelled", label: "Cancelled", description: "Order cancelled" },
  { key: "BILLED", label: "Billed", description: "Converted to final GST invoice" },
] as const;

export const ORDER_STATUS_KEYS = [
  "draft",
  "pending",
  "confirmed",
  "processing",
  "ready_for_pickup",
  "dispatched",
  "shipped",
  "delivered",
  "on_hold",
  "returned",
  "cancelled",
  "converted_to_bill",
  "BILLED",
] as const;

export type CanonicalOrderStatus = (typeof ORDER_STATUS_KEYS)[number];

/**
 * Permitted Order Status workflow transitions.
 * Payment status is completely independent — e.g. an order can move to Delivered while Unpaid,
 * or be Cancelled without auto-refunding payments.
 */
export const ORDER_WORKFLOW_TRANSITIONS: Record<string, string[]> = {
  draft: ["pending", "confirmed", "on_hold", "cancelled"],
  pending: ["confirmed", "processing", "ready_for_pickup", "dispatched", "shipped", "delivered", "on_hold", "cancelled"],
  confirmed: ["pending", "processing", "ready_for_pickup", "dispatched", "shipped", "delivered", "on_hold", "cancelled"],
  processing: ["confirmed", "ready_for_pickup", "dispatched", "shipped", "delivered", "on_hold", "cancelled"],
  ready_for_pickup: ["processing", "dispatched", "shipped", "delivered", "on_hold", "cancelled"],
  dispatched: ["shipped", "delivered", "on_hold", "returned", "cancelled"],
  shipped: ["dispatched", "delivered", "on_hold", "returned", "cancelled"],
  delivered: ["returned", "on_hold", "BILLED"],
  on_hold: ["pending", "confirmed", "processing", "ready_for_pickup", "dispatched", "shipped", "delivered", "cancelled"],
  returned: ["confirmed", "refunded" as any].filter((s) => s !== "refunded"),
  cancelled: ["pending", "confirmed"],
  converted_to_bill: ["delivered", "returned"],
  BILLED: ["delivered", "returned"],
  billed: ["delivered", "returned"],
};

export function normalizeOrderStatusKey(raw?: string | null): string {
  const s = String(raw || "pending").trim();
  const low = s.toLowerCase().replace(/[\s-]+/g, "_");
  if (low === "billed" || low === "converted_to_bill") return "BILLED";
  if (low === "ready" || low === "ready_for_pickup" || low === "ready_for_collection") return "ready_for_pickup";
  if (low === "on_hold" || low === "hold") return "on_hold";
  if (low === "completed") return "delivered";
  if ((ORDER_STATUS_KEYS as readonly string[]).includes(low)) return low;
  return s;
}

export function formatOrderStatusLabel(raw?: string | null): string {
  const norm = normalizeOrderStatusKey(raw);
  const found = ORDER_STATUS_DEFINITIONS.find((d) => d.key === norm);
  return found ? found.label : String(raw || "Pending");
}

export function isPermittedOrderTransition(fromStatus: string, toStatus: string): boolean {
  const fromNorm = normalizeOrderStatusKey(fromStatus);
  const toNorm = normalizeOrderStatusKey(toStatus);
  if (fromNorm === toNorm) return true;
  const allowed = ORDER_WORKFLOW_TRANSITIONS[fromNorm] || ORDER_WORKFLOW_TRANSITIONS[String(fromStatus || "").toLowerCase()] || [];
  return allowed.includes(toNorm);
}

export const PAYMENT_STATUS_DEFINITIONS = [
  { key: "Unpaid", label: "Unpaid", description: "No payment received" },
  { key: "Partially Paid", label: "Partially Paid", description: "Partial amount received" },
  { key: "Paid", label: "Paid", description: "Full payment received" },
  { key: "Overpaid", label: "Overpaid", description: "Received amount exceeds payable amount" },
  { key: "Refund Pending", label: "Refund Pending", description: "Refund requested or initiated" },
  { key: "Partially Refunded", label: "Partially Refunded", description: "Partial refund completed" },
  { key: "Refunded", label: "Refunded", description: "Full refund completed" },
  { key: "Failed", label: "Failed", description: "Payment transaction failed" },
] as const;

export type CanonicalPaymentStatus = (typeof PAYMENT_STATUS_DEFINITIONS)[number]["key"];

export const PAYMENT_METHODS_MASTER = [
  { code: "cash", label: "Cash" },
  { code: "upi", label: "UPI" },
  { code: "bank_transfer", label: "Bank Transfer" },
  { code: "card", label: "Credit / Debit Card" },
  { code: "cheque", label: "Cheque" },
  { code: "wallet", label: "Wallet" },
  { code: "khata", label: "Khata (Pay Later)" },
  { code: "other", label: "Other" },
] as const;

export type PaymentMethodCode = (typeof PAYMENT_METHODS_MASTER)[number]["code"];

export function normalizePaymentMethodCode(raw?: string | null): PaymentMethodCode {
  const s = String(raw || "cash").trim().toLowerCase();
  if (!s) return "cash";
  if (s === "cash") return "cash";
  if (s.includes("upi")) return "upi";
  if (s.includes("bank") || s.includes("neft") || s.includes("rtgs") || s.includes("imps") || s.includes("transfer")) {
    return "bank_transfer";
  }
  if (s.includes("card") || s.includes("credit card") || s.includes("debit card") || s.includes("credit/debit")) {
    return "card";
  }
  if (s.includes("cheque") || s.includes("check")) return "cheque";
  if (s.includes("wallet") || s.includes("paytm") || s.includes("phonepe wallet")) return "wallet";
  if (s.includes("khata") || s.includes("pay later") || s.includes("credit")) return "khata";
  return "other";
}

export function formatPaymentMethodLabel(raw?: string | null): string {
  const code = normalizePaymentMethodCode(raw);
  return PAYMENT_METHODS_MASTER.find((m) => m.code === code)?.label || "Other";
}

export function normalizePaymentStatusLabel(raw?: string | null): CanonicalPaymentStatus | null {
  const s = String(raw || "").trim().toLowerCase().replace(/[_-]+/g, " ");
  if (!s) return null;
  if (s === "unpaid" || s === "pending") return "Unpaid";
  if (s === "partially paid" || s === "partial") return "Partially Paid";
  if (s === "paid" || s === "completed") return "Paid";
  if (s === "overpaid" || s === "excess") return "Overpaid";
  if (s === "refund pending") return "Refund Pending";
  if (s === "partially refunded") return "Partially Refunded";
  if (s === "refunded") return "Refunded";
  if (s === "failed") return "Failed";
  return null;
}

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export interface ComputedOrderPayment {
  totalAmount: number;
  paidAmount: number;
  refundedAmount: number;
  netPaidAmount: number;
  dueAmount: number;
  overpaidAmount: number;
  paymentStatus: CanonicalPaymentStatus;
}

/**
 * Computes Payment Status and due/overpaid balances strictly from actual transaction sums
 * (payments received and refunds issued) plus explicit non-monetary workflow states (Refund Pending / Failed).
 * Cancelled orders do NOT auto-refund — paid amounts stay recorded until an explicit refund transaction is created.
 */
export function computeOrderAmounts(input: {
  totalAmount: number;
  paidAmount: number;
  refundedAmount?: number;
  orderStatus?: string | null;
  currentPaymentStatus?: string | null;
}): ComputedOrderPayment {
  const totalAmount = Math.max(0, r2(Number(input.totalAmount || 0)));
  const paidAmount = Math.max(0, r2(Number(input.paidAmount || 0)));
  const refundedAmount = Math.max(0, r2(Number(input.refundedAmount || 0)));
  const orderNorm = normalizeOrderStatusKey(input.orderStatus);
  const currentFlag = normalizePaymentStatusLabel(input.currentPaymentStatus);

  const isClosedWithoutObligation = orderNorm === "cancelled" || orderNorm === "returned";
  const rawDue = Math.max(0, r2(totalAmount - paidAmount));
  const dueAmount = isClosedWithoutObligation ? 0 : rawDue <= 0.01 ? 0 : rawDue;
  const overpaidAmount = Math.max(0, r2(paidAmount - totalAmount));
  const netPaidAmount = Math.max(0, r2(paidAmount - refundedAmount));

  let paymentStatus: CanonicalPaymentStatus;

  if (refundedAmount > 0.01) {
    if (paidAmount > 0.01 && refundedAmount >= paidAmount - 0.01) {
      paymentStatus = "Refunded";
    } else if (totalAmount > 0 && refundedAmount >= totalAmount - 0.01 && paidAmount <= 0.01) {
      paymentStatus = "Refunded";
    } else {
      paymentStatus = "Partially Refunded";
    }
  } else if (currentFlag === "Refund Pending" && paidAmount > 0.01) {
    paymentStatus = "Refund Pending";
  } else if (paidAmount <= 0.01) {
    paymentStatus = currentFlag === "Failed" ? "Failed" : "Unpaid";
  } else if (paidAmount > totalAmount + 0.01) {
    paymentStatus = "Overpaid";
  } else if (totalAmount > 0 && paidAmount >= totalAmount - 0.01) {
    paymentStatus = "Paid";
  } else if (totalAmount === 0 && paidAmount > 0.01) {
    paymentStatus = "Overpaid";
  } else {
    paymentStatus = "Partially Paid";
  }

  return {
    totalAmount,
    paidAmount,
    refundedAmount,
    netPaidAmount,
    dueAmount,
    overpaidAmount,
    paymentStatus,
  };
}
