import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { cancelSale, downloadInvoicePdf, listSales, recordSalePayment, recordSaleRefund, updateSale } from "../api/sales";
import { getOrders, getOrderChannel, recordOrderPayment, recordOrderRefund, updateOrderStatus, type OrderRecord } from "../api/orders";
import {
  ORDER_STATUS_DEFINITIONS,
  PAYMENT_METHODS_MASTER,
  PAYMENT_STATUS_DEFINITIONS,
  type CanonicalPaymentStatus,
  formatOrderStatusLabel,
  formatPaymentMethodLabel,
  isOrderTransitionAllowed,
  normalizeOrderStatusKey,
  normalizePaymentMethodCode,
  normalizePaymentStatusLabel,
  orderStatusToneClass,
  paymentStatusToneClass,
} from "../constants/orderPayment";
import { apiErrorMessage } from "../api/client";
import { useAuthStore } from "../store/authStore";
import { usePermission } from "../hooks/usePermission";
import RequireModule from "../components/RequireModule";
import ReferenceLink from "../components/ReferenceLink";
import type { Sale } from "../types";
import { EmptyState, Icon, Modal, Pagination, SearchInput, SuiteKpiCard } from "../components/ui";
import { CompactStatusSelect } from "../components/CompactStatusSelect";
import Sales from "./Sales";
import Orders from "./Orders";
import ShippingLabelModal from "../components/ShippingLabelModal";

export type BillOrderMode = "all" | "bills" | "orders";
type PillFilter =
  | "all"
  | "paid"
  | "partially_paid"
  | "unpaid"
  | "overpaid"
  | "refund_pending"
  | "refunded"
  | "pending"
  | "billed"
  | "cancelled";
type DateWindow = "all" | "today" | "7d" | "30d";

function formatUnits(items?: Array<{ quantity?: number | null }>): string {
  const qty = (items || []).reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  if (qty <= 0) return "—";
  return `${qty} ${qty === 1 ? "unit" : "units"}`;
}

const inr0 = (n: number | string) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const inr2 = (n: number | string) =>
  "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function isBilledOrder(o: OrderRecord): boolean {
  return (
    String(o.status || "").toUpperCase() === "BILLED" ||
    String(o.status || "").toLowerCase() === "converted_to_bill" ||
    Boolean(o.converted_sale_id || o.billed_bill_id)
  );
}

type UnifiedRow =
  | {
      kind: "bill";
      key: string;
      sortTime: number;
      dateStr: string;
      refNumber: string;
      customerName: string;
      customerPhone: string;
      customerId?: number;
      unitsText: string;
      totalAmount: number;
      paidAmount: number;
      dueAmount: number;
      refundedAmount: number;
      overpaidAmount: number;
      paymentMethod: string;
      paymentStatus: CanonicalPaymentStatus;
      paymentStatusKey: "paid" | "partially_paid" | "unpaid";
      statusKey: string;
      sale: Sale;
    }
  | {
      kind: "order";
      key: string;
      sortTime: number;
      dateStr: string;
      refNumber: string;
      customerName: string;
      customerPhone: string;
      unitsText: string;
      totalAmount: number;
      paidAmount: number;
      dueAmount: number;
      refundedAmount: number;
      overpaidAmount: number;
      paymentMethod: string;
      paymentStatus: CanonicalPaymentStatus;
      paymentStatusKey: "paid" | "partially_paid" | "unpaid";
      statusKey: string;
      order: OrderRecord;
    };

