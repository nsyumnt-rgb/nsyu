import { useEffect, useState } from "react";
import {
  allocateBoxStock,
  createStorageBox,
  createStorageRack,
  getBoxHierarchy,
  listBoxes,
  listBoxMovements,
  transferBoxStock,
} from "../api/inventory";
import { apiErrorMessage } from "../api/client";
import type { BoxHierarchyData, BoxMovement, Product, ProductBoxStock } from "../types";

function safeTime(raw?: string | Date | null): string {
  if (!raw) return "—";
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-IN");
}

export default function BoxStockPanel({
  products,
  shopId,
  onChanged,
}: {
  products: Product[];
  shopId?: number;
  onChanged?: () => void;
}) {
  const [viewMode, setViewMode] = useState<"hierarchy" | "table">("hierarchy");
  const [hierarchy, setHierarchy] = useState<BoxHierarchyData | null>(null);
  const [boxItems, setBoxItems] = useState<ProductBoxStock[]>([]);
  const [boxesSummary, setBoxesSummary] = useState<
    Array<{ box_number: string; rack_number: string; productCount: number; totalUnits: number }>
  >([]);
  const [movements, setMovements] = useState<BoxMovement[]>([]);
  const [loading, setLoading] = useState(true);

  // Search by Box, Rack, Company (Product Group), Model Group, or Keyword
  const [boxFilter, setBoxFilter] = useState("");
  const [rackFilter, setRackFilter] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [modelFilter, setModelFilter] = useState("");
  const [searchFilter, setSearchFilter] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Storage Box / Rack Master Creator
  const [newLocBox, setNewLocBox] = useState("");
  const [newLocRack, setNewLocRack] = useState("");
  const [newLocLabel, setNewLocLabel] = useState("");
  const [locBusy, setLocBusy] = useState(false);

  // Allocate Box Form
  const [allocProductId, setAllocProductId] = useState<string>("");
  const [allocRows, setAllocRows] = useState<Array<{ boxNumber: string; rackNumber: string; quantity: string }>>([
    { boxNumber: "01", rackNumber: "01", quantity: "" },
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
      const filters = {
        shopId,
        boxNumber: boxFilter.trim() || undefined,
        rackNumber: rackFilter.trim() || undefined,
        company: companyFilter.trim() || undefined,
        model: modelFilter.trim() || undefined,
        search: searchFilter.trim() || undefined,
      };
      const [hRes, bRes, mRes] = await Promise.all([
        getBoxHierarchy(filters),
        listBoxes(filters),
        listBoxMovements({ shopId, boxNumber: boxFilter.trim() || undefined, limit: 50 }),
      ]);
      setHierarchy(hRes.data?.data || null);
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
  }, [shopId, boxFilter, rackFilter, companyFilter, modelFilter, searchFilter]);

  const selectedAllocProd = products.find((p) => p.id === Number(allocProductId));
  const selectedAllocStock = selectedAllocProd
    ? Number(selectedAllocProd.current_stock ?? selectedAllocProd.stocks?.[0]?.current_stock ?? 0)
    : 0;
  const allocSum = allocRows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);

  async function handleCreateLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!newLocBox.trim()) return;
    setLocBusy(true);
    setError(null);
    try {
      if (newLocRack.trim()) {
        await createStorageRack({
          shopId,
          boxNumber: newLocBox.trim(),
          rackNumber: newLocRack.trim(),
          label: newLocLabel.trim() || undefined,
        });
        setToast(`Saved Storage Location Box ${newLocBox.trim().toUpperCase()} → Rack ${newLocRack.trim().toUpperCase()}`);
      } else {
        await createStorageBox({
          shopId,
          boxNumber: newLocBox.trim(),
          label: newLocLabel.trim() || undefined,
        });
        setToast(`Saved Storage Box ${newLocBox.trim().toUpperCase()}`);
      }
      setNewLocRack("");
      setNewLocLabel("");
      loadAll();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not create storage box/rack"));
    } finally {
      setLocBusy(false);
    }
  }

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
      setToast(
        `Transferred ${trQty} units from Box ${fromBox.toUpperCase()}${fromRack ? `/${fromRack.toUpperCase()}` : ""} to Box ${toBox.toUpperCase()}${toRack ? `/${toRack.toUpperCase()}` : ""} (Total SKU stock unchanged)`
      );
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

  const hasFilters = Boolean(boxFilter || rackFilter || companyFilter || modelFilter || searchFilter);
  const stats = hierarchy?.stats || {
    totalBoxes: 0,
    totalRacks: 0,
    totalCompanies: 0,
    totalModels: 0,
    totalProducts: 0,
    totalUnits: 0,
  };

  return (
    <div className="space-y-5">
      {toast && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">✓ {toast}</div>}
      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">⚠️ {error}</div>}

      {/* Storage Hierarchy KPIs & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
              Box → Rack → Product Group (Company) → Model Group Hierarchy
            </h3>
            <p className="text-[11px] text-slate-500">
              Separate Storage Locations (Box / Rack) holding multi-company, multi-model stock across Phones, Tempered Glass, Folders, Chargers, Displays &amp; Batteries.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode("hierarchy")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                viewMode === "hierarchy" ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              🌳 Hierarchy Tree
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                viewMode === "table" ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              📋 Flat Table
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-center">
          {[
            { label: "Boxes", val: stats.totalBoxes },
            { label: "Racks", val: stats.totalRacks },
            { label: "Companies", val: stats.totalCompanies },
            { label: "Models", val: stats.totalModels },
            { label: "SKUs", val: stats.totalProducts },
            { label: "Total Units", val: stats.totalUnits },
          ].map((k) => (
            <div key={k.label} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">{k.label}</div>
              <div className="text-base font-black text-slate-900 tabular">{k.val}</div>
            </div>
          ))}
        </div>

        {/* Multi-criteria Search: Box, Rack, Company, Model, Keyword */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1">
          <input
            type="text"
            value={boxFilter}
            onChange={(e) => setBoxFilter(e.target.value)}
            placeholder="Box # (e.g. 01)"
            className="px-2.5 py-2 text-xs rounded-xl border border-slate-200 uppercase font-mono"
          />
          <input
            type="text"
            value={rackFilter}
            onChange={(e) => setRackFilter(e.target.value)}
            placeholder="Rack # (e.g. 01)"
            className="px-2.5 py-2 text-xs rounded-xl border border-slate-200 uppercase font-mono"
          />
          <input
            type="text"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            placeholder="Company (e.g. Apple)"
            className="px-2.5 py-2 text-xs rounded-xl border border-slate-200"
          />
          <input
            type="text"
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value)}
            placeholder="Model (e.g. A115)"
            className="px-2.5 py-2 text-xs rounded-xl border border-slate-200"
          />
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Product / SKU search..."
            className="px-2.5 py-2 text-xs rounded-xl border border-slate-200"
          />
          <button
            type="button"
            disabled={!hasFilters}
            onClick={() => {
              setBoxFilter("");
              setRackFilter("");
              setCompanyFilter("");
              setModelFilter("");
              setSearchFilter("");
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Clear Search
          </button>
        </div>
      </div>

      {/* Quick Storage Box & Rack Master Creation */}
      <form onSubmit={handleCreateLocation} className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Box Number *</label>
          <input
            type="text"
            required
            value={newLocBox}
            onChange={(e) => setNewLocBox(e.target.value)}
            placeholder="e.g. 01, 02, B-TG"
            className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 uppercase font-mono"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Rack Number</label>
          <input
            type="text"
            value={newLocRack}
            onChange={(e) => setNewLocRack(e.target.value)}
            placeholder="e.g. 01, 02"
            className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 uppercase font-mono"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Location Label (Optional)</label>
          <input
            type="text"
            value={newLocLabel}
            onChange={(e) => setNewLocLabel(e.target.value)}
            placeholder="e.g. Main Glass Counter"
            className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200"
          />
        </div>
        <button
          type="submit"
          disabled={locBusy || !newLocBox.trim()}
          className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
        >
          {locBusy ? "Saving..." : "+ Save Box / Rack Master"}
        </button>
      </form>

      {/* Summary Boxes Strip */}
      {boxesSummary.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {boxesSummary.map((b) => (
            <button
              key={`${b.box_number}|${b.rack_number}`}
              type="button"
              onClick={() => {
                if (boxFilter === b.box_number && rackFilter === b.rack_number) {
                  setBoxFilter("");
                  setRackFilter("");
                } else {
                  setBoxFilter(b.box_number);
                  setRackFilter(b.rack_number);
                }
              }}
              className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                boxFilter === b.box_number && rackFilter === b.rack_number
                  ? "bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500"
                  : "bg-white border-slate-200 hover:bg-slate-50"
              }`}
            >
              <div className="text-xs font-black text-slate-900">Box {b.box_number}</div>
              <div className="text-[10px] text-slate-500">Rack: {b.rack_number || "—"}</div>
              <div className="mt-1.5 text-[11px] font-bold text-emerald-700">
                {b.totalUnits} units · {b.productCount} SKUs
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Main Content: Hierarchical Tree View OR Flat Table */}
      {viewMode === "hierarchy" ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
              Live Box → Rack → Company → Model Tree
            </h3>
            <span className="text-[11px] text-slate-500">
              Showing {hierarchy?.boxes.length || 0} Box(es)
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading storage hierarchy...</div>
          ) : !hierarchy || hierarchy.boxes.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No matching Box / Rack / Company / Model records found. Allocate stock or save a Box/Rack master above.
            </div>
          ) : (
            <div className="space-y-4">
              {hierarchy.boxes.map((box) => (
                <div key={box.box_number} className="rounded-2xl border border-slate-200 bg-slate-50/40 overflow-hidden">
                  <div className="px-4 py-2.5 bg-navy-900 text-white flex items-center justify-between text-xs">
                    <div className="font-black tracking-wide">
                      📦 BOX {box.box_number}
                      {box.label ? <span className="ml-2 font-normal text-slate-300">({box.label})</span> : null}
                    </div>
                    <div className="font-bold text-emerald-300">
                      {box.racks.length} Rack(s) · {box.total_units} units
                    </div>
                  </div>

                  {box.racks.length === 0 ? (
                    <div className="p-3 text-xs text-slate-400">No racks or allocated items in Box {box.box_number} yet.</div>
                  ) : (
                    <div className="p-3 space-y-3">
                      {box.racks.map((rack) => (
                        <div key={`${box.box_number}-${rack.rack_number}`} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                          <div className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5">
                            <span className="font-black text-slate-800">🗄️ RACK {rack.rack_number}</span>
                            <span className="text-[11px] font-bold text-emerald-700">
                              {rack.companies.length} Company Group(s) · {rack.total_units} units
                            </span>
                          </div>

                          {rack.companies.length === 0 ? (
                            <div className="text-[11px] text-slate-400 pl-2">Empty rack</div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {rack.companies.map((comp) => (
                                <div key={`${rack.rack_number}-${comp.company_name}`} className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-3 space-y-2">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-black text-emerald-950">🏢 {comp.company_name}</span>
                                    <span className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                                      {comp.models.length} Model(s) · {comp.total_units} pcs
                                    </span>
                                  </div>

                                  <div className="space-y-1.5 pl-2 border-l-2 border-emerald-300">
                                    {comp.models.map((mod) => (
                                      <div key={`${comp.company_name}-${mod.model_name}`} className="bg-white rounded-lg border border-slate-200 p-2 text-xs">
                                        <div className="flex items-center justify-between font-bold text-slate-800">
                                          <span>📱 {mod.model_name}</span>
                                          <span className="text-emerald-700 tabular">{mod.total_units} units</span>
                                        </div>
                                        <div className="mt-1 space-y-1">
                                          {mod.items.map((it) => (
                                            <div key={`${it.box_stock_id}-${it.product_id}`} className="flex items-center justify-between text-[11px] text-slate-600 pl-2">
                                              <span>
                                                {it.product_name}{" "}
                                                <span className="font-mono text-[10px] text-slate-400">({it.sku})</span>
                                                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{it.category}</span>
                                              </span>
                                              <span className="font-bold text-slate-900 tabular">
                                                Box: {it.box_quantity} {it.unit}
                                                <span className="ml-1 text-[10px] font-normal text-slate-400">
                                                  (SKU Total: {it.total_sku_stock})
                                                </span>
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Box-wise Product Stock</h3>
            {boxFilter && (
              <button type="button" onClick={() => setBoxFilter("")} className="text-xs font-bold text-emerald-700 cursor-pointer">
                Clear Box Filter ({boxFilter})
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
                  <th className="p-3">Box</th>
                  <th className="p-3">Rack</th>
                  <th className="p-3">Company</th>
                  <th className="p-3">Model Group</th>
                  <th className="p-3">Product</th>
                  <th className="p-3">SKU</th>
                  <th className="p-3 text-center">Box Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {boxItems.map((b: any) => {
                  const company = b.product?.productGroup?.name || b.product?.brand || "—";
                  const models = [
                    ...(b.product?.category_attributes?.model ? [b.product.category_attributes.model] : []),
                    ...((b.product?.compatibleModels || []).map((m: any) => m.name)),
                  ];
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-bold text-slate-900">{b.box_number}</td>
                      <td className="p-3 font-mono text-slate-500">{b.rack_number || "—"}</td>
                      <td className="p-3 font-bold text-emerald-900">{company}</td>
                      <td className="p-3 text-slate-600">{models.length > 0 ? Array.from(new Set(models)).join(", ") : "—"}</td>
                      <td className="p-3 font-semibold text-slate-900">{b.product?.name || `Product #${b.product_id}`}</td>
                      <td className="p-3 font-mono text-slate-600">{b.product?.sku || "—"}</td>
                      <td className="p-3 text-center font-black tabular text-emerald-700">{b.quantity}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Forms: Allocate Boxes & Transfer Between Boxes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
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
                  placeholder="Box # (e.g. 01)"
                  value={row.boxNumber}
                  onChange={(e) => setAllocRows((prev) => prev.map((r, i) => (i === idx ? { ...r, boxNumber: e.target.value } : r)))}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 uppercase font-mono"
                />
                <input
                  type="text"
                  placeholder="Rack # (e.g. 01)"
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

        <form onSubmit={handleTransfer} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Transfer Stock Between Boxes &amp; Racks</h3>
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

      {/* Box Movement History */}
      {movements.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <div className="p-3.5 border-b border-slate-100">
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Box &amp; Rack Movement History</h3>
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
              {movements.map((m: any) => (
                <tr key={m.id}>
                  <td className="p-2.5 font-mono text-[11px] text-slate-500">{safeTime(m.created_at || m.createdAt)}</td>
                  <td className="p-2.5 font-bold">{m.product?.name || `#${m.product_id}`}</td>
                  <td className="p-2.5 font-mono">{m.box_number}{m.rack_number ? ` / ${m.rack_number}` : ""}</td>
                  <td className="p-2.5 uppercase text-[10px] font-bold">{String(m.type || "").replace(/_/g, " ")}</td>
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
