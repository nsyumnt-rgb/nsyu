import { useEffect, useState } from "react";
import { bulkUpdateProductsApi, type BulkProductUpdateItem } from "../api/products";
import type { Product } from "../types";

interface BulkProductEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onSuccess: () => void;
}

interface EditableRow {
  productId: number;
  name: string;
  sku: string;
  categoryName?: string;
  originalSellingPrice: number;
  originalMrp: number;
  originalDiscount: number;
  originalStock: number;
  originalVisibility: string;
  // Current values
  sellingPrice: number;
  mrp: number;
  discount: number;
  currentStock: number;
  visibility: "both" | "marketplace" | "pos" | "hidden";
  isDirty: boolean;
}

export default function BulkProductEditorModal({
  isOpen,
  onClose,
  products,
  onSuccess,
}: BulkProductEditorModalProps) {
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const initialRows: EditableRow[] = products.map((p: any) => {
      const stock = Number(
        p.stocks?.[0]?.current_stock ?? p.current_stock ?? 0
      );
      const sp = Number(p.selling_price || 0);
      const mrp = Number(p.mrp || sp);
      const disc = Number(p.discount || 0);
      const vis = (p.visibility || "both") as any;

      return {
        productId: p.id,
        name: p.name,
        sku: p.sku || "",
        categoryName: p.category?.name || "",
        originalSellingPrice: sp,
        originalMrp: mrp,
        originalDiscount: disc,
        originalStock: stock,
        originalVisibility: vis,
        sellingPrice: sp,
        mrp,
        discount: disc,
        currentStock: stock,
        visibility: vis,
        isDirty: false,
      };
    });
    setRows(initialRows);
  }, [isOpen, products]);

  if (!isOpen) return null;

  const updateRow = (productId: number, field: keyof EditableRow, value: any) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.productId !== productId) return r;
        const updated = { ...r, [field]: value };
        const isDirty =
          updated.sellingPrice !== updated.originalSellingPrice ||
          updated.mrp !== updated.originalMrp ||
          updated.discount !== updated.originalDiscount ||
          updated.currentStock !== updated.originalStock ||
          updated.visibility !== updated.originalVisibility;
        return { ...updated, isDirty };
      })
    );
  };

  const handleApplyBatchStock = (delta: number) => {
    setRows((prev) =>
      prev.map((r) => {
        const newStock = Math.max(0, r.currentStock + delta);
        const isDirty = newStock !== r.originalStock || r.sellingPrice !== r.originalSellingPrice;
        return { ...r, currentStock: newStock, isDirty };
      })
    );
  };

  const handleApplyBatchPricePercent = (pct: number) => {
    setRows((prev) =>
      prev.map((r) => {
        const newPrice = Math.max(1, Math.round(r.sellingPrice * (1 + pct / 100)));
        const isDirty = newPrice !== r.originalSellingPrice || r.currentStock !== r.originalStock;
        return { ...r, sellingPrice: newPrice, isDirty };
      })
    );
  };

  const dirtyRows = rows.filter((r) => r.isDirty);

  const handleSaveAll = async () => {
    if (dirtyRows.length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const payload: BulkProductUpdateItem[] = dirtyRows.map((r) => ({
        productId: r.productId,
        sellingPrice: r.sellingPrice,
        mrp: r.mrp,
        discount: r.discount,
        currentStock: r.currentStock,
        visibility: r.visibility,
      }));

      await bulkUpdateProductsApi(payload);
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || "Failed to save bulk changes");
    } finally {
      setSaving(false);
    }
  };

  const filteredRows = rows.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.sku.toLowerCase().includes(search.toLowerCase()) ||
      (r.categoryName && r.categoryName.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-navy-950/70 backdrop-blur-xs animate-fade-in" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl w-full max-w-6xl max-h-[92dvh] flex flex-col shadow-pop overflow-hidden animate-scale-in text-navy-900">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="text-base font-bold text-navy-950 flex items-center gap-2">
              <span>⚡</span> Bulk Price & Stock Spreadsheet Editor (Features 147, 148)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Quickly edit Selling Prices, MRPs, discounts, and inventory counter stock across multiple products.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition"
          >
            ✕
          </button>
        </div>

        {/* Toolbar: Search & Batch Action Calculators */}
        <div className="px-6 py-3 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="relative w-72">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product by name or SKU…"
              className="input pl-8 text-xs h-9 w-full"
            />
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">🔍</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 font-semibold uppercase mr-1">Batch tools:</span>
            <button
              type="button"
              onClick={() => handleApplyBatchStock(10)}
              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 font-semibold"
            >
              +10 Stock to All
            </button>
            <button
              type="button"
              onClick={() => handleApplyBatchPricePercent(5)}
              className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200 font-semibold"
            >
              +5% Price to All
            </button>
            <button
              type="button"
              onClick={() => handleApplyBatchPricePercent(-5)}
              className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 font-semibold"
            >
              -5% Price to All
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="mx-6 mt-3 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {/* Table Grid */}
        <div className="flex-1 overflow-auto p-6">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px] tracking-wider bg-slate-50 sticky top-0 z-10">
                <th className="py-2.5 px-3">Product / SKU</th>
                <th className="py-2.5 px-3 w-32">Selling Price (₹)</th>
                <th className="py-2.5 px-3 w-28">MRP (₹)</th>
                <th className="py-2.5 px-3 w-24">Discount %</th>
                <th className="py-2.5 px-3 w-28">Counter Stock</th>
                <th className="py-2.5 px-3 w-36">Channel Visibility</th>
                <th className="py-2.5 px-3 w-20 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((r) => (
                <tr
                  key={r.productId}
                  className={`transition ${r.isDirty ? "bg-amber-50/50" : "hover:bg-slate-50/70"}`}
                >
                  <td className="py-2 px-3">
                    <div className="font-bold text-navy-950 truncate max-w-xs">{r.name}</div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      SKU: {r.sku || "N/A"} {r.categoryName && `· ${r.categoryName}`}
                    </div>
                  </td>

                  {/* Selling Price */}
                  <td className="py-2 px-3">
                    <input
                      type="number"
                      min={0}
                      value={r.sellingPrice}
                      onChange={(e) => updateRow(r.productId, "sellingPrice", Number(e.target.value) || 0)}
                      className={`w-full h-8 px-2 rounded-lg border text-xs font-bold ${
                        r.sellingPrice !== r.originalSellingPrice
                          ? "border-amber-500 bg-amber-50 text-amber-900"
                          : "border-slate-200"
                      }`}
                    />
                  </td>

                  {/* MRP */}
                  <td className="py-2 px-3">
                    <input
                      type="number"
                      min={0}
                      value={r.mrp}
                      onChange={(e) => updateRow(r.productId, "mrp", Number(e.target.value) || 0)}
                      className={`w-full h-8 px-2 rounded-lg border text-xs ${
                        r.mrp !== r.originalMrp ? "border-amber-500 bg-amber-50" : "border-slate-200"
                      }`}
                    />
                  </td>

                  {/* Discount */}
                  <td className="py-2 px-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={r.discount}
                      onChange={(e) => updateRow(r.productId, "discount", Number(e.target.value) || 0)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs text-center"
                    />
                  </td>

                  {/* Stock */}
                  <td className="py-2 px-3">
                    <input
                      type="number"
                      min={0}
                      value={r.currentStock}
                      onChange={(e) => updateRow(r.productId, "currentStock", Number(e.target.value) || 0)}
                      className={`w-full h-8 px-2 rounded-lg border text-xs font-bold text-center ${
                        r.currentStock !== r.originalStock
                          ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                          : "border-slate-200"
                      }`}
                    />
                  </td>

                  {/* Channel Visibility */}
                  <td className="py-2 px-3">
                    <select
                      value={r.visibility}
                      onChange={(e) => updateRow(r.productId, "visibility", e.target.value as any)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 text-[11px] font-semibold bg-white"
                    >
                      <option value="both">Both (POS + Online)</option>
                      <option value="pos">Counter POS Only</option>
                      <option value="marketplace">Online Store Only</option>
                      <option value="hidden">Hidden</option>
                    </select>
                  </td>

                  {/* Changed Tag */}
                  <td className="py-2 px-3 text-center">
                    {r.isDirty ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-900 animate-pulse">
                        Modified
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-300">Clean</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs">
          <div className="text-slate-600">
            {dirtyRows.length > 0 ? (
              <span className="font-bold text-amber-800">
                ⚠️ {dirtyRows.length} item{dirtyRows.length > 1 ? "s" : ""} modified and ready to update.
              </span>
            ) : (
              <span>No unsaved modifications. Click cells to edit.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-200 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || dirtyRows.length === 0}
              onClick={handleSaveAll}
              className="px-5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold transition shadow-xs disabled:opacity-50"
            >
              {saving ? "Saving Changes…" : `Save ${dirtyRows.length} Updates`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
