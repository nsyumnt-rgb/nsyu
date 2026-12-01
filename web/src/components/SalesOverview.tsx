import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getSalesReport } from "../api/reports";

/**
 * Sale Reports overview (top of Reports → Sales): KPI cards compared with the
 * previous period of the same length, a sales line chart (this period vs
 * previous), sales by product category and the most recent bills.
 * Everything is worked out from the real bills the reports API returns.
 */

interface Props {
  /** Current period, YYYY-MM-DD (inclusive). */
  from?: string;
  to?: string;
  shopId?: number;
  /** Data the Reports page already loaded for the current period. */
  current: any;
}

const GREEN = "#16a34a";
const DONUT_COLORS = ["#16a34a", "#2563eb", "#f59e0b", "#9333ea", "#94a3b8"];
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function rupee(n: number, digits = 0) {
  return "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function compact(n: number) {
  const v = Math.abs(n);
  if (v >= 10000000) return "₹" + (n / 10000000).toFixed(1).replace(/\.0$/, "") + "Cr";
  if (v >= 100000) return "₹" + (n / 100000).toFixed(1).replace(/\.0$/, "") + "L";
  if (v >= 1000) return "₹" + (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return "₹" + Math.round(n);
}

function localDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseDay(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface Bill {
  id: number;
  number: string;
  date: Date;
  customer: string;
  customerId: number | null;
  items: number;
  total: number;
  paid: number;
  due: number;
  payStatus: string;
  status: string;
  byCategory: Record<string, number>;
}

function toBills(data: any): Bill[] {
  return (data?.sales || [])
    .filter((s: any) => s.status !== "cancelled")
    .map((s: any) => {
      const byCategory: Record<string, number> = {};
      let items = 0;
      for (const it of s.items || []) {
        const qty = Number(it.quantity || 0);
        const sold = Math.max(0, qty - Number(it.returned_quantity || 0));
        items += sold;
        if (sold <= 0) continue;
        const value = (Number(it.total_amount || 0) / Math.max(1, qty)) * sold;
        const cat = String(it.product?.category?.name || "").trim() || "Others";
        byCategory[cat] = (byCategory[cat] || 0) + value;
      }
      return {
        id: Number(s.id),
        number: s.invoice_number || `#${s.id}`,
        date: new Date(s.invoice_date),
        customer: s.customer?.name || "Walk-in customer",
        customerId: s.customer_id ?? s.customer?.id ?? null,
        items,
        total: Number(s.total_amount || 0),
        paid: Number(s.paid_amount || 0),
        due: Number(s.due_amount || 0),
        payStatus: String(s.payment_status || "").toUpperCase(),
        status: String(s.status || ""),
        byCategory,
      } as Bill;
    });
}

const sum = (bills: Bill[]) => bills.reduce((a, b) => a + b.total, 0);
const customers = (bills: Bill[]) => new Set(bills.filter((b) => b.customerId != null).map((b) => b.customerId)).size;
const avg = (bills: Bill[]) => (bills.length ? sum(bills) / bills.length : 0);

function payLabel(b: Bill) {
  if (b.payStatus === "PAID") return "Paid";
  if (b.payStatus === "PARTIAL") return "Partial";
  if (b.payStatus === "UNPAID") return "Unpaid";
  return b.due <= 0.005 ? "Paid" : b.paid > 0 ? "Partial" : "Unpaid";
}

function statusLabel(b: Bill) {
  if (b.status.includes("return")) return b.status === "returned" ? "Returned" : "Part returned";
  return b.due <= 0.005 ? "Completed" : "Pending";
}

function Chip({ text }: { text: string }) {
  const cls =
    text === "Paid" || text === "Completed"
      ? "bg-green-100 text-green-700"
      : text === "Partial" || text === "Pending" || text === "Part returned"
      ? "bg-amber-100 text-amber-700"
      : "bg-rose-100 text-rose-700";
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${cls}`}>
      {text === "Paid" && <span aria-hidden>✓</span>}
      {text}
    </span>
  );
}

export default function SalesOverview({ from, to, shopId, current }: Props) {
  const [previous, setPrevious] = useState<any>(null);
  const [prevLoading, setPrevLoading] = useState(false);

  const now = useMemo(() => toBills(current), [current]);

  // Period [start, end] as local days; previous period has the same length.
  const period = useMemo(() => {
    const end = to ? parseDay(to) : localDay(new Date());
    let start = from ? parseDay(from) : null;
    if (!start) {
      const first = now.reduce<Date | null>((m, b) => (!m || b.date < m ? b.date : m), null);
      start = first ? localDay(first) : end;
    }
    if (start > end) start = end;
    const days = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
    const prevEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1);
    const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() - (days - 1));
    return { start, end, days, prevStart, prevEnd, hasPrev: !!from };
  }, [from, to, now]);

  useEffect(() => {
    if (!period.hasPrev) {
      setPrevious(null);
      return;
    }
    let alive = true;
    setPrevLoading(true);
    getSalesReport({ from: ymd(period.prevStart), to: ymd(period.prevEnd), shopId })
      .then((res) => alive && setPrevious(res.data?.data ?? null))
      .catch(() => alive && setPrevious(null))
      .finally(() => alive && setPrevLoading(false));
    return () => {
      alive = false;
    };
  }, [period.prevStart.getTime(), period.prevEnd.getTime(), period.hasPrev, shopId]);

  const prev = useMemo(() => toBills(previous), [previous]);

  // Line chart buckets: daily up to ~2 months, monthly beyond that.
  const chart = useMemo(() => {
    const monthly = period.days > 62;
    const labels: string[] = [];
    const cur: number[] = [];
    const old: number[] = [];
    if (!monthly) {
      for (let i = 0; i < period.days; i++) {
        const d = new Date(period.start.getFullYear(), period.start.getMonth(), period.start.getDate() + i);
        labels.push(period.days <= 1 ? "Today" : `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]}`);
        cur.push(0);
        old.push(0);
      }
      const idx = (d: Date, base: Date) => Math.round((localDay(d).getTime() - base.getTime()) / DAY_MS);
      for (const b of now) {
        const i = idx(b.date, period.start);
        if (i >= 0 && i < cur.length) cur[i] += b.total;
      }
      for (const b of prev) {
        const i = idx(b.date, period.prevStart);
        if (i >= 0 && i < old.length) old[i] += b.total;
      }
    } else {
      const months = (period.end.getFullYear() - period.start.getFullYear()) * 12 + period.end.getMonth() - period.start.getMonth() + 1;
      for (let i = 0; i < months; i++) {
        const d = new Date(period.start.getFullYear(), period.start.getMonth() + i, 1);
        labels.push(`${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`);
        cur.push(0);
        old.push(0);
      }
      const midx = (d: Date, base: Date) => (d.getFullYear() - base.getFullYear()) * 12 + d.getMonth() - base.getMonth();
      for (const b of now) {
        const i = midx(b.date, period.start);
        if (i >= 0 && i < cur.length) cur[i] += b.total;
      }
      for (const b of prev) {
        const i = midx(b.date, period.prevStart);
        if (i >= 0 && i < old.length) old[i] += b.total;
      }
    }
    return { labels, cur, old };
  }, [now, prev, period]);

  const categories = useMemo(() => {
    const m: Record<string, number> = {};
    for (const b of now) for (const [k, v] of Object.entries(b.byCategory)) m[k] = (m[k] || 0) + v;
    const list = Object.entries(m)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]);
    if (list.length <= 5) return list;
    const rest = list.slice(4).reduce((s, [, v]) => s + v, 0);
    return [...list.slice(0, 4), ["Others", rest] as [string, number]];
  }, [now]);

  const recent = useMemo(() => [...now].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5), [now]);

  const kpis = [
    { label: "Total Sales", value: rupee(sum(now)), cur: sum(now), old: sum(prev), icon: "🛒", fg: "text-green-600", bg: "bg-green-100" },
    { label: "Total Bills", value: String(now.length), cur: now.length, old: prev.length, icon: "🧾", fg: "text-blue-600", bg: "bg-blue-100" },
    { label: "Total Customers", value: String(customers(now)), cur: customers(now), old: customers(prev), icon: "👥", fg: "text-orange-600", bg: "bg-orange-100" },
    { label: "Average Bill Value", value: rupee(avg(now)), cur: avg(now), old: avg(prev), icon: "₹", fg: "text-purple-600", bg: "bg-purple-100" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full ${k.bg} ${k.fg} flex items-center justify-center text-lg font-black shrink-0`}>
                {k.icon}
              </div>
              <div className="min-w-0">
                <div className="text-[11.5px] sm:text-xs font-semibold text-slate-500 truncate">{k.label}</div>
                <div className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight truncate">{k.value}</div>
              </div>
            </div>
            <Change cur={k.cur} old={k.old} hasPrev={period.hasPrev} loading={prevLoading} />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
            <h3 className="text-sm sm:text-base font-black text-slate-900">Sales Overview</h3>
            <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: GREEN }} /> This period
              </span>
              {period.hasPrev && (
                <span className="flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-dashed border-slate-400" /> Previous period
                </span>
              )}
            </div>
          </div>
          <LineChart labels={chart.labels} cur={chart.cur} old={period.hasPrev ? chart.old : null} />
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <h3 className="text-sm sm:text-base font-black text-slate-900 mb-3">Sales by Category</h3>
          <Donut slices={categories} />
        </div>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3">
          <h3 className="text-sm sm:text-base font-black text-slate-900">Recent Sales</h3>
          <Link to="/app/sales" className="text-xs font-bold text-green-700 hover:text-green-800 px-3 py-1.5 rounded-lg border border-green-200 hover:bg-green-50">
            View All
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="px-5 pb-6 pt-2 text-xs text-slate-500">No sales in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-[13px] min-w-[720px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-left">
                  {["Date", "Bill No", "Customer", "Items", "Total", "Payment Status", "Status"].map((h) => (
                    <th key={h} className={`px-4 py-2.5 font-bold ${h === "Items" || h === "Total" ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recent.map((b) => (
                  <tr key={b.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {String(b.date.getDate()).padStart(2, "0")} {MONTHS[b.date.getMonth()]} {b.date.getFullYear()}
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      <Link to={`/app/sales/${b.id}`} className="text-blue-600 hover:underline">
                        {b.number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-800 font-medium">{b.customer}</td>
                    <td className="px-4 py-3 text-right text-slate-600">{b.items}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">{rupee(b.total, 2)}</td>
                    <td className="px-4 py-3">
                      <Chip text={payLabel(b)} />
                    </td>
                    <td className="px-4 py-3">
                      <Chip text={statusLabel(b)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Change({ cur, old, hasPrev, loading }: { cur: number; old: number; hasPrev: boolean; loading: boolean }) {
  if (!hasPrev) return <div className="mt-2 text-[11px] text-slate-400">Pick a date range to compare</div>;
  if (loading) return <div className="mt-2 text-[11px] text-slate-400">Comparing…</div>;
  if (old <= 0) {
    return <div className="mt-2 text-[11px] font-semibold text-slate-500">{cur > 0 ? "New this period" : "No sales yet"}</div>;
  }
  const pct = ((cur - old) / old) * 100;
  const up = pct >= 0;
  return (
    <div className="mt-2 text-[11px] font-semibold flex items-center gap-1 flex-wrap">
      <span className={up ? "text-green-600" : "text-rose-600"}>
        {up ? "↑" : "↓"} {Math.abs(pct).toFixed(1)}%
      </span>
      <span className="text-slate-400 font-medium">vs previous period</span>
    </div>
  );
}

function LineChart({ labels, cur, old }: { labels: string[]; cur: number[]; old: number[] | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 240;
  const L = 52;
  const R = 12;
  const T = 12;
  const B = 28;
  const n = labels.length;
  const maxV = Math.max(1, ...cur, ...(old || []));
  const step = niceStep(maxV / 4);
  const top = Math.max(step, Math.ceil(maxV / step) * step);
  const x = (i: number) => (n <= 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${path(cur)} L${x(n - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.max(1, Math.ceil(n / 7));

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = n <= 1 ? 0 : Math.round(((px - L) / (W - L - R)) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="salesArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.22" />
            <stop offset="100%" stopColor={GREEN} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeDasharray={t ? "3 4" : undefined} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="10.5" fill="#94a3b8">
              {compact(t)}
            </text>
          </g>
        ))}
        {labels.map((l, i) =>
          i % labelEvery === 0 && (i === n - 1 || n - 1 - i >= labelEvery / 2) || i === n - 1 ? (
            <text key={i} x={x(i)} y={H - 8} textAnchor={n > 1 && i === n - 1 ? "end" : n > 1 && i === 0 ? "start" : "middle"} fontSize="10.5" fill="#94a3b8">
              {l}
            </text>
          ) : null
        )}
        <path d={area} fill="url(#salesArea)" />
        {old && <path d={path(old)} fill="none" stroke="#94a3b8" strokeWidth="1.8" strokeDasharray="5 5" />}
        <path d={path(cur)} fill="none" stroke={GREEN} strokeWidth="2.5" strokeLinejoin="round" />
        {n <= 31 && cur.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="2.6" fill="#fff" stroke={GREEN} strokeWidth="1.6" />)}
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#cbd5e1" />
            <circle cx={x(hover)} cy={y(cur[hover])} r="4.5" fill={GREEN} stroke="#fff" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hover != null && (
        <div
          className="absolute top-1 pointer-events-none bg-slate-900 text-white rounded-lg px-2.5 py-1.5 text-[11px] shadow-lg whitespace-nowrap"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${x(hover) / W > 0.6 ? "-105%" : "8px"})` }}
        >
          <div className="font-bold">{labels[hover]}</div>
          <div>This period: {rupee(cur[hover])}</div>
          {old && <div className="text-slate-300">Previous: {rupee(old[hover])}</div>}
        </div>
      )}
    </div>
  );
}

