import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { getSale, downloadInvoicePdf, sendSaleEmail, updateSale, recordSalePayment, returnSale } from "../../api/sales";
import { apiErrorMessage } from "../../api/client";
import ReferenceLink from "../../components/ReferenceLink";
import type { Sale } from "../../types";

export default function SaleDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [sale, setSale] = useState<Sale | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payNotes, setPayNotes] = useState("");
  const [paySaving, setPaySaving] = useState(false);

  // Return Modal State
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnItems, setReturnItems] = useState<{ [saleItemId: number]: number }>({});
  const [returnReason, setReturnReason] = useState("");
  const [returnSubmitting, setReturnSubmitting] = useState(false);

  async function handleRecordReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!sale) return;
    const itemsToReturn = Object.entries(returnItems)
      .filter(([_, qty]) => Number(qty) > 0)
      .map(([saleItemId, quantity]) => ({
        saleItemId: Number(saleItemId),
        quantity: Number(quantity),
      }));

    if (itemsToReturn.length === 0) {
      alert("Please enter a return quantity greater than 0 for at least one item.");
      return;
    }

    setReturnSubmitting(true);
    try {
      await returnSale(sale.id, itemsToReturn, returnReason.trim() || undefined);
      const refreshed = await getSale(sale.id);
      if (refreshed.data.success && refreshed.data.data) {
        setSale(refreshed.data.data);
      }
      setShowReturnModal(false);
      setStatusMsg("Return processed successfully. Stock restored and customer ledger credited.");
    } catch (err) {
      alert(apiErrorMessage(err, "Failed to process sale return"));
    } finally {
      setReturnSubmitting(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!sale) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) {
      alert("Please enter a valid positive payment amount.");
      return;
    }
    if (amt > Number(sale.due_amount) + 0.01) {
      alert(`Payment amount ₹${amt} exceeds remaining due ₹${sale.due_amount}`);
      return;
    }
    setPaySaving(true);
    const idempotencyKey = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `saledet-${sale.id}-${Date.now()}`;
    try {
      await recordSalePayment(sale.id, {
        amount: amt,
        method: payMethod,
        notes: payNotes.trim() || undefined,
        idempotencyKey,
      });
      const refreshed = await getSale(sale.id);
      if (refreshed.data.success && refreshed.data.data) {
        setSale(refreshed.data.data);
      }
      setShowPayModal(false);
      setPayAmount("");
      setPayNotes("");
      setStatusMsg(`Payment of ₹${amt.toLocaleString("en-IN")} recorded successfully.`);
    } catch (err) {
      alert(apiErrorMessage(err, "Failed to record payment"));
    } finally {
      setPaySaving(false);
    }
  }

  async function handleUpdateStatus(newStatus: string) {
    if (!sale) return;
    setStatusUpdating(true);
    setStatusMsg(null);
    try {
      const res = await updateSale(sale.id, { status: newStatus });
      if (res.data.success && res.data.data) {
        setSale(res.data.data);
        setStatusMsg(`Bill status updated to ${newStatus.replace("_", " ")}`);
        setShowStatusModal(false);
      }
    } catch (err: any) {
      alert(err.response?.data?.message || "Failed to update bill status");
    } finally {
      setStatusUpdating(false);
    }
  }

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    getSale(id)
      .then((res) => {
        if (res.data.success && res.data.data) {
          setSale(res.data.data);
        } else {
          setError("Invoice not found");
        }
      })
      .catch((err) => {
        setError(err.response?.data?.message || "Failed to load invoice details");
      })
      .finally(() => setLoading(false));
  }, [id]);

  async function handleDownloadPdf() {
    if (!sale) return;
    setDownloading(true);
    try {
      const res = await downloadInvoicePdf(sale.id);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `Invoice-${sale.invoice_number || sale.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      window.print();
    } finally {
      setDownloading(false);
    }
  }

  async function handleSendEmail() {
    if (!sale) return;
    const currentEmail = sale.customer?.email || "";
    let emailToSend = currentEmail;
    if (!emailToSend) {
      const prompted = window.prompt("Enter customer email address:", "");
      if (!prompted) return;
      emailToSend = prompted.trim();
    }
    setSendingEmail(true);
    try {
      const res = await sendSaleEmail(sale.id, emailToSend);
      setStatusMsg(res.data.message || `Invoice sent to ${emailToSend}`);
    } catch (err: any) {
      alert(err.response?.data?.message || "Failed to send email");
    } finally {
      setSendingEmail(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="w-10 h-10 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-sm font-medium text-slate-500">Loading invoice details...</p>
      </div>
    );
  }

  if (error || !sale) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-lg mx-auto mt-8 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 mx-auto flex items-center justify-center mb-3">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        </div>
        <h3 className="text-lg font-bold text-slate-800 mb-1">Invoice Not Found</h3>
        <p className="text-sm text-slate-500 mb-6">{error || `No invoice matching ID "${id}" was found.`}</p>
        <button
          onClick={() => navigate("/app/sales")}
          className="px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium hover:bg-slate-800 transition-colors"
        >
          Back to Sales
        </button>
      </div>
    );
  }

  const statusColors: Record<string, string> = {
    paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
    partially_paid: "bg-amber-50 text-amber-700 border-amber-200",
    unpaid: "bg-rose-50 text-rose-700 border-rose-200",
    cancelled: "bg-slate-100 text-slate-600 border-slate-200",
  };

  const statusBadge = statusColors[sale.status] || "bg-slate-50 text-slate-700 border-slate-200";

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl flex items-center justify-between">
          <span>{statusMsg}</span>
          <button onClick={() => setStatusMsg(null)} className="text-emerald-600 hover:text-emerald-900 font-bold ml-2">✕</button>
        </div>
      )}

      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0 max-w-full">
          <button
            onClick={() => window.history.back()}
            className="shrink-0 p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
            title="Go Back"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="text-xl font-bold font-mono text-slate-900">{sale.invoice_number}</h1>
              <button
                type="button"
                onClick={() => setShowStatusModal(true)}
                title="Click to change bill status"
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider border hover:opacity-80 transition-opacity flex items-center gap-1 cursor-pointer ${statusBadge}`}
              >
                <span>{sale.payment_status || (sale.status === "partially_paid" ? "PARTIAL" : sale.status.toUpperCase())}</span>
                <svg className="w-3 h-3 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {sale.is_emi && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-sky-50 text-sky-700 border border-sky-200">
                  EMI Financed
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Issued on {new Date(sale.invoice_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {Number(sale.due_amount) > 0 && sale.status !== "cancelled" && !sale.is_emi && (
            <button
              onClick={() => {
                setPayAmount(String(Number(sale.due_amount).toFixed(2)));
                setShowPayModal(true);
              }}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span>₹</span>
              <span>Receive Payment</span>
            </button>
          )}
          {sale.status !== "cancelled" && sale.status !== "returned" && (
            <button
              onClick={() => {
                const initial: Record<number, number> = {};
                (sale.items || []).forEach((it) => {
                  initial[it.id] = 0;
                });
                setReturnItems(initial);
                setReturnReason("");
                setShowReturnModal(true);
              }}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <svg className="w-4 h-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="1 4 1 10 7 10" />
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
              </svg>
              <span>Process Return</span>
            </button>
          )}
          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-2xs transition-colors flex items-center gap-1.5"
          >
            <svg className="w-4 h-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            Print
          </button>
          <button
            onClick={handleSendEmail}
            disabled={sendingEmail}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-2xs transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            title="Send invoice to customer email"
          >
            <svg className="w-4 h-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
              <polyline points="22,6 12,13 2,6" />
            </svg>
            {sendingEmail ? "Sending..." : "Email Bill"}
          </button>
          <button
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 shadow-2xs transition-colors flex items-center gap-1.5 disabled:opacity-50"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            {downloading ? "Downloading..." : "Download PDF"}
          </button>
        </div>
      </div>

      {/* Information Cards: Customer & Shop */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Customer Card */}
        <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Customer Details</span>
            {sale.customer && (
              <ReferenceLink type="customer" id={sale.customer.id} className="text-xs font-medium">
                View Profile →
              </ReferenceLink>
            )}
          </div>
          {sale.customer ? (
            <div className="space-y-1">
              {sale.customer.shop_name && (
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 [overflow-wrap:anywhere]">{sale.customer.shop_name}</p>
              )}
              <p className="font-semibold text-slate-800 text-sm">
                <ReferenceLink type="customer" id={sale.customer.id}>
                  {sale.customer.name}
                </ReferenceLink>
              </p>
              {sale.customer.phone && (
                <p className="text-xs text-slate-600 flex items-start gap-1.5">
                  <span className="text-slate-400 shrink-0">Phone:</span> <span className="min-w-0 [overflow-wrap:anywhere]">{sale.customer.phone}</span>
                </p>
              )}
              {sale.customer.email && (
                <p className="text-xs text-slate-600 flex items-start gap-1.5">
                  <span className="text-slate-400 shrink-0">Email:</span> <span className="min-w-0 [overflow-wrap:anywhere]">{sale.customer.email}</span>
                </p>
              )}
              {sale.customer.address && (
                <p className="text-xs text-slate-600 flex items-start gap-1.5">
                  <span className="text-slate-400 shrink-0">Address:</span> <span className="min-w-0 [overflow-wrap:anywhere]">{sale.customer.address}</span>
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">Walk-in Customer</p>
          )}
        </div>

        {/* Shop Card */}
        <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Shop / Branch</span>
            <span className="text-xs font-mono font-medium text-slate-500">{sale.shop?.code}</span>
          </div>
          {sale.shop ? (
            <div className="space-y-1">
              <p className="font-semibold text-slate-800 text-sm">{sale.shop.name}</p>
              {sale.shop.phone && (
                <p className="text-xs text-slate-600 flex items-center gap-1.5">
                  <span className="text-slate-400">Phone:</span> {sale.shop.phone}
                </p>
              )}
              {sale.shop.address && (
                <p className="text-xs text-slate-600 flex items-center gap-1.5">
                  <span className="text-slate-400">Address:</span> {sale.shop.address}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">Default Store</p>
          )}
        </div>
      </div>

      {/* EMI Plan Alert if applicable */}
      {sale.is_emi && sale.emiPlan && (
        <div className="bg-sky-50/80 border border-sky-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-sky-100 text-sky-700 rounded-lg">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
            </div>
            <div>
              <h4 className="text-sm font-bold text-sky-900">EMI Financed Sale</h4>
              <p className="text-xs text-sky-700">
                Down Payment: ₹{Number(sale.emiPlan.down_payment || 0).toLocaleString("en-IN")} • Financed: ₹{Number(sale.emiPlan.financed_amount || 0).toLocaleString("en-IN")} over {sale.emiPlan.tenure_months} months
              </p>
            </div>
          </div>
          <Link
            to={`/app/emi/${sale.emiPlan.id}`}
            className="px-3 py-1.5 bg-sky-600 text-white rounded-lg text-xs font-medium hover:bg-sky-700 transition-colors shadow-2xs"
          >
            View EMI Schedule →
          </Link>
        </div>
      )}

      {/* Invoice Line Items Table */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Billed Items</span>
          <span className="text-xs text-slate-500">{sale.items?.length || 0} product(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">#</th>
                <th className="py-2.5 px-4">Product Name</th>
                <th className="py-2.5 px-4">SKU</th>
                <th className="py-2.5 px-4 text-right">Qty</th>
                <th className="py-2.5 px-4 text-right">Returned</th>
                <th className="py-2.5 px-4 text-right">Rate</th>
                <th className="py-2.5 px-4 text-right">Discount</th>
                <th className="py-2.5 px-4 text-right">Tax</th>
                <th className="py-2.5 px-4 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {sale.items && sale.items.length > 0 ? (
                sale.items.map((item, idx) => (
                  <tr key={item.id || idx} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4 text-slate-400 font-mono">{idx + 1}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {item.product_id ? (
                        <ReferenceLink type="product" id={item.product_id} className="text-slate-900 hover:text-emerald-700 font-normal">
                          {item.product_name || `Product #${item.product_id}`}
                        </ReferenceLink>
                      ) : (
                        item.product_name
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500">
                      {item.product_id ? (
                        <ReferenceLink type="product" id={item.product_id}>
                          {item.sku || "—"}
                        </ReferenceLink>
                      ) : (
                        item.sku || "—"
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-medium">{item.quantity}</td>
                    <td className="py-3 px-4 text-right">
                      {item.returned_quantity > 0 ? (
                        <span className="font-semibold text-amber-700 bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded-full text-[11px]">
                          {item.returned_quantity}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">₹{Number(item.rate).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    <td className="py-3 px-4 text-right text-slate-500">
                      {item.discount_amount > 0 ? `₹${Number(item.discount_amount).toLocaleString("en-IN")}` : "—"}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-500">
                      {item.tax_amount > 0 ? `₹${Number(item.tax_amount).toLocaleString("en-IN")} (${item.tax_percent}%)` : "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900">
                      ₹{Number(item.total_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400 italic">No line items in this invoice</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Invoice Summary Box */}
        <div className="p-5 bg-slate-50/40 border-t border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
          <div className="text-xs text-slate-500 space-y-1">
            <p><span className="font-semibold text-slate-600">Payment Method:</span> <span className="uppercase">{sale.payment_method || "Cash"}</span></p>
            {sale.notes && <p><span className="font-semibold text-slate-600">Notes:</span> {sale.notes}</p>}
          </div>

          <div className="w-full md:w-80 space-y-2 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>₹{Number(sale.subtotal || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
            </div>
            {Number(sale.discount_amount) > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Discount</span>
                <span>-₹{Number(sale.discount_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </div>
            )}
            {Number(sale.tax_amount) > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Tax</span>
                <span>+₹{Number(sale.tax_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-200 pt-2">
              <span>Grand Total</span>
              <span>₹{Number(sale.total_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-emerald-700 font-semibold pt-1">
              <span>Paid Amount</span>
              <span>₹{Number(sale.paid_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
            </div>
            {Number(sale.due_amount) > 0 && (
              <div className="flex justify-between text-rose-700 font-bold border-t border-rose-100 pt-1">
                <span>Balance Due</span>
                <span>₹{Number(sale.due_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Linked Payments Table */}
      {sale.payments && sale.payments.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Linked Payment Receipts</span>
            <span className="text-xs text-slate-500">{sale.payments.length} payment(s)</span>
          </div>
          <div className="table-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-4">Receipt #</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Method</th>
                  <th className="py-2.5 px-4">Transaction Ref</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sale.payments.map((p: any) => (
                  <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-2.5 px-4 font-mono font-medium">
                      <ReferenceLink type="payment" id={p.id} refNumber={p.reference_code || `PAY-${p.id}`} />
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {new Date(p.entry_date || p.payment_date || p.created_at).toLocaleDateString("en-IN")}
                    </td>
                    <td className="py-2.5 px-4 uppercase text-slate-700 font-medium">{(p.payment_method || p.method || "cash").replace("_", " ")}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{p.reference_code || p.transaction_id || "—"}</td>
                    <td className="py-2.5 px-4 text-right font-semibold text-emerald-700">
                      ₹{Number(p.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Returns & Refunds History Card */}
      {sale.returns && sale.returns.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 bg-amber-50/40 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Returns & Refunds Processed</span>
            </div>
            <span className="text-xs font-semibold text-slate-500">{sale.returns.length} return(s)</span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {sale.returns.map((ret: any) => (
              <div key={ret.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded text-[11px]">
                      {ret.reference_code || `RET${String(ret.id).padStart(6, "0")}`}
                    </span>
                    <span className="text-slate-500 text-[11px]">
                      {new Date(ret.return_date || ret.created_at).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {ret.reason && (
                      <span className="text-slate-700 bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded text-[11px]">
                        Reason: {ret.reason}
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-emerald-700 text-sm">
                    Refund Credited: ₹{Number(ret.refund_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </div>
                </div>

                {ret.items && ret.items.length > 0 && (
                  <div className="bg-slate-50/60 rounded-lg p-2.5 border border-slate-100 overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200/50 pb-1">
                          <th className="pb-1">Product Description</th>
                          <th className="pb-1 text-right">Return Qty</th>
                          <th className="pb-1 text-right">Rate</th>
                          <th className="pb-1 text-right">Refund Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {ret.items.map((ri: any) => {
                          const matchedLine = (sale.items || []).find((si) => si.id === ri.sale_item_id);
                          return (
                            <tr key={ri.id}>
                              <td className="py-1 font-medium text-slate-800">
                                {matchedLine?.product_name || `Product #${ri.product_id}`}
                              </td>
                              <td className="py-1 text-right font-bold text-slate-700">{ri.quantity}</td>
                              <td className="py-1 text-right text-slate-600">₹{Number(ri.rate).toFixed(2)}</td>
                              <td className="py-1 text-right font-bold text-emerald-700">₹{Number(ri.refund_amount).toFixed(2)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Update Bill Status Modal */}
      {showStatusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-pop animate-scale-in max-h-[92dvh] overflow-y-auto border border-border space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Update Bill Status</h3>
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Invoice <strong className="text-slate-800">{sale.invoice_number}</strong> — Total: ₹{Number(sale.total_amount).toLocaleString("en-IN")}
            </p>

            <div className="space-y-2">
              <button
                type="button"
                disabled={statusUpdating}
                onClick={() => handleUpdateStatus("paid")}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
                  sale.status === "paid" ? "bg-emerald-50 border-emerald-300 text-emerald-800" : "hover:bg-slate-50 border-slate-200 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <span>Paid (Full Amount Cleared)</span>
                </div>
                {sale.status === "paid" && <span className="text-emerald-600 font-bold">Current</span>}
              </button>

              <button
                type="button"
                disabled={statusUpdating}
                onClick={() => handleUpdateStatus("unpaid")}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
                  sale.status === "unpaid" ? "bg-rose-50 border-rose-300 text-rose-800" : "hover:bg-slate-50 border-slate-200 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  <span>Unpaid / Pending (Due in Ledger)</span>
                </div>
                {sale.status === "unpaid" && <span className="text-rose-600 font-bold">Current</span>}
              </button>

              <button
                type="button"
                disabled={statusUpdating}
                onClick={() => handleUpdateStatus("cancelled")}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
                  sale.status === "cancelled" ? "bg-slate-100 border-slate-300 text-slate-800" : "hover:bg-slate-50 border-slate-200 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                  <span>Cancelled</span>
                </div>
                {sale.status === "cancelled" && <span className="text-slate-600 font-bold">Current</span>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receive Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-pop animate-scale-in max-h-[92dvh] overflow-y-auto border border-border space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Record Payment — {sale.invoice_number}</h3>
              <button
                type="button"
                onClick={() => setShowPayModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Amount (Remaining Due: ₹{Number(sale.due_amount).toFixed(2)})
                </label>
                <input
                  type="number"
                  min="0.01"
                  max={Number(sale.due_amount)}
                  step="0.01"
                  required
                  className="input font-mono w-full"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                <select className="input w-full" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  className="input w-full"
                  placeholder="Reference / remarks"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowPayModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={paySaving} className="btn-primary bg-emerald-600 hover:bg-emerald-700">
                  {paySaving ? "Saving…" : "Confirm Payment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Process Return Modal */}
      {showReturnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-pop animate-scale-in max-h-[92dvh] overflow-y-auto border border-border space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Process Return — {sale.invoice_number}</h3>
              <button
                type="button"
                onClick={() => setShowReturnModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200/80 text-xs text-emerald-900 leading-relaxed">
              Returning items automatically restores stock into inventory, posts an offsetting credit entry in the customer ledger, and updates the bill status.
            </div>

            <form onSubmit={handleRecordReturn} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-2">Select Items to Return</label>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden max-h-60 overflow-y-auto">
                  {(sale.items || []).map((item) => {
                    const alreadyReturned = item.returned_quantity || 0;
                    const available = Math.max(0, item.quantity - alreadyReturned);
                    const currentQty = returnItems[item.id] || 0;
                    return (
                      <div key={item.id} className="p-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/60">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-900 truncate">{item.product_name}</p>
                          <p className="text-[11px] text-slate-500">
                            Qty: {item.quantity} • Returned: {alreadyReturned} • <span className="text-emerald-700 font-medium">Available: {available}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            max={available}
                            disabled={available <= 0}
                            value={currentQty}
                            onChange={(e) => {
                              const val = Math.min(available, Math.max(0, parseInt(e.target.value, 10) || 0));
                              setReturnItems((prev) => ({ ...prev, [item.id]: val }));
                            }}
                            className="w-16 input text-center font-mono py-1 px-1.5"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Return Reason (Optional)</label>
                <input
                  type="text"
                  className="input w-full"
                  placeholder="e.g. Defective, wrong item, customer return"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowReturnModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={returnSubmitting} className="btn-primary bg-emerald-600 hover:bg-emerald-700">
                  {returnSubmitting ? "Processing…" : "Confirm Return"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