function BillsOrdersInner({ defaultMode = "all" }: { defaultMode?: BillOrderMode }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const shopId = useAuthStore((s) => s.shopId);
  const { can } = usePermission();

  const urlType = params.get("type");
  const mode: BillOrderMode =
    urlType === "bills" || urlType === "orders" || urlType === "all" ? urlType : defaultMode;

  const setMode = (next: BillOrderMode) => {
    setParams(next === "all" ? {} : { type: next }, { replace: true });
  };

  // Optional full-page sub-workflow when user opens New Bill, New Order, or Order Details
  const [subWorkflow, setSubWorkflow] = useState<
    | null
    | { kind: "new_bill" }
    | { kind: "order_flow"; step: "create" | "view" | "invoice"; orderId?: number | null }
  >(null);

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [openActionRowKey, setOpenActionRowKey] = useState<string | null>(null);

  // Unified data
  const [sales, setSales] = useState<Sale[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Filters
  const [pillFilter, setPillFilter] = useState<PillFilter>("all");
  const [dateWindow, setDateWindow] = useState<DateWindow>("all");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("all");
  const [statusSelectFilter, setStatusSelectFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Row save / action state
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [labelOrderId, setLabelOrderId] = useState<number | null>(null);

  // Inline Payment / Refund Transaction Modal (for both Orders and Bills)
  const [txTarget, setTxTarget] = useState<{
    kind: "order" | "bill";
    id: number;
    refNumber: string;
    txType: "payment" | "refund";
    intendedStatus: CanonicalPaymentStatus;
    totalAmount: number;
    paidAmount: number;
    dueAmount: number;
    refundedAmount: number;
    defaultMethod: string;
  } | null>(null);
  const [txAmount, setTxAmount] = useState("");
  const [txMethod, setTxMethod] = useState("cash");
  const [txReference, setTxReference] = useState("");
  const [txNotes, setTxNotes] = useState("");
  const [txSaving, setTxSaving] = useState(false);

  const canEditOrderStatus = can("orders", "edit");
  const canRecordPayment = can("billing", "create") || can("orders", "edit");

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  };

  const loadAll = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      listSales({ shopId: shopId || undefined }).catch(() => ({ data: { data: [] as Sale[] } })),
      getOrders({ shopId: shopId || undefined } as any).catch(() => ({ data: { data: [] as OrderRecord[] } })),
    ])
      .then(([sRes, oRes]) => {
        setSales(sRes.data?.data ?? []);
        setOrders(oRes.data?.data ?? []);
      })
      .catch((err) => setError(apiErrorMessage(err, "Could not load bills & orders")))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!subWorkflow) loadAll();
  }, [subWorkflow, shopId]);

  const typeFilterDropdown = (
    <select
      value={mode}
      onChange={(e) => setMode(e.target.value as BillOrderMode)}
      aria-label="Filter by Bill or Order"
      className="input h-8 w-auto py-1 pr-7 text-xs font-extrabold bg-emerald-50 border-emerald-300 text-emerald-950 cursor-pointer shrink-0"
    >
      <option value="all">All (Bills &amp; Orders)</option>
      <option value="bills">Bills Only</option>
      <option value="orders">Orders Only</option>
    </select>
  );

  function openTransactionModal(params: {
    kind: "order" | "bill";
    id: number;
    refNumber: string;
    txType: "payment" | "refund";
    intendedStatus: CanonicalPaymentStatus;
    totalAmount: number;
    paidAmount: number;
    dueAmount: number;
    refundedAmount: number;
    defaultMethod: string;
  }) {
    const remainingDue = Math.max(0, Math.round((params.totalAmount - params.paidAmount) * 100) / 100);
    const refundable = Math.max(0, Math.round((params.paidAmount - params.refundedAmount) * 100) / 100);
    let suggested = 0;
    if (params.txType === "refund") {
      suggested = params.intendedStatus === "Partially Refunded" ? Math.max(1, Math.round(refundable / 2)) : refundable;
    } else if (params.intendedStatus === "Partially Paid") {
      suggested = Math.max(1, Math.round((remainingDue > 0 ? remainingDue : params.totalAmount) / 2));
    } else if (params.intendedStatus === "Overpaid") {
      suggested = (remainingDue > 0 ? remainingDue : 0) + 100;
    } else {
      suggested = remainingDue > 0 ? remainingDue : params.totalAmount;
    }
    setTxTarget(params);
    setTxAmount(suggested > 0 ? String(suggested) : "");
    setTxMethod(normalizePaymentMethodCode(params.defaultMethod));
    setTxReference("");
    setTxNotes("");
  }

  async function handleOrderStatusDropdown(ord: OrderRecord, nextStatus: string) {
    if (!canEditOrderStatus) {
      setError("You do not have permission to change order status.");
      return;
    }
    const curNorm = isBilledOrder(ord) ? "billed" : normalizeOrderStatusKey(ord.status);
    if (nextStatus === curNorm) return;
    if (!isOrderTransitionAllowed(curNorm, nextStatus)) {
      setError(`Workflow rule: Cannot change order status from "${formatOrderStatusLabel(curNorm)}" to "${formatOrderStatusLabel(nextStatus)}".`);
      return;
    }
    if (nextStatus === "cancelled") {
      const ok = window.confirm(
        `Cancel Order #${ord.order_number}?\n\nNote: Cancelled orders do NOT automatically mark payments as refunded. Refunds must be recorded separately.`
      );
      if (!ok) return;
    }
    if (nextStatus === "returned") {
      const ok = window.confirm(`Mark Order #${ord.order_number} as Returned?`);
      if (!ok) return;
    }
    const key = `order-${ord.id}`;
    setSavingKey(key);
    setError(null);
    try {
      const res = await updateOrderStatus(ord.id, { status: nextStatus });
      const updated = res?.data?.data;
      if (updated) {
        setOrders((prev) => prev.map((o) => (o.id === ord.id ? { ...o, ...updated } : o)));
      } else {
        loadAll();
      }
      showToast(`Order ${ord.order_number} -> ${formatOrderStatusLabel(nextStatus)}`);
    } catch (err) {
      const msg = apiErrorMessage(err, "Could not update order status");
      if (nextStatus === "delivered" && /otp/i.test(msg)) {
        setSubWorkflow({ kind: "order_flow", step: "view", orderId: ord.id });
      } else {
        setError(msg);
      }
    } finally {
      setSavingKey(null);
    }
  }

  async function handleRowPaymentDropdown(row: UnifiedRow, targetPayStatus: CanonicalPaymentStatus) {
    if (!canRecordPayment) {
      setError("You do not have permission to manage payment statuses or record payments.");
      return;
    }
    if (targetPayStatus === row.paymentStatus) return;

    const idNum = row.kind === "order" ? row.order.id : row.sale.id;
    const ref = row.refNumber;
    const total = row.totalAmount;
    const paid = row.paidAmount;
    const refunded = row.refundedAmount;
    const due = row.dueAmount;

    if (targetPayStatus === "Paid" || targetPayStatus === "Partially Paid" || targetPayStatus === "Overpaid") {
      openTransactionModal({
        kind: row.kind,
        id: idNum,
        refNumber: ref,
        txType: "payment",
        intendedStatus: targetPayStatus,
        totalAmount: total,
        paidAmount: paid,
        dueAmount: due,
        refundedAmount: refunded,
        defaultMethod: row.paymentMethod,
      });
      return;
    }

    if (targetPayStatus === "Partially Refunded" || targetPayStatus === "Refunded") {
      const refundable = Math.max(0, paid - refunded);
      if (refundable <= 0.01) {
        setError(`Cannot record a refund on ${ref}: ₹0 refundable balance.`);
        return;
      }
      openTransactionModal({
        kind: row.kind,
        id: idNum,
        refNumber: ref,
        txType: "refund",
        intendedStatus: targetPayStatus,
        totalAmount: total,
        paidAmount: paid,
        dueAmount: due,
        refundedAmount: refunded,
        defaultMethod: row.paymentMethod,
      });
      return;
    }

    if (targetPayStatus === "Refund Pending") {
      if (paid <= 0.01) {
        setError(`Cannot mark Refund Pending on ${ref}: no payment has been received yet.`);
        return;
      }
      if (!window.confirm(`Mark ${ref} as Refund Pending?\n\nA separate refund transaction will still be needed once money is returned.`)) {
        return;
      }
      setSavingKey(row.key);
      setError(null);
      try {
        if (row.kind === "order") {
          await recordOrderRefund(idNum, { markPending: true });
        } else {
          await recordSaleRefund(idNum, { markPending: true });
        }
        showToast(`${ref} marked Refund Pending`);
        loadAll();
      } catch (err) {
        setError(apiErrorMessage(err, "Could not update refund pending status"));
      } finally {
        setSavingKey(null);
      }
      return;
    }

    if (targetPayStatus === "Failed") {
      if (!window.confirm(`Record a Failed payment status for ${ref}?`)) return;
      setSavingKey(row.key);
      setError(null);
      try {
        if (row.kind === "order") {
          await recordOrderPayment(idNum, {
            amount: 0,
            paymentMethod: normalizePaymentMethodCode(row.paymentMethod),
            status: "failed",
            notes: "Marked failed from Bill/Order listing",
          });
        } else {
          await recordSalePayment(idNum, {
            amount: 0,
            method: normalizePaymentMethodCode(row.paymentMethod),
            status: "failed",
            notes: "Marked failed from Bill/Order listing",
          });
        }
        showToast(`${ref} marked Failed`);
        loadAll();
      } catch (err) {
        setError(apiErrorMessage(err, "Could not mark payment as failed"));
      } finally {
        setSavingKey(null);
      }
      return;
    }

    if (targetPayStatus === "Unpaid") {
      if (paid > 0.01) {
        if (row.kind === "bill") {
          if (!window.confirm(`Reverse received payment (₹${paid}) on ${ref} and set to Unpaid?`)) return;
          setSavingKey(row.key);
          try {
            await updateSale(idNum, { status: "unpaid" });
            showToast(`${ref} reverted to Unpaid`);
            loadAll();
          } catch (err) {
            setError(apiErrorMessage(err, "Could not revert payment"));
          } finally {
            setSavingKey(null);
          }
        } else {
          setError(`${ref} already has ₹${paid} received. Issue a Refund instead of marking Unpaid directly.`);
        }
        return;
      }
      setSavingKey(row.key);
      try {
        if (row.kind === "order") {
          await updateOrderStatus(idNum, { payment_status: "Unpaid" });
        } else {
          await updateSale(idNum, { status: "unpaid" });
        }
        showToast(`${ref} set to Unpaid`);
        loadAll();
      } catch (err) {
        setError(apiErrorMessage(err, "Could not set Unpaid"));
      } finally {
        setSavingKey(null);
      }
    }
  }

  async function handleQuickBillUpdate(sale: Sale, nextStatus: string) {
    const key = `bill-${sale.id}`;
    if (nextStatus === "cancelled") {
      const ok = window.confirm(
        `Cancel bill ${sale.invoice_number}?\n\nCancelled bills preserve payment records (no auto-refund).`
      );
      if (!ok) return;
    }
    setSavingKey(key);
    setError(null);
    try {
      const res = await updateSale(sale.id, { status: nextStatus });
      const updated = res?.data?.data;
      if (updated) {
        setSales((prev) => prev.map((s) => (s.id === sale.id ? { ...s, ...updated } : s)));
      } else {
        loadAll();
      }
      showToast(`Bill ${sale.invoice_number} updated`);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not update bill status"));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleTransactionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!txTarget) return;
    const amt = Number(txAmount);
    if (!amt || amt <= 0) {
      setError("Please enter a valid positive transaction amount.");
      return;
    }
    if (txTarget.txType === "refund") {
      const maxRefund = Math.max(0, txTarget.paidAmount - txTarget.refundedAmount);
      if (amt > maxRefund + 0.01) {
        setError(`Refund amount ₹${amt} exceeds refundable paid balance of ₹${maxRefund}.`);
        return;
      }
    }

    setTxSaving(true);
    setError(null);
    const idempotencyKey =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `tx-${txTarget.kind}-${txTarget.id}-${Date.now()}`;

    try {
      if (txTarget.kind === "order") {
        if (txTarget.txType === "payment") {
          await recordOrderPayment(txTarget.id, {
            amount: amt,
            paymentMethod: txMethod,
            referenceNumber: txReference.trim() || undefined,
            notes: txNotes.trim() || undefined,
          });
        } else {
          await recordOrderRefund(txTarget.id, {
            amount: amt,
            paymentMethod: txMethod,
            referenceNumber: txReference.trim() || undefined,
            notes: txNotes.trim() || undefined,
          });
        }
      } else {
        if (txTarget.txType === "payment") {
          await recordSalePayment(txTarget.id, {
            amount: amt,
            method: txMethod,
            referenceCode: txReference.trim() || undefined,
            notes: txNotes.trim() || undefined,
            allowAdvance: txTarget.intendedStatus === "Overpaid" || amt > txTarget.dueAmount,
            idempotencyKey,
          });
        } else {
          await recordSaleRefund(txTarget.id, {
            amount: amt,
            paymentMethod: txMethod,
            referenceNumber: txReference.trim() || undefined,
            notes: txNotes.trim() || undefined,
          });
        }
      }
      showToast(
        `${txTarget.txType === "refund" ? "Refund" : "Payment"} of ${inr2(amt)} (${formatPaymentMethodLabel(txMethod)}) saved for ${txTarget.refNumber}`
      );
      setTxTarget(null);
      loadAll();
    } catch (err) {
      setError(apiErrorMessage(err, `Could not record ${txTarget.txType}`));
    } finally {
      setTxSaving(false);
    }
  }

  async function handleCancelBill(sale: Sale) {
    const reason = prompt("Enter cancellation reason:");
    if (!reason) return;
    setSavingKey(`bill-${sale.id}`);
    try {
      await cancelSale(sale.id, reason);
      showToast(`Bill ${sale.invoice_number} cancelled`);
      loadAll();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not cancel bill"));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleDownloadPdf(saleId: number, invoiceNum: string) {
    try {
      const res = await downloadInvoicePdf(saleId);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `Bill_${invoiceNum}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not download PDF"));
    }
  }

  const unifiedRows = useMemo<UnifiedRow[]>(() => {
    const billRows: UnifiedRow[] = sales.map((s) => {
      const dt = s.invoice_date || s.created_at || "";
      const stKey = String(s.status || "unpaid").toLowerCase();
      const total = Number(s.total_amount || 0);
      const paid = Number(s.paid_amount || 0);
      const refunded = Number(s.refunded_amount || 0);
      const due = stKey === "cancelled" || stKey === "returned" ? 0 : Math.max(0, Number(s.due_amount ?? Math.max(0, total - paid)));
      const overpaid = Math.max(0, Math.round((paid - total) * 100) / 100);
      let resolvedPay: CanonicalPaymentStatus = normalizePaymentStatusLabel(s.payment_status);
      if (!s.payment_status) {
        if (refunded > 0.01) resolvedPay = paid > 0.01 && refunded >= paid - 0.01 ? "Refunded" : "Partially Refunded";
        else if (s.refund_pending && paid > 0.01) resolvedPay = "Refund Pending";
        else if (s.payment_failed && paid <= 0.01) resolvedPay = "Failed";
        else if (paid > total + 0.01) resolvedPay = "Overpaid";
        else if (total > 0 && paid >= total - 0.01) resolvedPay = "Paid";
        else if (paid > 0.01) resolvedPay = "Partially Paid";
        else resolvedPay = "Unpaid";
      }
      const payKey: "paid" | "partially_paid" | "unpaid" =
        resolvedPay === "Paid" || resolvedPay === "Overpaid"
          ? "paid"
          : resolvedPay === "Partially Paid"
          ? "partially_paid"
          : "unpaid";

      return {
        kind: "bill",
        key: `bill-${s.id}`,
        sortTime: dt ? new Date(dt).getTime() : 0,
        dateStr: dt,
        refNumber: s.invoice_number,
        customerName: s.customer?.name || "Walk-in",
        customerPhone: s.customer?.phone || "",
        customerId: s.customer?.id,
        unitsText: formatUnits(s.items),
        totalAmount: total,
        paidAmount: paid,
        dueAmount: due,
        refundedAmount: refunded,
        overpaidAmount: overpaid,
        paymentMethod: formatPaymentMethodLabel(s.payment_method),
        paymentStatus: resolvedPay,
        paymentStatusKey: payKey,
        statusKey: stKey,
        sale: s,
      };
    });

    const orderRows: UnifiedRow[] = orders.map((o) => {
      const dt = o.order_date || o.created_at || "";
      const stKey = isBilledOrder(o) ? "billed" : normalizeOrderStatusKey(o.status);
      const total = Number(o.total_amount || 0);
      const paid = Number(o.convertedSale?.paid_amount ?? o.paid_amount ?? o.advance_amount ?? 0);
      const refunded = Number(o.convertedSale?.refunded_amount ?? o.refunded_amount ?? 0);
      const isClosed = stKey === "cancelled" || stKey === "returned";
      const due = isClosed
        ? 0
        : Number(o.convertedSale?.due_amount ?? o.due_amount ?? Math.max(0, total - paid));
      const overpaid = Math.max(0, Math.round((paid - total) * 100) / 100);
      const resolvedPay = normalizePaymentStatusLabel(o.payment_status);
      const payKey: "paid" | "partially_paid" | "unpaid" =
        resolvedPay === "Paid" || resolvedPay === "Overpaid"
          ? "paid"
          : resolvedPay === "Partially Paid"
          ? "partially_paid"
          : "unpaid";

      return {
        kind: "order",
        key: `order-${o.id}`,
        sortTime: dt ? new Date(dt).getTime() : 0,
        dateStr: dt,
        refNumber: o.order_number,
        customerName: o.customer?.name || "Walk-in customer",
        customerPhone: o.customer?.phone || "",
        unitsText: formatUnits(o.items),
        totalAmount: total,
        paidAmount: paid,
        dueAmount: Math.max(0, due),
        refundedAmount: refunded,
        overpaidAmount: overpaid,
        paymentMethod: formatPaymentMethodLabel(o.convertedSale?.payment_method || o.payment_method),
        paymentStatus: resolvedPay,
        paymentStatusKey: payKey,
        statusKey: stKey,
        order: o,
      };
    });

    return [...billRows, ...orderRows].sort((a, b) => b.sortTime - a.sortTime);
  }, [sales, orders]);

  const modeScopedRows = useMemo(() => {
    if (mode === "bills") return unifiedRows.filter((r) => r.kind === "bill");
    if (mode === "orders") return unifiedRows.filter((r) => r.kind === "order");
    return unifiedRows;
  }, [unifiedRows, mode]);

  const customerOptions = useMemo(() => {
    const names = Array.from(new Set(modeScopedRows.map((r) => r.customerName).filter(Boolean)));
    return names.sort((a, b) => a.localeCompare(b));
  }, [modeScopedRows]);

  const counts = useMemo(() => {
    let paid = 0;
    let partial = 0;
    let unpaid = 0;
    let overpaid = 0;
    let refundPending = 0;
    let refunded = 0;
    let pending = 0;
    let billed = 0;
    let cancelled = 0;
    for (const r of modeScopedRows) {
      if (r.statusKey === "cancelled" || r.statusKey === "returned") cancelled += 1;
      if (r.paymentStatus === "Paid") paid += 1;
      else if (r.paymentStatus === "Overpaid") overpaid += 1;
      else if (r.paymentStatus === "Partially Paid") partial += 1;
      else if (r.paymentStatus === "Refund Pending") refundPending += 1;
      else if (r.paymentStatus === "Refunded" || r.paymentStatus === "Partially Refunded") refunded += 1;
      else unpaid += 1;
      if (
        r.kind === "order" &&
        ["draft", "pending", "confirmed", "processing", "ready_for_pickup", "dispatched", "shipped", "on_hold"].includes(r.statusKey)
      ) {
        pending += 1;
      }
      if (r.kind === "order" && r.statusKey === "billed") billed += 1;
    }
    return { paid, partial, unpaid, overpaid, refundPending, refunded, pending, billed, cancelled };
  }, [modeScopedRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return modeScopedRows.filter((row) => {
      if (pillFilter === "paid" && row.paymentStatus !== "Paid") return false;
      if (pillFilter === "partially_paid" && row.paymentStatus !== "Partially Paid") return false;
      if (pillFilter === "overpaid" && row.paymentStatus !== "Overpaid") return false;
      if (pillFilter === "refund_pending" && row.paymentStatus !== "Refund Pending") return false;
      if (pillFilter === "refunded" && row.paymentStatus !== "Refunded" && row.paymentStatus !== "Partially Refunded") return false;
      if (pillFilter === "unpaid" && row.paymentStatus !== "Unpaid" && row.paymentStatus !== "Failed") return false;
      if (
        pillFilter === "pending" &&
        !(
          row.kind === "order" &&
          ["draft", "pending", "confirmed", "processing", "ready_for_pickup", "dispatched", "shipped", "on_hold"].includes(row.statusKey)
        )
      ) {
        return false;
      }
      if (pillFilter === "billed" && !(row.kind === "order" && row.statusKey === "billed")) return false;
      if (pillFilter === "cancelled" && row.statusKey !== "cancelled" && row.statusKey !== "returned") return false;

      if (dateWindow !== "all" && row.sortTime > 0) {
        if (dateWindow === "today" && row.sortTime < startOfToday.getTime()) return false;
        if (dateWindow === "7d" && row.sortTime < now - 7 * 86400000) return false;
        if (dateWindow === "30d" && row.sortTime < now - 30 * 86400000) return false;
      }

      if (customerFilter !== "all" && row.customerName !== customerFilter) return false;

      if (paymentMethodFilter !== "all") {
        if (normalizePaymentMethodCode(row.paymentMethod) !== paymentMethodFilter) return false;
      }

      if (statusSelectFilter !== "all") {
        if (statusSelectFilter.startsWith("pay:")) {
          const targetPay = statusSelectFilter.slice(4);
          if (row.paymentStatus !== targetPay) return false;
        } else if (statusSelectFilter === "completed") {
          if (!(row.statusKey === "delivered" || row.statusKey === "billed" || row.statusKey === "paid")) return false;
        } else if (row.statusKey !== statusSelectFilter) {
          return false;
        }
      }

      if (q) {
        const match =
          row.refNumber.toLowerCase().includes(q) ||
          row.customerName.toLowerCase().includes(q) ||
          row.customerPhone.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [modeScopedRows, pillFilter, dateWindow, customerFilter, paymentMethodFilter, statusSelectFilter, search]);

  useEffect(() => {
    setPage(1);
  }, [mode, pillFilter, dateWindow, customerFilter, paymentMethodFilter, statusSelectFilter, search, pageSize]);

  if (subWorkflow?.kind === "new_bill") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2">
          <button
            type="button"
            onClick={() => setSubWorkflow(null)}
            className="btn-secondary btn-sm"
          >
            <Icon name="left" className="w-3.5 h-3.5" /> Back to Bill / Order
          </button>
          <span className="text-xs font-semibold text-slate-500">Create &amp; manage bills</span>
        </div>
        <Sales initialCreate onConsumedInitialCreate={() => {}} />
      </div>
    );
  }

  if (subWorkflow?.kind === "order_flow") {
    if (subWorkflow.step === "view") {
      return (
        <Orders
          initialStep="view"
          initialOrderId={subWorkflow.orderId ?? null}
          initialOrderStep="view"
          onBack={() => {
            setSubWorkflow(null);
            loadAll();
          }}
          onConsumedInitialOrder={() => {}}
          onConsumedInitialStep={() => {}}
        />
      );
    }
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2">
          <button
            type="button"
            onClick={() => setSubWorkflow(null)}
            className="btn-secondary btn-sm"
          >
            <Icon name="left" className="w-3.5 h-3.5" /> Back to Bill / Order
          </button>
          <span className="text-xs font-semibold text-slate-500">Order workflow</span>
        </div>
        <Orders
          initialStep={subWorkflow.step}
          initialOrderId={subWorkflow.orderId ?? null}
          initialOrderStep={subWorkflow.step === "invoice" ? "invoice" : "view"}
          onBack={() => {
            setSubWorkflow(null);
            loadAll();
          }}
          onConsumedInitialOrder={() => {}}
          onConsumedInitialStep={() => {}}
        />
      </div>
    );
  }

  const liveSales = sales.filter((s) => s.status !== "cancelled");
  const totalBilled = liveSales.reduce((a, s) => a + Number(s.total_amount || 0), 0);
  const totalCollected = liveSales.reduce((a, s) => a + Number(s.paid_amount || 0), 0);
  const totalDue = liveSales.reduce((a, s) => a + Number(s.due_amount || 0), 0);
  const collectedPct = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const curPage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((curPage - 1) * pageSize, curPage * pageSize);

  const allVisibleChecked = pageRows.length > 0 && pageRows.every((r) => selectedKeys.includes(r.key));
  const toggleSelectAll = () => {
    if (allVisibleChecked) {
      setSelectedKeys((prev) => prev.filter((k) => !pageRows.some((r) => r.key === k)));
    } else {
      setSelectedKeys((prev) => Array.from(new Set([...prev, ...pageRows.map((r) => r.key)])));
    }
  };
  const toggleSelectRow = (key: string) => {
    setSelectedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const resetFilters = () => {
    setPillFilter("all");
    setDateWindow("all");
    setCustomerFilter("all");
    setPaymentMethodFilter("all");
    setStatusSelectFilter("all");
    setSearch("");
  };

  const orderStatusTone = (o: OrderRecord) =>
    orderStatusToneClass(isBilledOrder(o) ? "billed" : o.status);
  const orderPayTone = (p?: string) => paymentStatusToneClass(p);
  const billPayTone = (p?: string) => paymentStatusToneClass(p);

  const billStatusTone = (st: string) => {
    if (st === "paid") return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (st === "partially_paid") return "bg-sky-50 text-sky-700 border-sky-200";
    if (st === "cancelled" || st === "returned") return "bg-slate-100 text-slate-600 border-slate-200";
    return "bg-amber-50 text-amber-800 border-amber-200";
  };

  return (
    <div className="space-y-3 pb-8">
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0B1E36] text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#16314F] text-white flex items-center justify-center shadow-xs shrink-0">
            <Icon name="receipt" className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[20px] sm:text-[22px] font-extrabold text-[#0B1E36] tracking-tight leading-tight">
              Bill / Order
            </h1>
            <p className="text-xs text-slate-500 font-medium truncate">
              Manage your bills, orders and payment status directly from each row
            </p>
          </div>
        </div>

        <div className="relative flex items-center gap-2 shrink-0">
          <Link to="/app/billing" className="btn-secondary btn-sm hidden sm:inline-flex">
            <Icon name="terminal" className="w-3.5 h-3.5 text-slate-500" /> POS Billing
          </Link>
          <button
            type="button"
            onClick={() => setCreateMenuOpen((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-[#0D8A58] hover:bg-[#0A7047] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition cursor-pointer"
          >
            <Icon name="plus" className="w-3.5 h-3.5" />
            <span>New Bill / Order</span>
          </button>
          {createMenuOpen && (
            <div className="absolute right-0 top-11 z-40 w-44 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-0.5">
              {can("sales", "create") && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    setSubWorkflow({ kind: "new_bill" });
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-slate-800 hover:bg-emerald-50 hover:text-emerald-800 flex items-center gap-2 cursor-pointer"
                >
                  <Icon name="receipt" className="w-3.5 h-3.5 text-emerald-700" /> + New Bill
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  setSubWorkflow({ kind: "order_flow", step: "create" });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-slate-800 hover:bg-sky-50 hover:text-sky-800 flex items-center gap-2 cursor-pointer"
              >
                <Icon name="cart" className="w-3.5 h-3.5 text-sky-700" /> + New Order
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 4 Executive Pastel KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <SuiteKpiCard
          tone="blue"
          icon="receipt"
          label="Total Bills"
          value={loading ? "—" : liveSales.length.toLocaleString("en-IN")}
          hint={<span className="text-emerald-700">{liveSales.filter((s) => s.status === "paid").length} paid</span>}
          loading={loading}
          onClick={() => setMode(mode === "bills" ? "all" : "bills")}
          active={mode === "bills"}
        />
        <SuiteKpiCard
          tone="emerald"
          icon="cart"
          label="Total Orders"
          value={loading ? "—" : orders.length.toLocaleString("en-IN")}
          hint={
            <span className="text-emerald-700">
              {orders.filter((o) => !isBilledOrder(o) && o.status !== "cancelled").length} open ·{" "}
              {orders.filter(isBilledOrder).length} billed
            </span>
          }
          loading={loading}
          onClick={() => setMode(mode === "orders" ? "all" : "orders")}
          active={mode === "orders"}
        />
        <SuiteKpiCard
          tone="violet"
          icon="rupee"
          label="Total Billed Amount"
          value={loading ? "—" : inr0(totalBilled)}
          hint={<span className="text-emerald-700">{collectedPct}% collected</span>}
          loading={loading}
        />
        <SuiteKpiCard
          tone="amber"
          icon="clock"
          label="Total Due Amount"
          value={loading ? "—" : inr0(totalDue)}
          hint={<span className="text-rose-600">{counts.unpaid} unpaid / pending</span>}
          loading={loading}
          onClick={() => setPillFilter(pillFilter === "unpaid" ? "all" : "unpaid")}
          active={pillFilter === "unpaid"}
        />
      </div>

      {/* Pill Filter Row */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ["all", `All (${modeScopedRows.length})`],
            ["paid", `Paid (${counts.paid})`],
            ["partially_paid", `Partially Paid (${counts.partial})`],
            ["unpaid", `Unpaid (${counts.unpaid})`],
            ...(counts.overpaid > 0 ? ([["overpaid", `Overpaid (${counts.overpaid})`]] as Array<[PillFilter, string]>) : []),
            ...(counts.refundPending > 0 ? ([["refund_pending", `Refund Pending (${counts.refundPending})`]] as Array<[PillFilter, string]>) : []),
            ...(counts.refunded > 0 ? ([["refunded", `Refunded (${counts.refunded})`]] as Array<[PillFilter, string]>) : []),
            ["pending", `In Progress (${counts.pending})`],
            ["billed", `Billed (${counts.billed})`],
            ["cancelled", `Cancelled (${counts.cancelled})`],
          ] as Array<[PillFilter, string]>
        ).map(([k, lbl]) => {
          const on = pillFilter === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setPillFilter(k)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                on
                  ? "bg-[#0D7A50] text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {lbl}
            </button>
          );
        })}
      </div>

      {/* Main Card: Multi-Filter Bar + Table */}
      <section className="card overflow-hidden border border-slate-200/90 shadow-2xs">
        <div className="p-3 border-b border-slate-100 bg-white flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-[10.5px] font-bold text-slate-400">Type</span>
            {typeFilterDropdown}
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-[10.5px] font-bold text-slate-400">Date Range</span>
            <select
              value={dateWindow}
              onChange={(e) => setDateWindow(e.target.value as DateWindow)}
              className="input h-8 w-auto py-1 pr-7 text-xs font-semibold text-slate-700"
              aria-label="Date Range"
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-[10.5px] font-bold text-slate-400">Customer</span>
            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              className="input h-8 w-auto max-w-[165px] py-1 pr-7 text-xs font-semibold text-slate-700"
              aria-label="Customer"
            >
              <option value="all">All Customers</option>
              {customerOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-[10.5px] font-bold text-slate-400">Payment Method</span>
            <select
              value={paymentMethodFilter}
              onChange={(e) => setPaymentMethodFilter(e.target.value)}
              className="input h-8 w-auto py-1 pr-7 text-xs font-semibold text-slate-700"
              aria-label="Payment Method"
            >
              <option value="all">All Methods</option>
              {PAYMENT_METHODS_MASTER.map((m) => (
                <option key={m.code} value={m.code}>{m.label}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-[10.5px] font-bold text-slate-400">Status</span>
            <select
              value={statusSelectFilter}
              onChange={(e) => setStatusSelectFilter(e.target.value)}
              className="input h-8 w-auto py-1 pr-7 text-xs font-semibold text-slate-700"
              aria-label="Status"
            >
              <option value="all">All Status</option>
              <optgroup label="Order Status">
                {ORDER_STATUS_DEFINITIONS.map((st) => (
                  <option key={st.key} value={st.key}>{st.label}</option>
                ))}
                <option value="billed">Billed</option>
              </optgroup>
              <optgroup label="Payment Status">
                {PAYMENT_STATUS_DEFINITIONS.map((ps) => (
                  <option key={ps.key} value={`pay:${ps.key}`}>{ps.label}</option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="flex-1 min-w-[200px]">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search by Bill/Order #, Customer…"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={resetFilters}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-600 flex items-center gap-1 cursor-pointer"
            >
              <Icon name="refresh" className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={loadAll}
              className="h-8 px-3 rounded-lg bg-[#0D6E48] hover:bg-[#09593A] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Icon name="filter" className="w-3.5 h-3.5" /> Apply
            </button>
          </div>
        </div>

        {error && (
          <div className="m-3 flex items-center gap-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
            <Icon name="alert" className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        <div className="hidden md:block overflow-x-auto">
          <table className="[&_th]:!px-2.5 [&_td]:!px-2.5">
            <thead>
              <tr className="bg-slate-50/90">
                <th className="w-8 !pr-1">
                  <input
                    type="checkbox"
                    checked={allVisibleChecked}
                    onChange={toggleSelectAll}
                    aria-label="Select all rows"
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                </th>
                <th>Bill / Order #</th>
                <th>Date &amp; Time</th>
                <th>Customer</th>
                <th>Items</th>
                <th className="!text-right">Amount</th>
                <th>Payment</th>
                <th className="w-1 whitespace-nowrap">Payment Status</th>
                <th className="w-1 whitespace-nowrap">{mode === "bills" ? "Bill Status" : "Order Status"}</th>
                <th className="!text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }, (_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={10}>
                      <div className="flex items-center gap-3 py-1">
                        <div className="w-24 h-3 rounded bg-slate-100" />
                        <div className="w-28 h-3 rounded bg-slate-100" />
                        <div className="flex-1 h-3 rounded bg-slate-100" />
                      </div>
                    </td>
                  </tr>
                ))
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="!p-0">
                    <EmptyState
                      icon="receipt"
                      tone="brand"
                      title="No bills or orders match"
                      text="Adjust filters or create a new Bill or Order."
                    />
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => {
                  const datePart = row.dateStr
                    ? new Date(row.dateStr).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
                    : "—";
                  const timePart = row.dateStr
                    ? new Date(row.dateStr).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
                    : "";
                  const isChecked = selectedKeys.includes(row.key);
                  const menuOpen = openActionRowKey === row.key;
                  const rowBusy = savingKey === row.key;

                  if (row.kind === "bill") {
                    const s = row.sale;
                    const billStatVal =
                      s.status === "paid" || s.status === "partially_paid" || s.status === "unpaid" || s.status === "cancelled"
                        ? s.status
                        : "paid";
                    return (
                      <tr key={row.key} className={s.status === "cancelled" ? "opacity-60" : "hover:bg-slate-50/70"}>
                        <td className="w-9 !pr-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectRow(row.key)}
                            aria-label={`Select ${row.refNumber}`}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                        </td>
                        <td className="whitespace-nowrap">
                          <div className="font-mono text-[12.5px] font-bold text-[#0B1E36]">
                            <ReferenceLink type="sale" id={s.id} refNumber={s.invoice_number} />
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Bill{s.order_id ? ` · Order #${s.order_id}` : ` · #${s.id}`}
                          </div>
                        </td>
                        <td className="whitespace-nowrap tabular">
                          <div className="text-xs font-medium text-slate-700">{datePart}</div>
                          {timePart && <div className="text-[11px] text-slate-400">{timePart}</div>}
                        </td>
                        <td>
                          <div className="font-semibold text-[#0B1E36] text-[12.5px] truncate max-w-[170px]">
                            {row.customerName}
                          </div>
                          {row.customerPhone && (
                            <div className="text-[11px] text-slate-400 tabular">{row.customerPhone}</div>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-xs font-semibold text-slate-700 tabular">
                          {row.unitsText}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="font-extrabold text-[#0D7A50] tabular">{inr2(row.totalAmount)}</div>
                          <div className="text-[10.5px] font-semibold tabular space-x-1.5">
                            <span className="text-slate-500">Paid {inr0(row.paidAmount)}</span>
                            {row.dueAmount > 0 && <span className="text-rose-600 font-bold">· Due {inr0(row.dueAmount)}</span>}
                            {row.overpaidAmount > 0 && <span className="text-teal-700 font-bold">· +{inr0(row.overpaidAmount)}</span>}
                            {row.refundedAmount > 0 && <span className="text-purple-700 font-bold">· Ref {inr0(row.refundedAmount)}</span>}
                          </div>
                        </td>
                        <td className="whitespace-nowrap text-xs font-medium text-slate-700">
                          {row.paymentMethod}
                        </td>
                        <td className="whitespace-nowrap">
                          <CompactStatusSelect
                            value={row.paymentStatus}
                            displayLabel={row.paymentStatus}
                            toneClass={billPayTone(row.paymentStatus)}
                            disabled={rowBusy || !canRecordPayment}
                            ariaLabel={`Payment status for ${s.invoice_number}`}
                            onChange={(val) => handleRowPaymentDropdown(row, val as CanonicalPaymentStatus)}
                            options={PAYMENT_STATUS_DEFINITIONS.map((ps) => ({ value: ps.key, label: ps.label }))}
                          />
                        </td>
                        <td className="whitespace-nowrap">
                          <CompactStatusSelect
                            value={billStatVal}
                            displayLabel={
                              billStatVal === "paid"
                                ? "Completed"
                                : billStatVal === "partially_paid"
                                ? "Processing"
                                : billStatVal === "unpaid"
                                ? "Confirmed"
                                : "Cancelled"
                            }
                            prefixSymbol={billStatVal === "paid" ? "✓" : undefined}
                            toneClass={billStatusTone(s.status)}
                            disabled={rowBusy || !canEditOrderStatus}
                            ariaLabel={`Status for ${s.invoice_number}`}
                            onChange={(val) => handleQuickBillUpdate(s, val)}
                            options={[
                              { value: "paid", label: "Completed" },
                              { value: "partially_paid", label: "Processing" },
                              { value: "unpaid", label: "Confirmed" },
                              { value: "cancelled", label: "Cancelled" },
                            ]}
                          />
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="relative inline-flex items-center gap-1">
                            <Link
                              to={`/app/sales/${s.id}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#16314F] hover:bg-[#0D2138] text-white text-[11px] font-bold transition shadow-2xs"
                            >
                              <Icon name="eye" className="w-3.5 h-3.5" /> View
                            </Link>
                            <button
                              type="button"
                              onClick={() => setOpenActionRowKey(menuOpen ? null : row.key)}
                              aria-label="More actions"
                              className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 flex items-center justify-center font-bold text-xs cursor-pointer"
                            >
                              •••
                            </button>
                            {menuOpen && (
                              <div className="absolute right-0 top-8 z-30 w-44 bg-white border border-slate-200 rounded-xl shadow-lg p-1 text-left">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionRowKey(null);
                                    handleDownloadPdf(s.id, s.invoice_number);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  Download PDF
                                </button>
                                {s.status !== "cancelled" && canRecordPayment && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionRowKey(null);
                                      openTransactionModal({
                                        kind: "bill",
                                        id: s.id,
                                        refNumber: s.invoice_number,
                                        txType: "payment",
                                        intendedStatus: row.dueAmount > 0 ? "Paid" : "Overpaid",
                                        totalAmount: row.totalAmount,
                                        paidAmount: row.paidAmount,
                                        dueAmount: row.dueAmount,
                                        refundedAmount: row.refundedAmount,
                                        defaultMethod: row.paymentMethod,
                                      });
                                    }}
                                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                  >
                                    + Record Payment
                                  </button>
                                )}
                                {row.paidAmount - row.refundedAmount > 0.01 && canRecordPayment && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionRowKey(null);
                                      openTransactionModal({
                                        kind: "bill",
                                        id: s.id,
                                        refNumber: s.invoice_number,
                                        txType: "refund",
                                        intendedStatus: "Refunded",
                                        totalAmount: row.totalAmount,
                                        paidAmount: row.paidAmount,
                                        dueAmount: row.dueAmount,
                                        refundedAmount: row.refundedAmount,
                                        defaultMethod: row.paymentMethod,
                                      });
                                    }}
                                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-purple-700 hover:bg-purple-50 cursor-pointer"
                                  >
                                    ↩ Record Refund
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionRowKey(null);
                                    navigate(`/app/sales/${s.id}`);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  Open Full Bill
                                </button>
                                {s.status !== "cancelled" && can("sales", "delete") && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionRowKey(null);
                                      handleCancelBill(s);
                                    }}
                                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  >
                                    Cancel Bill
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  const ord = row.order;
                  const billed = isBilledOrder(ord);
                  const curStatus = billed ? "billed" : normalizeOrderStatusKey(ord.status);
                  const isCancelled = curStatus === "cancelled";
                  const ch = getOrderChannel(ord);

                  return (
                    <tr key={row.key} className={isCancelled ? "opacity-75" : "hover:bg-slate-50/70"}>
                      <td className="w-9 !pr-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectRow(row.key)}
                          aria-label={`Select ${row.refNumber}`}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                        />
                      </td>
                      <td className="whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSubWorkflow({ kind: "order_flow", step: "view", orderId: ord.id })}
                          className="font-mono text-[12.5px] font-bold text-[#0B1E36] hover:text-emerald-700 hover:underline cursor-pointer"
                        >
                          {ord.order_number}
                        </button>
                        <div className="text-[11px] text-slate-400">
                          Order · {ch === "online" ? "Online" : "Counter"}
                          {ord.convertedSale?.invoice_number ? ` · Bill #${ord.convertedSale.invoice_number}` : ""}
                        </div>
                      </td>
                      <td className="whitespace-nowrap tabular">
                        <div className="text-xs font-medium text-slate-700">{datePart}</div>
                        {timePart && <div className="text-[11px] text-slate-400">{timePart}</div>}
                      </td>
                      <td>
                        <div className="font-semibold text-[#0B1E36] text-[12.5px] truncate max-w-[170px]">
                          {row.customerName}
                        </div>
                        {row.customerPhone && (
                          <div className="text-[11px] text-slate-400 tabular">{row.customerPhone}</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs font-semibold text-slate-700 tabular">
                        {row.unitsText}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="font-extrabold text-[#0D7A50] tabular">{inr2(row.totalAmount)}</div>
                        <div className="text-[10.5px] font-semibold tabular space-x-1.5">
                          <span className="text-slate-500">Paid {inr0(row.paidAmount)}</span>
                          {row.dueAmount > 0 && <span className="text-rose-600 font-bold">· Due {inr0(row.dueAmount)}</span>}
                          {row.overpaidAmount > 0 && <span className="text-teal-700 font-bold">· +{inr0(row.overpaidAmount)}</span>}
                          {row.refundedAmount > 0 && <span className="text-purple-700 font-bold">· Ref {inr0(row.refundedAmount)}</span>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-xs font-medium text-slate-700">
                        {row.paymentMethod}
                      </td>
                      <td className="whitespace-nowrap">
                        <CompactStatusSelect
                          value={row.paymentStatus}
                          displayLabel={row.paymentStatus}
                          toneClass={orderPayTone(row.paymentStatus)}
                          disabled={rowBusy || !canRecordPayment}
                          ariaLabel={`Payment status for ${ord.order_number}`}
                          onChange={(val) => handleRowPaymentDropdown(row, val as CanonicalPaymentStatus)}
                          options={PAYMENT_STATUS_DEFINITIONS.map((ps) => ({ value: ps.key, label: ps.label }))}
                        />
                      </td>
                      <td className="whitespace-nowrap">
                        <CompactStatusSelect
                          value={curStatus}
                          displayLabel={formatOrderStatusLabel(curStatus)}
                          toneClass={orderStatusTone(ord)}
                          disabled={rowBusy || !canEditOrderStatus}
                          ariaLabel={`Order status for ${ord.order_number}`}
                          onChange={(val) => handleOrderStatusDropdown(ord, val)}
                          options={[
                            ...(billed ? [{ value: "billed", label: "Billed" }] : []),
                            ...ORDER_STATUS_DEFINITIONS.map((stDef) => ({
                              value: stDef.key,
                              label: stDef.label,
                              disabled: !isOrderTransitionAllowed(curStatus, stDef.key) && stDef.key !== curStatus,
                            })),
                          ]}
                        />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="relative inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSubWorkflow({ kind: "order_flow", step: "view", orderId: ord.id })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#16314F] hover:bg-[#0D2138] text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"
                          >
                            <Icon name="eye" className="w-3.5 h-3.5" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => setOpenActionRowKey(menuOpen ? null : row.key)}
                            aria-label="More actions"
                            className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 flex items-center justify-center font-bold text-xs cursor-pointer"
                          >
                            •••
                          </button>
                          {menuOpen && (
                            <div className="absolute right-0 top-8 z-30 w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-1 text-left">
                              {canRecordPayment && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionRowKey(null);
                                    openTransactionModal({
                                      kind: "order",
                                      id: ord.id,
                                      refNumber: ord.order_number,
                                      txType: "payment",
                                      intendedStatus: row.dueAmount > 0 ? "Paid" : "Overpaid",
                                      totalAmount: row.totalAmount,
                                      paidAmount: row.paidAmount,
                                      dueAmount: row.dueAmount,
                                      refundedAmount: row.refundedAmount,
                                      defaultMethod: row.paymentMethod,
                                    });
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                >
                                  + Record Payment
                                </button>
                              )}
                              {row.paidAmount - row.refundedAmount > 0.01 && canRecordPayment && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionRowKey(null);
                                    openTransactionModal({
                                      kind: "order",
                                      id: ord.id,
                                      refNumber: ord.order_number,
                                      txType: "refund",
                                      intendedStatus: "Refunded",
                                      totalAmount: row.totalAmount,
                                      paidAmount: row.paidAmount,
                                      dueAmount: row.dueAmount,
                                      refundedAmount: row.refundedAmount,
                                      defaultMethod: row.paymentMethod,
                                    });
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-purple-700 hover:bg-purple-50 cursor-pointer"
                                >
                                  ↩ Record Refund
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenActionRowKey(null);
                                  setLabelOrderId(ord.id);
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                🏷️ Shipping Label
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenActionRowKey(null);
                                  setSubWorkflow({ kind: "order_flow", step: "invoice", orderId: ord.id });
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Invoice / Print
                              </button>
                              {ord.converted_sale_id && (
                                <Link
                                  to={`/app/sales/${ord.converted_sale_id}`}
                                  onClick={() => setOpenActionRowKey(null)}
                                  className="block px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                                >
                                  Open Linked Bill
                                </Link>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile list */}
        <ul className="md:hidden divide-y divide-slate-100">
          {pageRows.map((row) => (
            <li key={row.key} className="p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${row.kind === "bill" ? "bg-emerald-50 text-emerald-800" : "bg-sky-50 text-sky-800"}`}>
                      {row.kind === "bill" ? "Bill" : "Order"}
                    </span>
                    <span className="font-mono text-xs font-bold text-navy-900">{row.refNumber}</span>
                    {row.unitsText !== "—" && (
                      <span className="text-[11px] font-semibold text-slate-500">· {row.unitsText}</span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-slate-700 mt-0.5">{row.customerName}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-extrabold text-[#0D7A50] tabular">{inr2(row.totalAmount)}</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={row.paymentStatus}
                  disabled={!canRecordPayment}
                  onChange={(e) => handleRowPaymentDropdown(row, e.target.value as CanonicalPaymentStatus)}
                  className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${paymentStatusToneClass(row.paymentStatus)}`}
                >
                  {PAYMENT_STATUS_DEFINITIONS.map((ps) => (
                    <option key={ps.key} value={ps.key}>{ps.label}</option>
                  ))}
                </select>
                {row.kind === "order" && (
                  <select
                    value={row.statusKey}
                    disabled={!canEditOrderStatus}
                    onChange={(e) => handleOrderStatusDropdown(row.order, e.target.value)}
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${orderStatusTone(row.order)}`}
                  >
                    {isBilledOrder(row.order) && <option value="billed">Billed</option>}
                    {ORDER_STATUS_DEFINITIONS.map((stDef) => (
                      <option
                        key={stDef.key}
                        value={stDef.key}
                        disabled={!isOrderTransitionAllowed(row.statusKey, stDef.key) && stDef.key !== row.statusKey}
                      >
                        {stDef.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </li>
          ))}
        </ul>

        {filteredRows.length > 0 && (
          <Pagination
            page={curPage}
            pages={totalPages}
            total={filteredRows.length}
            pageSize={pageSize}
            onPage={(p) => setPage(Math.min(totalPages, Math.max(1, p)))}
            noun="entries"
            left={
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="input w-auto py-1 pr-7 text-[12px]"
                aria-label="Rows per page"
              >
                <option value={10}>10 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
            }
          />
        )}
      </section>

      {/* Unified Payment / Refund Transaction Modal (orders & bills) */}
      {txTarget && (() => {
        const entered = Number(txAmount || 0);
        const projectedPaid =
          txTarget.txType === "payment"
            ? txTarget.paidAmount + Math.max(0, entered)
            : txTarget.paidAmount;
        const projectedRefunded =
          txTarget.txType === "refund"
            ? txTarget.refundedAmount + Math.max(0, entered)
            : txTarget.refundedAmount;
        const projectedDue = Math.max(0, txTarget.totalAmount - projectedPaid);
        return (
          <Modal
            size="sm"
            icon="wallet"
            title={txTarget.txType === "refund" ? "Record Separate Refund Transaction" : "Record Payment Transaction"}
            subtitle={`${txTarget.refNumber} · Total ${inr2(txTarget.totalAmount)} · Paid ${inr2(txTarget.paidAmount)}`}
            onClose={() => setTxTarget(null)}
            footer={
              <>
                <button type="button" className="btn-secondary" onClick={() => setTxTarget(null)}>Cancel</button>
                <button type="submit" form="hub-tx-form" disabled={txSaving} className="btn-primary">
                  {txSaving ? "Recording…" : txTarget.txType === "refund" ? "Confirm Refund" : "Record Payment"}
                </button>
              </>
            }
          >
            <form id="hub-tx-form" onSubmit={handleTransactionSubmit} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-center text-xs">
                <div>
                  <div className="text-[10px] font-bold text-slate-400">PAYABLE</div>
                  <div className="font-extrabold text-[#0B1E36] tabular">{inr2(txTarget.totalAmount)}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400">
                    {txTarget.txType === "refund" ? "NEW REFUNDED" : "NEW PAID"}
                  </div>
                  <div className="font-extrabold text-emerald-700 tabular">
                    {inr2(txTarget.txType === "refund" ? projectedRefunded : projectedPaid)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400">NEW DUE</div>
                  <div className={`font-extrabold tabular ${projectedDue > 0 ? "text-rose-600" : "text-slate-600"}`}>
                    {inr2(projectedDue)}
                  </div>
                </div>
              </div>

              <div>
                <label className="label">
                  {txTarget.txType === "refund"
                    ? `Refund Amount (₹) · Max ${inr2(Math.max(0, txTarget.paidAmount - txTarget.refundedAmount))}`
                    : `Amount Received (₹) · Remaining Due ${inr2(txTarget.dueAmount)}`}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  max={txTarget.txType === "refund" ? Math.max(0.01, txTarget.paidAmount - txTarget.refundedAmount) : undefined}
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="input text-[15px] font-bold tabular"
                  required
                  autoFocus
                />
              </div>

              <div>
                <label className="label">Payment Method (Master)</label>
                <select
                  value={txMethod}
                  onChange={(e) => setTxMethod(e.target.value)}
                  className="input text-xs font-semibold"
                >
                  {PAYMENT_METHODS_MASTER.map((m) => (
                    <option key={m.code} value={m.code}>{m.label}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="label">Reference / UTR #</label>
                  <input
                    type="text"
                    value={txReference}
                    onChange={(e) => setTxReference(e.target.value)}
                    placeholder="Optional UTR / Ref"
                    className="input text-xs"
                  />
                </div>
                <div>
                  <label className="label">Audit Note</label>
                  <input
                    type="text"
                    value={txNotes}
                    onChange={(e) => setTxNotes(e.target.value)}
                    placeholder="Reason / remark"
                    className="input text-xs"
                  />
                </div>
              </div>
            </form>
          </Modal>
        );
      })()}

      <ShippingLabelModal
        orderId={labelOrderId}
        isOpen={Boolean(labelOrderId)}
        onClose={() => setLabelOrderId(null)}
      />
    </div>
  );
}

export default function BillsOrdersHub({ defaultMode = "all" }: { defaultMode?: BillOrderMode }) {
  return (
    <RequireModule module="sales">
      <BillsOrdersInner defaultMode={defaultMode} />
    </RequireModule>
  );
}