function niceStep(raw: number) {
  if (raw <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

function Donut({ slices }: { slices: [string, number][] }) {
  const total = slices.reduce((s, [, v]) => s + v, 0);
  if (total <= 0) return <p className="text-xs text-slate-500 py-10 text-center">No sales in this period.</p>;
  const R = 70;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="flex flex-col sm:flex-row lg:flex-col items-center gap-5">
      <div className="relative w-44 h-44 shrink-0">
        <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
          <circle cx="90" cy="90" r={R} fill="none" stroke="#f1f5f9" strokeWidth="24" />
          {slices.map(([name, v], i) => {
            const len = (v / total) * C;
            const el = (
              <circle
                key={name}
                cx="90"
                cy="90"
                r={R}
                fill="none"
                stroke={DONUT_COLORS[i % DONUT_COLORS.length]}
                strokeWidth="24"
                strokeDasharray={`${Math.max(0, len - (slices.length > 1 ? 1.5 : 0))} ${C}`}
                strokeDashoffset={-offset}
              >
                <title>{`${name}: ${rupee(v)}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-slate-500 font-semibold">Total Sales</span>
          <span className="text-base font-black text-slate-900">{compact(total)}</span>
        </div>
      </div>
      <ul className="w-full space-y-2.5 min-w-0">
        {slices.map(([name, v], i) => (
          <li key={name} className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
            <span className="flex-1 truncate text-slate-700 font-medium">{name}</span>
            <span className="font-bold text-slate-900 whitespace-nowrap">{rupee(v)}</span>
            <span className="text-slate-400 w-10 text-right">{Math.round((v / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
