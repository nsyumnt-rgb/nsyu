import { useEffect, useState } from "react";
import { getMobileInventoryReport } from "../api/reports";
import { listCategories } from "../api/categories";
import { listMobileModels } from "../api/inventory";
import { listSuppliers } from "../api/suppliers";
import { apiErrorMessage } from "../api/client";
import type { Category, MobileModel, Supplier } from "../types";

function formatTimestamp(raw?: string | Date | null): string {
  if (!raw) return "—";
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-IN");
}

export default function MobileInventoryReportsPanel({
  shopId,
  from,
  to,
}: {
  shopId?: number;
  from?: string;
  to?: string;
}) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [models, setModels] = useState<MobileModel[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  const [categoryId, setCategoryId] = useState("");
  const [brand, setBrand] = useState("");
  const [sku, setSku] = useState("");
  const [mobileModelId, setMobileModelId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [stockStatus, setStockStatus] = useState("all");

  const [subTab, setSubTab] = useState<"overview" | "categories" | "brands" | "boxes" | "ledger" | "imports">("overview");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      listCategories().then((r) => setCategories(r.data?.data || [])).catch(() => {}),
      listMobileModels().then((r) => setModels(r.data?.data || [])).catch(() => {}),
      listSuppliers().then((r) => setSuppliers(r.data?.data || [])).catch(() => {}),
    ]);
  }, []);

  async function loadReport() {
    setLoading(true);
    setError(null);
    try {
      const res = await getMobileInventoryReport({
        shopId,
        from,
        to,
        categoryId: categoryId ? Number(categoryId) : undefined,
        brand: brand.trim() || undefined,
        sku: sku.trim() || undefined,
        mobileModelId: mobileModelId ? Number(mobileModelId) : undefined,
        supplierId: supplierId ? Number(supplierId) : undefined,
        stockStatus: stockStatus !== "all" ? stockStatus : undefined,
      });
      setData(res.data?.data || null);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load mobile inventory report"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, [shopId, from, to, categoryId, brand, sku, mobileModelId, supplierId, stockStatus]);

  const sum = data?.summary || {};

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="px-2.5 py-2 text-xs rounded-xl border border-slate-200">
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input type="text" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Filter Brand..." className="px-2.5 py-2 text-xs rounded-xl border border-slate-200" />
        <input type="text" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Exact SKU..." className="px-2.5 py-2 text-xs rounded-xl border border-slate-200 font-mono" />
        <select value={mobileModelId} onChange={(e) => setMobileModelId(e.target.value)} className="px-2.5 py-2 text-xs rounded-xl border border-slate-200">
          <option value="">All Mobile Models</option>
          {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="px-2.5 py-2 text-xs rounded-xl border border-slate-200">
          <option value="">All Suppliers</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={stockStatus} onChange={(e) => setStockStatus(e.target.value)} className="px-2.5 py-2 text-xs rounded-xl border border-slate-200">
          <option value="all">All Stock Status</option>
          <option value="in_stock">Healthy Stock</option>
          <option value="low">Low Stock</option>
          <option value="out">Out of Stock</option>
        </select>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{error}</div>}

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Total Products", val: sum.totalProducts ?? 0 },
          { label: "Total Stock Qty", val: sum.totalStockQuantity ?? 0 },
          { label: "Stock Value (Cost)", val: `₹${Number(sum.totalStockValue ?? 0).toLocaleString("en-IN")}` },
          { label: "Low / Out Stock", val: `${sum.lowStockCount ?? 0} / ${sum.outOfStockCount ?? 0}` },
          { label: "Purchases", val: `₹${Number(sum.purchaseTotal ?? 0).toLocaleString("en-IN")}` },
          { label: "Sales / Profit", val: `₹${Number(sum.salesTotal ?? 0).toLocaleString("en-IN")} (${sum.marginPercent ?? 0}%)` },
        ].map((k) => (
          <div key={k.label} className="bg-white rounded-2xl border border-slate-200 p-3.5">
            <div className="text-[10px] font-bold uppercase text-slate-400">{k.label}</div>
            <div className="text-base font-black text-slate-900 mt-1 tabular">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit overflow-x-auto">
        {[
          { id: "overview", label: "Product-wise Stock" },
          { id: "categories", label: "Category-wise Stock" },
          { id: "brands", label: "Brand-wise Report" },
          { id: "boxes", label: "Box-wise Stock" },
          { id: "ledger", label: "Stock Ledger" },
          { id: "imports", label: "Import History" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              subTab === t.id ? "bg-white text-emerald-900 shadow-xs" : "text-slate-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200">Loading analytics...</div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          {subTab === "overview" && (
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="p-3">Product</th>
                  <th className="p-3">SKU</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Brand</th>
                  <th className="p-3 text-center">Stock</th>
                  <th className="p-3 text-right">Stock Value</th>
                  <th className="p-3 text-right">Margin %</th>
                  <th className="p-3">Boxes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.productWiseReport || []).map((r: any) => (
                  <tr key={r.id}>
                    <td className="p-3 font-bold text-slate-900">{r.name}</td>
                    <td className="p-3 font-mono">{r.sku}</td>
                    <td className="p-3">{r.categoryName}</td>
                    <td className="p-3">{r.brand}</td>
                    <td className="p-3 text-center font-black">{r.stock} {r.unit}</td>
                    <td className="p-3 text-right tabular">₹{Number(r.stockValue || 0).toFixed(2)}</td>
                    <td className="p-3 text-right font-bold text-emerald-700">{r.marginPercent ?? 0}%</td>
                    <td className="p-3 font-mono text-[11px] text-slate-500">{(r.boxes || []).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === "categories" && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="p-3">Category</th>
                  <th className="p-3 text-center">Products</th>
                  <th className="p-3 text-center">Total Stock Qty</th>
                  <th className="p-3 text-right">Cost Value</th>
                  <th className="p-3 text-right">Retail Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.categoryWiseStock || []).map((c: any) => (
                  <tr key={c.categoryName}>
                    <td className="p-3 font-bold">{c.categoryName}</td>
                    <td className="p-3 text-center">{c.productCount}</td>
                    <td className="p-3 text-center font-black">{c.stockQty}</td>
                    <td className="p-3 text-right tabular">₹{Number(c.stockValue || 0).toFixed(2)}</td>
                    <td className="p-3 text-right tabular font-bold text-emerald-700">₹{Number(c.sellValue || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === "brands" && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="p-3">Brand</th>
                  <th className="p-3 text-center">Products</th>
                  <th className="p-3 text-center">Total Stock Qty</th>
                  <th className="p-3 text-right">Cost Value</th>
                  <th className="p-3 text-right">Retail Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.brandWiseReport || []).map((b: any) => (
                  <tr key={b.brand}>
                    <td className="p-3 font-bold">{b.brand}</td>
                    <td className="p-3 text-center">{b.productCount}</td>
                    <td className="p-3 text-center font-black">{b.stockQty}</td>
                    <td className="p-3 text-right tabular">₹{Number(b.stockValue || 0).toFixed(2)}</td>
                    <td className="p-3 text-right tabular font-bold text-emerald-700">₹{Number(b.sellValue || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === "boxes" && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="p-3">Box #</th>
                  <th className="p-3">Rack #</th>
                  <th className="p-3">Product</th>
                  <th className="p-3">SKU</th>
                  <th className="p-3 text-center">Quantity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.boxWiseStock || []).map((b: any) => (
                  <tr key={b.id}>
                    <td className="p-3 font-mono font-bold">{b.box_number}</td>
                    <td className="p-3 font-mono">{b.rack_number || "—"}</td>
                    <td className="p-3 font-bold">{b.product?.name}</td>
                    <td className="p-3 font-mono">{b.product?.sku}</td>
                    <td className="p-3 text-center font-black text-emerald-700">{b.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === "ledger" && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Product</th>
                  <th className="p-3">Type</th>
                  <th className="p-3 text-center">Change</th>
                  <th className="p-3 text-center">Balance</th>
                  <th className="p-3">Box</th>
                  <th className="p-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.stockLedger || []).map((l: any) => (
                  <tr key={l.id}>
                    <td className="p-3 font-mono text-[11px]">{formatTimestamp(l.created_at || l.createdAt)}</td>
                    <td className="p-3 font-bold">{l.product?.name || `#${l.product_id}`}</td>
                    <td className="p-3 uppercase text-[10px] font-bold">{l.type}</td>
                    <td className={`p-3 text-center font-black ${l.signed_quantity >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                      {l.signed_quantity >= 0 ? `+${l.signed_quantity}` : l.signed_quantity}
                    </td>
                    <td className="p-3 text-center font-bold">{l.balance_after}</td>
                    <td className="p-3 font-mono text-[11px]">{l.box_number || "—"}</td>
                    <td className="p-3 text-slate-500">{l.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === "imports" && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Filename</th>
                  <th className="p-3">User</th>
                  <th className="p-3 text-center">Total</th>
                  <th className="p-3 text-center">Inserted</th>
                  <th className="p-3 text-center">Updated</th>
                  <th className="p-3 text-center">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.importHistory || []).map((h: any) => (
                  <tr key={h.id}>
                    <td className="p-3 font-mono text-[11px]">{formatTimestamp(h.created_at || h.createdAt)}</td>
                    <td className="p-3 font-bold">{h.filename}</td>
                    <td className="p-3">{h.actor_name || `${h.actor_type} #${h.actor_id}`}</td>
                    <td className="p-3 text-center">{h.total_rows}</td>
                    <td className="p-3 text-center font-bold text-emerald-700">{h.inserted_count}</td>
                    <td className="p-3 text-center font-bold text-amber-700">{h.updated_count}</td>
                    <td className="p-3 text-center text-rose-600">{h.failed_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
