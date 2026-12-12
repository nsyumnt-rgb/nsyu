import { useEffect, useState } from "react";
import { allocateBoxStock, listBoxes, listBoxMovements, transferBoxStock } from "../api/inventory";
import { apiErrorMessage } from "../api/client";
import type { BoxMovement, Product, ProductBoxStock } from "../types";

export default function BoxStockPanel({
  products,
  shopId,
  onChanged,
}: {
  products: Product[];
  shopId?: number;
  onChanged?: () => void;
}) {
  const [boxItems, setBoxItems] = useState<ProductBoxStock[]>([]);
  const [boxesSummary, setBoxesSummary] = useState<Array<{ box_number: string; rack_number: string; productCount: number; totalUnits: number }>>([]);
  const [movements, setMovements] = useState<BoxMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [boxFilter, setBoxFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Allocate Box Form
  const [allocProductId, setAllocProductId] = useState<string>("");
  const [allocRows, setAllocRows] = useState<Array<{ boxNumber: string; rackNumber: string; quantity: string }>>([
    { boxNumber: "B1", rackNumber: "R1", quantity: "" },
  ]);
  const [allocBusy, setAllocBusy] = useState(false);

  // Box Transfer Form
  const [trProductId, setTrProductId] = useState<string>("");
  const [fromBox, setFromBox] = useState("");
  const [fromRack, setFromRack] = useState("");
  const [toBox, setToBox] = useState("");
  const [toRack, setToRack] = useState("");
  const [trQty, setTrQty] = useState("");
  const [trNotes, setTrNotes] = useState("");
  const [trBusy, setTrBusy] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [bRes, mRes] = await Promise.all([
        listBoxes({ shopId, boxNumber: boxFilter.trim() || undefined }),
        listBoxMovements({ shopId, limit: 50 }),
      ]);
      setBoxItems(bRes.data?.data?.items || []);
      setBoxesSummary(bRes.data?.data?.boxes || []);
      setMovements(mRes.data?.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load box stock"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [shopId, boxFilter]);

  const selectedAllocProd = products.find((p) => p.id === Number(allocProductId));
  const selectedAllocStock = selectedAllocProd
    ? Number(selectedAllocProd.current_stock ?? selectedAllocProd.stocks?.[0]?.current_stock ?? 0)
    : 0;
  const allocSum = allocRows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);

  async function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    if (!allocProductId) return;
    setError(null);
    setAllocBusy(true);
    try {
      await allocateBoxStock({
        shopId,
        productId: Number(allocProductId),
        allocations: allocRows.map((r) => ({
          boxNumber: r.boxNumber.trim(),
          rackNumber: r.rackNumber.trim(),
          quantity: Number(r.quantity || 0),
        })),
      });
      setToast("Box allocations saved cleanly");
      loadAll();
      onChanged?.();
    } catch (err) {
      setError(apiErrorMessage(err, "Allocation failed"));
    } finally {
      setAllocBusy(false);
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!trProductId || !fromBox || !toBox || !trQty) return;
    setError(null);
    setTrBusy(true);
    try {
      await transferBoxStock({
        shopId,
        productId: Number(trProductId),
        fromBox: fromBox.trim(),
        fromRack: fromRack.trim(),
        toBox: toBox.trim(),
        toRack: toRack.trim(),
        quantity: Number(trQty),
        notes: trNotes.trim() || undefined,
      });
      setToast(`Transferred ${trQty} units from Box ${fromBox.toUpperCase()} to Box ${toBox.toUpperCase()} (Total SKU stock unchanged)`);
      setTrQty("");
      setTrNotes("");
      loadAll();
      onChanged?.();
    } catch (err) {
      setError(apiErrorMessage(err, "Box transfer failed"));
    } finally {
      setTrBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {toast && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">✓ {toast}</div>}
      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">⚠️ {error}</div>}

      {/* Summary Boxes */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {boxesSummary.map((b) => (
          <button
            key={`${b.box_number}|${b.rack_number}`}
            type="button"
            onClick={() => setBoxFilter(boxFilter === b.box_number ? "" : b.box_number)}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
              boxFilter === b.box_number ? "bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500" : "bg-white border-slate-200 hover:bg-slate-50"
            }`}
          >
            <div className="text-xs font-black text-slate-900">Box {b.box_number}</div>
            <div className="text-[10px] text-slate-500">Rack: {b.rack_number || "—"}</div>
            <div className="mt-1.5 text-[11px] font-bold text-emerald-700">{b.totalUnits} units · {b.productCount} SKUs</div>
          </button>
        ))}
      </div>

      {/* Forms: Allocate Boxes & Transfer Between Boxes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Allocate Product Across Multiple Boxes */}
        <form onSubmit={handleAllocate} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Allocate SKU Stock to Boxes</h3>
            {selectedAllocProd && (
              <span className={`text-[11px] font-bold ${allocSum === selectedAllocStock ? "text-emerald-700" : "text-amber-700"}`}>
                Box Sum: {allocSum} / SKU Stock: {selectedAllocStock}
              </span>
            )}
          </div>
          <select
            required
            value={allocProductId}
            onChange={(e) => setAllocProductId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
          >
            <option value="">Select Product...</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku}) — Stock: {p.current_stock ?? p.stocks?.[0]?.current_stock ?? 0}
              </option>
            ))}
          </select>

          <div className="space-y-2">
            {allocRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Box # (e.g. B1)"
                  value={row.boxNumber}
                  onChange={(e) => setAllocRows((prev) => prev.map((r, i) => (i === idx ? { ...r, boxNumber: e.target.value } : r)))}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 uppercase font-mono"
                />
                <input
                  type="text"
                  placeholder="Rack # (e.g. R1)"
                  value={row.rackNumber}
                  onChange={(e) => setAllocRows((prev) => prev.map((r, i) => (i === idx ? { ...r, rackNumber: e.target.value } : r)))}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 uppercase font-mono"
                />
                <div className="flex gap-1">
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="Qty"
                    value={row.quantity}
                    onChange={(e) => setAllocRows((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                  />
                  {allocRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setAllocRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="px-2 text-rose-600 font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => setAllocRows((prev) => [...prev, { boxNumber: "", rackNumber: "", quantity: "" }])}
              className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              + Add Another Box
            </button>
            <button
              type="submit"
              disabled={allocBusy || !allocProductId}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {allocBusy ? "Saving..." : "Save Box Allocation"}
            </button>
          </div>
        </form>

        {/* Transfer Stock Between Boxes */}
        <form onSubmit={handleTransfer} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Transfer Stock Between Boxes</h3>
          <select
            required
            value={trProductId}
            onChange={(e) => setTrProductId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
          >
            <option value="">Select Product...</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input type="text" required placeholder="From Box *" value={fromBox} onChange={(e) => setFromBox(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 uppercase font-mono" />
            <input type="text" placeholder="From Rack" value={fromRack} onChange={(e) => setFromRack(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 uppercase font-mono" />
            <input type="text" required placeholder="To Box *" value={toBox} onChange={(e) => setToBox(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 uppercase font-mono" />
            <input type="text" placeholder="To Rack" value={toRack} onChange={(e) => setToRack(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 uppercase font-mono" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min="1" required placeholder="Quantity *" value={trQty} onChange={(e) => setTrQty(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200" />
            <input type="text" placeholder="Notes (optional)" value={trNotes} onChange={(e) => setTrNotes(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200" />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={trBusy || !trProductId}
              className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {trBusy ? "Transferring..." : "Transfer Between Boxes"}
            </button>
          </div>
        </form>
      </div>

      {/* Box Stock Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Box-wise Product Stock</h3>
          {boxFilter && (
            <button type="button" onClick={() => setBoxFilter("")} className="text-xs font-bold text-emerald-700 cursor-pointer">
              Clear Filter (Box {boxFilter})
            </button>
          )}
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading boxes...</div>
        ) : boxItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No box allocations recorded yet.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
              <tr>
                <th className="p-3">Box Number</th>
                <th className="p-3">Rack</th>
                <th className="p-3">Product</th>
                <th className="p-3">SKU</th>
                <th className="p-3 text-center">Box Quantity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {boxItems.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/70">
                  <td className="p-3 font-mono font-bold text-slate-900">{b.box_number}</td>
                  <td className="p-3 font-mono text-slate-500">{b.rack_number || "—"}</td>
                  <td className="p-3 font-semibold text-slate-900">{b.product?.name || `Product #${b.product_id}`}</td>
                  <td className="p-3 font-mono text-slate-600">{b.product?.sku || "—"}</td>
                  <td className="p-3 text-center font-black tabular text-emerald-700">{b.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Box Movement History */}
      {movements.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <div className="p-3.5 border-b border-slate-100">
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Box Movement History</h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
              <tr>
                <th className="p-2.5">Time</th>
                <th className="p-2.5">Product</th>
                <th className="p-2.5">Box / Rack</th>
                <th className="p-2.5">Type</th>
                <th className="p-2.5 text-center">Change</th>
                <th className="p-2.5 text-center">Box Balance</th>
                <th className="p-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="p-2.5 font-mono text-[11px] text-slate-500">{new Date(m.created_at).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 font-bold">{m.product?.name || `#${m.product_id}`}</td>
                  <td className="p-2.5 font-mono">{m.box_number}{m.rack_number ? ` / ${m.rack_number}` : ""}</td>
                  <td className="p-2.5 uppercase text-[10px] font-bold">{m.type.replace(/_/g, " ")}</td>
                  <td className={`p-2.5 text-center font-black ${m.signed_quantity >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                    {m.signed_quantity >= 0 ? `+${m.signed_quantity}` : m.signed_quantity}
                  </td>
                  <td className="p-2.5 text-center font-bold">{m.balance_after}</td>
                  <td className="p-2.5 text-slate-500">{m.notes || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
