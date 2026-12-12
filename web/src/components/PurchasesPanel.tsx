import { useEffect, useState } from "react";
import { createPurchase, listPurchases, recordPurchasePayment } from "../api/purchases";
import { createSupplier, listSuppliers } from "../api/suppliers";
import { apiErrorMessage } from "../api/client";
import type { Product, Supplier } from "../types";

export default function PurchasesPanel({
  products,
  shopId,
  onStockChanged,
}: {
  products: Product[];
  shopId?: number;
  onStockChanged?: () => void;
}) {
  const [purchases, setPurchases] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Quick Supplier Form
  const [showNewSup, setShowNewSup] = useState(false);
  const [supName, setSupName] = useState("");
  const [supPhone, setSupPhone] = useState("");

  // Create Purchase Form
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [paidAmount, setPaidAmount] = useState("0");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<
    Array<{
      productId: string;
      quantity: string;
      rate: string;
      discountAmount: string;
      taxPercent: string;
      boxNumber: string;
      rackNumber: string;
    }>
  >([{ productId: "", quantity: "1", rate: "", discountAmount: "0", taxPercent: "0", boxNumber: "", rackNumber: "" }]);
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [pRes, sRes] = await Promise.all([listPurchases({ shopId, limit: 50 }), listSuppliers()]);
      setPurchases(pRes.data?.data || []);
      setSuppliers(sRes.data?.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load purchases"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [shopId]);

  const computedTotal = lines.reduce((sum, l) => {
    const qty = Number(l.quantity || 0);
    const rate = Number(l.rate || 0);
    const disc = Number(l.discountAmount || 0);
    const taxPct = Number(l.taxPercent || 0);
    const taxable = Math.max(0, qty * rate - disc);
    return sum + taxable + (taxable * taxPct) / 100;
  }, 0);

  async function handleAddSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!supName.trim()) return;
    try {
      const res = await createSupplier({ name: supName.trim(), phone: supPhone.trim() || undefined });
      const created = res.data?.data;
      if (created) {
        setSuppliers((prev) => [...prev, created]);
        setSupplierId(String(created.id));
      }
      setSupName("");
      setSupPhone("");
      setShowNewSup(false);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to create supplier"));
    }
  }

  async function handleCreatePurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierId) return setError("Select a supplier");
    const validLines = lines.filter((l) => l.productId && Number(l.quantity) > 0);
    if (validLines.length === 0) return setError("Add at least one valid product line");

    setSaving(true);
    setError(null);
    try {
      const res = await createPurchase({
        supplierId: Number(supplierId),
        invoiceNumber: invoiceNumber.trim() || undefined,
        purchaseDate,
        shopId,
        paymentMethod,
        initialPaid: Number(paidAmount || 0),
        notes: notes.trim() || undefined,
        clientRequestId: `pur_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        items: validLines.map((l) => ({
          productId: Number(l.productId),
          quantity: Number(l.quantity),
          rate: Number(l.rate || 0),
          discountAmount: Number(l.discountAmount || 0),
          taxPercent: Number(l.taxPercent || 0),
          boxNumber: l.boxNumber.trim() || undefined,
          rackNumber: l.rackNumber.trim() || undefined,
        })),
      });
      setToast(`Purchase ${res.data?.data?.purchase_number || ""} confirmed and stock updated!`);
      setInvoiceNumber("");
      setPaidAmount("0");
      setNotes("");
      setLines([{ productId: "", quantity: "1", rate: "", discountAmount: "0", taxPercent: "0", boxNumber: "", rackNumber: "" }]);
      loadAll();
      onStockChanged?.();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save purchase"));
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickPay(p: any) {
    const due = Number(p.due_amount || 0);
    if (due <= 0) return;
    const amtStr = window.prompt(`Pay remaining due for ${p.purchase_number} (Max ₹${due.toFixed(2)}):`, String(due));
    if (!amtStr) return;
    try {
      await recordPurchasePayment(p.id, { amount: Number(amtStr), method: "cash" });
      setToast(`Payment recorded for ${p.purchase_number}`);
      loadAll();
    } catch (err) {
      setError(apiErrorMessage(err, "Payment failed"));
    }
  }

  return (
    <div className="space-y-5">
      {toast && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">✓ {toast}</div>}
      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">⚠️ {error}</div>}

      {/* Create Purchase Bill */}
      <form onSubmit={handleCreatePurchase} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">Record Supplier Purchase &amp; Box Allocation</h3>
            <p className="text-[11px] text-slate-500">Confirming a purchase automatically increases SKU stock, updates Box stock, and posts to the Supplier Ledger.</p>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase text-slate-400">Grand Total</div>
            <div className="text-lg font-black text-emerald-800 tabular">₹{computedTotal.toFixed(2)}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1 flex items-center justify-between">
              <span>Supplier *</span>
              <button type="button" onClick={() => setShowNewSup(!showNewSup)} className="text-emerald-700 underline text-[10px] cursor-pointer">
                + New
              </button>
            </label>
            <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200">
              <option value="">Select Supplier...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Invoice No (Optional)</label>
            <input type="text" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="Auto if empty" className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Purchase Date</label>
            <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Paid Now (₹)</label>
            <input type="number" step="0.01" min="0" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Payment Mode</label>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200">
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>
        </div>

        {showNewSup && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap gap-2 items-center">
            <input type="text" placeholder="Supplier Name *" value={supName} onChange={(e) => setSupName(e.target.value)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200" />
            <input type="text" placeholder="Phone" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200" />
            <button type="button" onClick={handleAddSupplier} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer">Save Supplier</button>
          </div>
        )}

        {/* Line Items */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase text-slate-500">Purchase Items &amp; Box Allocation</div>
          {lines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-2 sm:grid-cols-8 gap-2 items-center p-2.5 rounded-xl bg-slate-50/70 border border-slate-200">
              <select
                required
                value={line.productId}
                onChange={(e) => {
                  const pid = e.target.value;
                  const prod = products.find((p) => p.id === Number(pid));
                  setLines((prev) =>
                    prev.map((l, i) =>
                      i === idx ? { ...l, productId: pid, rate: prod ? String(prod.purchase_price || 0) : l.rate } : l
                    )
                  );
                }}
                className="col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white font-semibold"
              >
                <option value="">Select Product...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                ))}
              </select>
              <input type="number" min="1" required placeholder="Qty *" value={line.quantity} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l)))} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white" />
              <input type="number" min="0" step="0.01" required placeholder="Rate ₹ *" value={line.rate} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, rate: e.target.value } : l)))} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white" />
              <input type="number" min="0" step="0.01" placeholder="Disc ₹" value={line.discountAmount} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, discountAmount: e.target.value } : l)))} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white" />
              <input type="number" min="0" step="0.1" placeholder="Tax %" value={line.taxPercent} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, taxPercent: e.target.value } : l)))} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white" />
              <input type="text" placeholder="Box #" value={line.boxNumber} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, boxNumber: e.target.value } : l)))} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white uppercase font-mono" />
              <div className="flex gap-1">
                <input type="text" placeholder="Rack #" value={line.rackNumber} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, rackNumber: e.target.value } : l)))} className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white uppercase font-mono" />
                {lines.length > 1 && (
                  <button type="button" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))} className="px-2 text-rose-600 font-bold">✕</button>
                )}
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setLines((prev) => [...prev, { productId: "", quantity: "1", rate: "", discountAmount: "0", taxPercent: "0", boxNumber: "", rackNumber: "" }])}
              className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              + Add Line Item
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Confirming Purchase..." : "Confirm Purchase & Add Stock"}
            </button>
          </div>
        </div>
      </form>

      {/* Recent Purchases Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <div className="p-3.5 border-b border-slate-100">
          <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Purchase History ({purchases.length})</h3>
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading purchases...</div>
        ) : purchases.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No purchases recorded yet.</div>
        ) : (
          <table className="w-full text-left text-xs min-w-[760px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
              <tr>
                <th className="p-3">Purchase #</th>
                <th className="p-3">Date</th>
                <th className="p-3">Supplier</th>
                <th className="p-3 text-center">Items</th>
                <th className="p-3 text-right">Total</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Due</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchases.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="p-3 font-mono font-bold text-slate-900">{p.purchase_number}</td>
                  <td className="p-3 text-slate-500">{new Date(p.purchase_date).toLocaleDateString("en-IN")}</td>
                  <td className="p-3 font-semibold">{p.supplier?.name || "—"}</td>
                  <td className="p-3 text-center">{(p.items || []).length}</td>
                  <td className="p-3 text-right font-bold tabular">₹{Number(p.total_amount || 0).toFixed(2)}</td>
                  <td className="p-3 text-right tabular text-emerald-700">₹{Number(p.paid_amount || 0).toFixed(2)}</td>
                  <td className="p-3 text-right tabular text-rose-600 font-bold">₹{Number(p.due_amount || 0).toFixed(2)}</td>
                  <td className="p-3 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      p.status === "paid" ? "bg-emerald-100 text-emerald-800" : p.status === "cancelled" ? "bg-slate-100 text-slate-500" : "bg-amber-100 text-amber-800"
                    }`}>
                      {String(p.status).replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    {Number(p.due_amount || 0) > 0 && p.status !== "cancelled" && (
                      <button type="button" onClick={() => handleQuickPay(p)} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold text-[11px] hover:bg-emerald-100 cursor-pointer">
                        Pay Due
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
