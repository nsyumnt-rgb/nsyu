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
] as const;

export const ORDER_WORKFLOW_TRANSITIONS: Record<string, string[]> = {
  draft: ["pending", "confirmed", "on_hold", "cancelled"],
  pending: ["confirmed", "processing", "ready_for_pickup", "dispatched", "shipped", "delivered", "on_hold", "cancelled"],
  confirmed: ["pending", "processing", "ready_for_pickup", "dispatched", "shipped", "delivered", "on_hold", "cancelled"],
  processing: ["confirmed", "ready_for_pickup", "dispatched", "shipped", "delivered", "on_hold", "cancelled"],
  ready_for_pickup: ["processing", "dispatched", "shipped", "delivered", "on_hold", "cancelled"],
  dispatched: ["shipped", "delivered", "on_hold", "returned", "cancelled"],
  shipped: ["dispatched", "delivered", "on_hold", "returned", "cancelled"],
  delivered: ["returned", "on_hold"],
  on_hold: ["pending", "confirmed", "processing", "ready_for_pickup", "dispatched", "shipped", "delivered", "cancelled"],
  returned: ["confirmed"],
  cancelled: ["pending", "confirmed"],
  billed: ["delivered", "returned"],
  converted_to_bill: ["delivered", "returned"],
};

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

export function normalizeOrderStatusKey(raw?: string | null): string {
  const s = String(raw || "pending").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "converted_to_bill" || s === "billed") return "billed";
  if (s === "ready" || s === "ready_for_collection") return "ready_for_pickup";
  if (s === "hold") return "on_hold";
  if (s === "completed") return "delivered";
  return s;
}

export function formatOrderStatusLabel(raw?: string | null): string {
  const norm = normalizeOrderStatusKey(raw);
  if (norm === "billed") return "Billed";
  return ORDER_STATUS_DEFINITIONS.find((d) => d.key === norm)?.label || String(raw || "Pending");
}

export function isOrderTransitionAllowed(fromStatus?: string | null, toStatus?: string | null): boolean {
  const f = normalizeOrderStatusKey(fromStatus);
  const t = normalizeOrderStatusKey(toStatus);
  if (f === t) return true;
  const list = ORDER_WORKFLOW_TRANSITIONS[f] || [];
  return list.includes(t);
}

export function normalizePaymentMethodCode(raw?: string | null): string {
  const s = String(raw || "cash").trim().toLowerCase();
  if (!s) return "cash";
  if (s === "cash") return "cash";
  if (s.includes("upi")) return "upi";
  if (s.includes("bank") || s.includes("transfer") || s.includes("neft") || s.includes("rtgs")) return "bank_transfer";
  if (s.includes("card") || s.includes("credit/debit")) return "card";
  if (s.includes("cheque") || s.includes("check")) return "cheque";
  if (s.includes("wallet")) return "wallet";
  if (s.includes("khata") || s.includes("pay later") || s.includes("credit")) return "khata";
  return "other";
}

export function formatPaymentMethodLabel(raw?: string | null): string {
  const code = normalizePaymentMethodCode(raw);
  return PAYMENT_METHODS_MASTER.find((m) => m.code === code)?.label || "Other";
}

export function normalizePaymentStatusLabel(raw?: string | null): CanonicalPaymentStatus {
  const s = String(raw || "").trim().toLowerCase().replace(/[_-]+/g, " ");
  if (s === "partially paid" || s === "partial") return "Partially Paid";
  if (s === "paid" || s === "completed") return "Paid";
  if (s === "overpaid" || s === "excess") return "Overpaid";
  if (s === "refund pending") return "Refund Pending";
  if (s === "partially refunded") return "Partially Refunded";
  if (s === "refunded") return "Refunded";
  if (s === "failed") return "Failed";
  return "Unpaid";
}

export function orderStatusToneClass(rawStatus?: string | null): string {
  const s = normalizeOrderStatusKey(rawStatus);
  return (
    (
      {
        draft: "bg-slate-100 text-slate-700 border-slate-200",
        pending: "bg-amber-50 text-amber-800 border-amber-200",
        confirmed: "bg-teal-50 text-teal-800 border-teal-200",
        processing: "bg-sky-50 text-sky-700 border-sky-200",
        ready_for_pickup: "bg-cyan-50 text-cyan-800 border-cyan-200",
        dispatched: "bg-blue-50 text-blue-700 border-blue-200",
        shipped: "bg-indigo-50 text-indigo-700 border-indigo-200",
        delivered: "bg-emerald-50 text-emerald-700 border-emerald-200",
        on_hold: "bg-orange-50 text-orange-800 border-orange-200",
        returned: "bg-purple-50 text-purple-800 border-purple-200",
        cancelled: "bg-rose-50 text-rose-700 border-rose-200",
        billed: "bg-violet-50 text-violet-700 border-violet-200",
      } as Record<string, string>
    )[s] || "bg-slate-100 text-slate-700 border-slate-200"
  );
}

export function paymentStatusToneClass(rawPay?: string | null): string {
  const p = normalizePaymentStatusLabel(rawPay);
  switch (p) {
    case "Paid":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Partially Paid":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Overpaid":
      return "bg-teal-50 text-teal-800 border-teal-200";
    case "Refund Pending":
      return "bg-orange-50 text-orange-800 border-orange-200";
    case "Partially Refunded":
      return "bg-purple-50 text-purple-700 border-purple-200";
    case "Refunded":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "Failed":
      return "bg-rose-100 text-rose-800 border-rose-300";
    default:
      return "bg-rose-50 text-rose-700 border-rose-200";
  }
}
