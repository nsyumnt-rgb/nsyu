import { useEffect, useState } from "react";
import { getSalesHeatmapApi, type SalesHeatmapData } from "../api/reports";
import { useAuthStore } from "../store/authStore";

export default function SalesHeatmapCard() {
  const shopId = useAuthStore((s) => s.shopId);
  const [data, setData] = useState<SalesHeatmapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredCell, setHoveredCell] = useState<{ day: string; hour: number; count: number } | null>(null);

  useEffect(() => {
    setLoading(true);
    getSalesHeatmapApi(shopId ? { shopId } : undefined)
      .then((res) => {
        if (res.data?.data) {
          setData(res.data.data);
        }
      })
      .catch((err) => console.error("Failed to load sales heatmap:", err))
      .finally(() => setLoading(false));
  }, [shopId]);

  if (loading) {
    return (
      <div className="card p-6 flex items-center justify-center py-12">
        <div className="flex items-center gap-2.5 text-xs text-slate-500 font-medium">
          <span className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
          <span>Generating 24x7 Sales Heatmap...</span>
        </div>
      </div>
    );
  }

  const DEFAULT_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const DEFAULT_HOURS = Array.from({ length: 24 }, (_, i) => i);

  const totalSales = data?.totalSalesCount ?? (data as any)?.totalSalesAnalyzed ?? 0;

  if (!data || !data.matrix || totalSales === 0) {
    return (
      <div className="card p-6 space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-lg">🔥</span>
          <h3 className="font-bold text-sm text-slate-900">Peak Store Hours Heatmap</h3>
        </div>
        <p className="text-xs text-slate-500 italic">
          No sales registered yet to plot peak hourly trends. Completed sales will automatically populate the 24x7 activity heat map.
        </p>
      </div>
    );
  }

  const days = Array.isArray(data.days) && data.days.length ? data.days : DEFAULT_DAYS;
  const hours = Array.isArray(data.hours) && data.hours.length ? data.hours : DEFAULT_HOURS;
  const matrix = Array.isArray(data.matrix) ? data.matrix : [];
  const maxSalesPerHour = Number(data.maxSalesPerHour ?? (data as any).maxCount ?? 1);
  const peakDay = data.peakDay || (data as any).peakTime?.day || "";
  const peakHour = Number(data.peakHour ?? (data as any).peakTime?.hour ?? 0);
  const totalSalesCount = totalSales;

  const getCellColor = (count: number) => {
    if (count === 0) return "bg-slate-100 hover:bg-slate-200";
    const ratio = maxSalesPerHour > 0 ? count / maxSalesPerHour : 0;
    if (ratio < 0.25) return "bg-emerald-200 hover:bg-emerald-300";
    if (ratio < 0.5) return "bg-emerald-400 hover:bg-emerald-500 text-white";
    if (ratio < 0.8) return "bg-emerald-600 hover:bg-emerald-700 text-white";
    return "bg-emerald-800 hover:bg-emerald-900 text-white ring-1 ring-emerald-950";
  };

  const formatHour = (h: number) => {
    if (h === 0) return "12 AM";
    if (h === 12) return "12 PM";
    return h < 12 ? `${h} AM` : `${h - 12} PM`;
  };

  return (
    <div className="card p-5 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold text-base">
            🔥
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900">Peak Sales Activity Heatmap</h3>
            <p className="text-[11px] text-slate-500">
              Hour-by-hour order traffic patterns across the week (Feature 295).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-slate-600">
            Total Bills: <strong className="text-slate-900">{totalSalesCount}</strong>
          </span>
          {peakDay && (
            <span className="px-2.5 py-1 bg-amber-100 text-amber-900 rounded-lg font-bold text-[11px]">
              ⭐ Peak: {peakDay} @ {formatHour(peakHour)}
            </span>
          )}
        </div>
      </div>

      {/* Hover Info Banner */}
      <div className="h-6 flex items-center justify-between text-xs px-1">
        {hoveredCell ? (
          <span className="font-bold text-slate-800 animate-fade-in">
            📍 {hoveredCell.day} at {formatHour(hoveredCell.hour)}:{" "}
            <span className="text-emerald-700 font-extrabold">{hoveredCell.count} orders</span>
          </span>
        ) : (
          <span className="text-[11px] text-slate-400 italic">
            Hover over any cell in the grid to view order density.
          </span>
        )}

        {/* Legend */}
        <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-medium">
          <span>Less</span>
          <span className="w-3 h-3 rounded-xs bg-slate-100 border border-slate-200" />
          <span className="w-3 h-3 rounded-xs bg-emerald-200" />
          <span className="w-3 h-3 rounded-xs bg-emerald-400" />
          <span className="w-3 h-3 rounded-xs bg-emerald-600" />
          <span className="w-3 h-3 rounded-xs bg-emerald-800" />
          <span>Peak</span>
        </div>
      </div>

      {/* Heatmap Grid */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[680px]">
          {/* Hour Labels */}
          <div className="grid grid-cols-[60px_repeat(24,1fr)] gap-1 text-[10px] text-slate-400 text-center font-mono font-semibold mb-1">
            <span />
            {hours.map((h) => (
              <span key={h} className="truncate">
                {h % 3 === 0 ? formatHour(h).replace(" ", "") : ""}
              </span>
            ))}
          </div>

          {/* Day Rows */}
          <div className="space-y-1">
            {days.map((day, dIdx) => (
              <div
                key={day}
                className="grid grid-cols-[60px_repeat(24,1fr)] gap-1 items-center"
              >
                <span className="text-xs font-bold text-slate-600 text-right pr-2 truncate">
                  {day.slice(0, 3)}
                </span>
                {hours.map((h, hIdx) => {
                  const cell = matrix[dIdx]?.[hIdx];
                  const count =
                    typeof cell === "number"
                      ? cell
                      : typeof cell === "object" && cell !== null
                      ? Number((cell as any).count || 0)
                      : 0;
                  return (
                    <div
                      key={h}
                      onMouseEnter={() => setHoveredCell({ day, hour: h, count })}
                      onMouseLeave={() => setHoveredCell(null)}
                      className={`h-6 rounded-xs transition-colors duration-150 cursor-pointer flex items-center justify-center text-[9px] font-bold ${getCellColor(
                        count
                      )}`}
                      title={`${day} @ ${formatHour(h)}: ${count} orders`}
                    >
                      {count > 0 && count === maxSalesPerHour ? "★" : ""}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
