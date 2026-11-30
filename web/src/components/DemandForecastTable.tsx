import { useEffect, useMemo, useState } from "react";
import { getDemandForecastApi, type DemandForecastItem } from "../api/reports";
import { useAuthStore } from "../store/authStore";

export default function DemandForecastTable() {
  const shopId = useAuthStore((s) => s.shopId);
  const [items, setItems] = useState<DemandForecastItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "out_of_stock" | "critical" | "warning" | "healthy">("all");

  useEffect(() => {
    setLoading(true);
    getDemandForecastApi(shopId ? { shopId } : undefined)
      .then((res) => {
        const raw = res.data?.data;
        if (Array.isArray(raw)) {
          setItems(raw);
        } else if (raw && Array.isArray((raw as any).forecast)) {
          setItems((raw as any).forecast);
        } else if (Array.isArray((res.data as any)?.forecast)) {
          setItems((res.data as any).forecast);
        } else {
          setItems([]);
        }
      })
      .catch((err) => {
        console.error("Failed to load demand forecast:", err);
        setItems([]);
      })
      .finally(() => setLoading(false));
  }, [shopId]);

  const safeItems = Array.isArray(items) ? items : [];

  const filteredItems = useMemo(() => {
    return safeItems.filter((item) => {
      if (!item) return false;
      if (filter !== "all" && item.urgency !== filter) return false;
      if (search.trim()) {
        const query = search.toLowerCase();
        const pName = (item.productName || (item as any).name || "").toLowerCase();
        const sku = (item.sku || "").toLowerCase();
        const cat = (item.categoryName || "").toLowerCase();
        return pName.includes(query) || sku.includes(query) || cat.includes(query);
      }
      return true;
    });
  }, [safeItems, filter, search]);

  const outOfStockCount = safeItems.filter((i) => i.urgency === "out_of_stock").length;
  const criticalCount = safeItems.filter((i) => i.urgency === "critical").length;
  const warningCount = safeItems.filter((i) => i.urgency === "warning").length;
  const totalReorderQty = safeItems.reduce(
    (sum, i) => sum + Number(i.recommendedReorderQty ?? (i as any).reorderQty ?? 0),
    0
  );

  const urgencyBadge = (urgency: DemandForecastItem["urgency"], days: number) => {
    switch (urgency) {
      case "out_of_stock":
        return <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">Out of Stock</span>;
      case "critical":
        return <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">Critical ({days}d left)</span>;
      case "warning":
        return <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900">Warning ({days}d left)</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">Healthy ({days >= 999 ? "∞" : `${days}d`})</span>;
    }
  };

  return (
    <div className="card p-5 sm:p-6 space-y-4">
      {/* Header & Stats Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold text-base">
            📊
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900">AI Stock Demand Forecast & Reorder Run-out</h3>
            <p className="text-[11px] text-slate-500">
              Predictive stock depletion based on 30-day velocity (Feature 294).
            </p>
          </div>
        </div>

        {/* Quick Badges */}
        <div className="flex items-center gap-2 flex-wrap text-xs">
          {outOfStockCount > 0 && (
            <span className="px-2.5 py-1 bg-rose-100 text-rose-800 rounded-lg font-bold">
              🚫 {outOfStockCount} Out of Stock
            </span>
          )}
          {criticalCount > 0 && (
            <span className="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg font-bold">
              ⚠️ {criticalCount} Depleting &lt;7d
            </span>
          )}
          {warningCount > 0 && (
            <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg font-bold">
              ⏳ {warningCount} Depleting &lt;14d
            </span>
          )}
          <span className="px-2.5 py-1 bg-indigo-50 text-indigo-800 rounded-lg font-bold">
            📦 {totalReorderQty} units to reorder
          </span>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: "all", label: `All (${items.length})` },
              { id: "out_of_stock", label: `Out of Stock (${outOfStockCount})` },
              { id: "critical", label: `Critical <7d (${criticalCount})` },
              { id: "warning", label: `Warning <14d (${warningCount})` },
              { id: "healthy", label: "Healthy" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                filter === tab.id
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Search forecast by product or SKU..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl outline-none focus:border-indigo-600 bg-slate-50 w-full sm:w-64"
        />
      </div>

      {/* Forecast Data Table */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500 font-medium">
          Calculating stock velocities and run-out projections...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400 italic">
          No products match the selected demand filter.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-100 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase tracking-wider text-[10.5px]">
                <th className="py-2.5 px-3">Product / SKU</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Current Stock</th>
                <th className="py-2.5 px-3 text-right">30d Sold</th>
                <th className="py-2.5 px-3 text-right">Daily Velocity</th>
                <th className="py-2.5 px-3 text-center">Run-out Status</th>
                <th className="py-2.5 px-3 text-right">Recommended Reorder</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((item) => {
                const pName = item.productName || (item as any).name || "Unnamed Product";
                const sku = item.sku || "—";
                const catName = item.categoryName || "General";
                const currStock = Number(item.currentStock || 0);
                const minStock = Number((item as any).minStock || 0);
                const sold30 = Number(item.soldLast30Days ?? (item as any).sold30Days ?? 0);
                const velocity = Number(item.dailyVelocity ?? (item as any).averageDailySales ?? 0);
                const daysUntil = Number(item.estimatedDaysUntilStockout ?? (item as any).daysToRunOut ?? 999);
                const reorder = Number(item.recommendedReorderQty ?? (item as any).reorderQty ?? 0);

                return (
                  <tr key={item.productId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-3">
                      <span className="font-bold text-slate-900 block truncate max-w-[220px]">
                        {pName}
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-400">{sku}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 font-medium">{catName}</td>
                    <td className="py-2.5 px-3 text-right font-bold tabular">
                      <span className={currStock <= minStock ? "text-rose-600" : "text-slate-800"}>
                        {currStock}
                      </span>
                      <span className="text-[10px] text-slate-400 block font-normal">
                        Min: {minStock}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-700 tabular">
                      {sold30}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular">
                      {velocity > 0 ? `${velocity.toFixed(1)}/day` : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {urgencyBadge(item.urgency, daysUntil)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {reorder > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-700 font-bold rounded-md font-mono text-[11px]">
                          +{reorder} units
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[11px]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
