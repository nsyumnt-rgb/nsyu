import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { listSales } from "../api/sales";
import { listOutstandingBalances } from "../api/ledger";
import { listProducts } from "../api/products";
import { listCustomers } from "../api/customers";
import { listCategories } from "../api/categories";
import { getOrders, type OrderRecord } from "../api/orders";
import { resolveAssetUrl } from "../api/client";
import type { Category, Customer } from "../types";
import { DeltaPill, EmptyState, Icon, SuiteKpiCard } from "../components/ui";

/* ───────────────────────── period helpers ───────────────────────── */

type Period = "today" | "week" | "month" | "all";
const PERIOD_LABEL: Record<Period, string> = {
  today: "Today",
  week: "Last 7 Days",
  month: "Last 30 Days",
  all: "All Time",
};

interface Range {
  from?: Date;
  to?: Date;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function rangesFor(period: Period): { cur: Range; prev: Range | null } {
  if (period === "all") return { cur: {}, prev: null };
  const today = startOfDay(new Date());
  const days = period === "today" ? 1 : period === "week" ? 7 : 30;
  const from = addDays(today, -(days - 1));
  const to = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
  const prevTo = new Date(from.getTime() - 1);
  const prevFrom = addDays(from, -days);
  return { cur: { from, to }, prev: { from: prevFrom, to: prevTo } };
}

function chartWindow(period: Period): { range: Range; buckets: { key: string; label: string }[]; monthly: boolean } {
  const today = startOfDay(new Date());
  if (period === "all") {
    const buckets = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(today.getFullYear(), today.getMonth() - (11 - i), 1);
      return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString("en-IN", { month: "short" }) };
    });
    return { range: { from: new Date(today.getFullYear(), today.getMonth() - 11, 1), to: new Date() }, buckets, monthly: true };
  }
  const days = period === "month" ? 30 : 7;
  const buckets = Array.from({ length: days }, (_, i) => {
    const d = addDays(today, -(days - 1 - i));
    return {
      key: `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
      label: days === 7
        ? d.toLocaleDateString("en-IN", { weekday: "short" })
        : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
    };
  });
  return { range: { from: addDays(today, -(days - 1)), to: new Date() }, buckets, monthly: false };
}

const iso = (d?: Date) => (d ? d.toISOString() : undefined);
const inr = (n: number) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const saleValue = (s: any) => (s.status === "cancelled" ? 0 : Number(s.total_amount) || 0);
const sum = (rows: any[], f: (r: any) => number) => rows.reduce((a, r) => a + f(r), 0);

function compactAxisAmount(n: number): string {
  if (n >= 100000) return `${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)}L`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(Math.round(n));
}

function formatRelativeTime(raw?: string | null): string {
  if (!raw) return "Recently";
  const ts = new Date(raw).getTime();
  if (!Number.isFinite(ts)) return "Recently";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin} min${diffMin === 1 ? "" : "s"} ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr${diffHr === 1 ? "" : "s"} ago`;
  return new Date(raw).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

const DONUT_COLORS = ["#2563EB", "#10B981", "#7C3AED", "#F59E0B"];

/* ───────────────────────── page ───────────────────────── */

export default function Dashboard() {
  const navigate = useNavigate();
  const shopId = useAuthStore((s) => s.shopId);

  const [period, setPeriod] = useState<Period>("week");
  const [loading, setLoading] = useState(true);
  const [kpi, setKpi] = useState({ sales: 0, prevSales: 0, orders: 0, prevOrders: 0, productsCount: 0 });
  const [hasPrev, setHasPrev] = useState(true);
  const [chartSales, setChartSales] = useState<any[]>([]);
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [dues, setDues] = useState<{ total: number; count: number; denied: boolean }>({
    total: 0,
    count: 0,
    denied: false,
  });
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);

  const chart = useMemo(() => chartWindow(period), [period]);

  const load = useCallback(async () => {
    setLoading(true);
    const { cur, prev } = rangesFor(period);
    const empty = { data: { data: [] as any[] } };
    const salesQ = (r: Range) =>
      listSales({ from: iso(r.from), to: iso(r.to), limit: 1000, allShops: true } as any).catch(() => empty);
    const ordersQ = (r: Range) =>
      getOrders({ startDate: iso(r.from), endDate: iso(r.to) }).catch(() => empty);

    const [s, ps, o, po, cs, out, prod, allOrders, custRes, catRes, latestSalesRes] = await Promise.all([
      salesQ(cur),
      prev ? salesQ(prev) : Promise.resolve(empty),
      ordersQ(cur),
      prev ? ordersQ(prev) : Promise.resolve(empty),
      salesQ(chart.range),
      listOutstandingBalances().catch((e) => ({ denied: e?.response?.status === 403 }) as any),
      listProducts({ shopId: shopId || undefined } as any).catch(() => empty),
      getOrders().catch(() => empty),
      listCustomers().catch(() => empty),
      listCategories().catch(() => empty),
      listSales({ limit: 10, shopId: shopId || undefined } as any).catch(() => empty),
    ]);

    const arr = (r: any) => (Array.isArray(r?.data?.data) ? r.data.data : []);
    setKpi({
      sales: sum(arr(s), saleValue),
      prevSales: sum(arr(ps), saleValue),
      orders: arr(o).length,
      prevOrders: arr(po).length,
      productsCount: arr(prod).length,
    });
    setHasPrev(Boolean(prev));
    setChartSales(arr(cs));
    setRecentSales(arr(latestSalesRes));
    setCustomers(arr(custRes));
    setCategories(arr(catRes));
    setProducts(arr(prod));
    setOrders(arr(allOrders));

    if ((out as any)?.denied) {
      setDues({ total: 0, count: 0, denied: true });
    } else {
      const custList = arr(out);
      const dueRows = custList.filter((c: any) => Number(c.current_balance || 0) > 0);
      const totalRec = dueRows.reduce((acc: number, c: any) => acc + Number(c.current_balance || 0), 0);
      setDues({ total: totalRec, count: dueRows.length, denied: false });
    }
    setLoading(false);
  }, [period, chart.range, shopId]);

  useEffect(() => {
    load();
  }, [load]);

  // Bucket daily / monthly sales for smooth area chart
  const series = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of chartSales) {
      const raw = r.invoice_date || r.sale_date || r.createdAt || r.created_at;
      if (!raw) continue;
      const d = new Date(raw);
      const k = chart.monthly
        ? `${d.getFullYear()}-${d.getMonth()}`
        : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      map.set(k, (map.get(k) || 0) + saleValue(r));
    }
    return chart.buckets.map((b) => ({ label: b.label, sales: map.get(b.key) || 0 }));
  }, [chartSales, chart]);

  // Low stock check
  const lowStockCount = useMemo(() => {
    return products.filter((p) => {
      const s = (p.productStockEntries || p.stocks || [])[0];
      const stock = Number(s?.current_stock ?? p.current_stock ?? p.stock ?? 0);
      const min = Number(p.min_stock ?? 5);
      return stock <= min;
    }).length;
  }, [products]);

  // Top Categories Donut breakdown
  const topCategorySlices = useMemo(() => {
    const sorted = [...categories]
      .map((c) => ({
        id: c.id,
        name: c.name,
        count: Number(c.product_count || 0),
      }))
      .sort((a, b) => b.count - a.count);

    const totalProdCount = sorted.reduce((acc, c) => acc + c.count, 0);
    if (sorted.length === 0) return [];

    // If products aren't assigned counts yet, split evenly across top 4 active categories cleanly
    if (totalProdCount === 0) {
      const top4 = sorted.slice(0, 4);
      const pct = Math.round(100 / top4.length);
      return top4.map((c, idx) => ({
        name: c.name,
        pct: idx === 0 ? 100 - pct * (top4.length - 1) : pct,
        count: 0,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
      }));
    }

    const nonZero = sorted.filter((c) => c.count > 0);
    const top3 = nonZero.slice(0, 3);
    const restCount = nonZero.slice(3).reduce((acc, c) => acc + c.count, 0);
    const combined = restCount > 0 ? [...top3, { id: -1, name: "Others", count: restCount }] : top3;
    return combined.map((c, idx) => ({
      name: c.name,
      count: c.count,
      pct: Math.round((c.count / totalProdCount) * 100),
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    }));
  }, [categories]);

  // Top 4 categories for Categories & Subcategories Overview strip
  const overviewCategories = useMemo(() => {
    return [...categories]
      .sort((a, b) => (b.subcategories?.length || 0) - (a.subcategories?.length || 0) || (b.product_count || 0) - (a.product_count || 0))
      .slice(0, 4);
  }, [categories]);

  // Unified real Recent Activity feed (Orders + Paid/Unpaid Bills + New Customers + New Products)
  const recentActivity = useMemo(() => {
    type ActivityItem = {
      key: string;
      kind: "order" | "bill" | "customer" | "product";
      title: string;
      time: string;
      ts: number;
      amount?: number;
      link: string;
    };
    const items: ActivityItem[] = [];

    for (const o of orders.slice(0, 6)) {
      const dt = o.order_date || o.created_at;
      items.push({
        key: `ord-${o.id}`,
        kind: "order",
        title: `New Order #${o.order_number}`,
        time: formatRelativeTime(dt),
        ts: dt ? new Date(dt).getTime() : 0,
        amount: Number(o.total_amount || 0),
        link: "/app/bills-orders?type=orders",
      });
    }

    for (const s of recentSales.slice(0, 6)) {
      const dt = s.invoice_date || s.created_at;
      const payLabel = s.payment_status === "PAID" || s.status === "paid" ? "Paid" : "Bill";
      items.push({
        key: `sale-${s.id}`,
        kind: "bill",
        title: `Bill #${s.invoice_number} ${payLabel}`,
        time: formatRelativeTime(dt),
        ts: dt ? new Date(dt).getTime() : 0,
        amount: Number(s.total_amount || 0),
        link: `/app/sales/${s.id}`,
      });
    }

    for (const c of customers.slice(0, 4)) {
      const dt = (c as any).created_at;
      items.push({
        key: `cust-${c.id}`,
        kind: "customer",
        title: `Customer: ${c.name}`,
        time: formatRelativeTime(dt),
        ts: dt ? new Date(dt).getTime() : 0,
        link: `/app/customers/${c.id}`,
      });
    }

    for (const p of products.slice(0, 3)) {
      const dt = (p as any).created_at;
      if (dt) {
        items.push({
          key: `prod-${p.id}`,
          kind: "product",
          title: `Product Added: ${p.name}`,
          time: formatRelativeTime(dt),
          ts: new Date(dt).getTime(),
          link: "/app/products",
        });
      }
    }

    return items.sort((a, b) => b.ts - a.ts).slice(0, 5);
  }, [orders, recentSales, customers, products]);

  return (
    <div className="space-y-4 pb-8">
      {/* Executive Greeting Header Bar (Soft Mint-Teal Glow) */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-50/80 via-teal-50/35 to-white border border-emerald-100/90 px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[21px] sm:text-[23px] font-extrabold text-[#0B1E36] tracking-tight leading-tight">
            Dashboard
          </h1>
          <p className="text-xs sm:text-[13px] text-slate-500 font-medium mt-0.5">
            Welcome back! Here&apos;s what&apos;s happening with your store today.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-1.5 shadow-2xs">
            <Icon name="calendar" className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as Period)}
              aria-label="Dashboard period"
              className="text-xs font-bold text-[#0B1E36] bg-transparent outline-none cursor-pointer pr-1"
            >
              {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
                <option key={p} value={p}>{PERIOD_LABEL[p]}</option>
              ))}
            </select>
          </div>
          <Link
            to="/app/billing"
            className="px-3.5 py-2 rounded-xl bg-[#0D8A58] hover:bg-[#0A7047] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition"
          >
            <Icon name="plus" className="w-3.5 h-3.5" />
            <span>POS Billing</span>
          </Link>
        </div>
      </div>

      {/* 4 Sparkline Pastel KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <SuiteKpiCard
          tone="emerald"
          icon="cart"
          label="Total Orders"
          value={loading ? "—" : kpi.orders.toLocaleString("en-IN")}
          hint={<DeltaPill cur={kpi.orders} prev={kpi.prevOrders} hasPrev={hasPrev} />}
          loading={loading}
          onClick={() => navigate("/app/bills-orders?type=orders")}
        />
        <SuiteKpiCard
          tone="blue"
          icon="rupee"
          label="Total Sales"
          value={loading ? "—" : inr(kpi.sales)}
          hint={<DeltaPill cur={kpi.sales} prev={kpi.prevSales} hasPrev={hasPrev} />}
          loading={loading}
          onClick={() => navigate("/app/bills-orders?type=bills")}
        />
        <SuiteKpiCard
          tone="violet"
          icon="users"
          label="Total Customers"
          value={loading ? "—" : customers.length.toLocaleString("en-IN")}
          hint={
            <span className="text-slate-600">
              {dues.denied
                ? "Customer directory"
                : dues.count > 0
                ? `${dues.count} khata due · ${inr(dues.total)}`
                : "All dues settled"}
            </span>
          }
          loading={loading}
          onClick={() => navigate("/app/customers")}
        />
        <SuiteKpiCard
          tone="amber"
          icon="box"
          label="Total Products"
          value={loading ? "—" : products.length.toLocaleString("en-IN")}
          hint={
            <span className={lowStockCount > 0 ? "text-amber-700" : "text-emerald-700"}>
              {lowStockCount > 0 ? `${lowStockCount} low stock alert` : "All stock healthy"}
            </span>
          }
          loading={loading}
          onClick={() => navigate("/app/products")}
        />
      </div>

      {/* Middle Row: Sales Overview (Area Chart) + Top Categories (Donut Chart) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-emerald-50 text-[#0D8A58] flex items-center justify-center">
                <Icon name="trend" className="w-4 h-4" />
              </span>
              <h2 className="text-[15px] font-bold text-[#0B1E36]">Sales Overview</h2>
            </div>

            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as Period)}
              aria-label="Sales overview range"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none cursor-pointer"
            >
              <option value="week">Last 7 Days</option>
              <option value="month">Last 30 Days</option>
              <option value="all">All Time</option>
            </select>
          </div>

          <AreaSalesChart data={series} loading={loading} />
        </section>

        <section className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center text-sm">
                🏆
              </span>
              <h2 className="text-[15px] font-bold text-[#0B1E36]">Top Categories</h2>
            </div>
            <Link to="/app/products?tab=categories" className="text-xs font-bold text-[#0D8A58] hover:underline">
              View All →
            </Link>
          </div>

          {loading ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">Loading categories…</div>
          ) : topCategorySlices.length === 0 ? (
            <EmptyState compact icon="layers" title="No categories yet" text="Create categories to see catalog distribution." />
          ) : (
            <TopCategoriesDonut slices={topCategorySlices} />
          )}
        </section>
      </div>

      {/* Bottom Row: Categories & Subcategories Overview + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-slate-100 text-[#0B1E36] flex items-center justify-center">
                <Icon name="box" className="w-4 h-4" />
              </span>
              <h2 className="text-[15px] font-bold text-[#0B1E36]">Categories &amp; Subcategories Overview</h2>
            </div>
            <Link to="/app/products?tab=categories" className="text-xs font-bold text-[#0D8A58] hover:underline">
              View All →
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-36 rounded-2xl bg-slate-50 border border-slate-100 animate-pulse" />
              ))}
            </div>
          ) : overviewCategories.length === 0 ? (
            <EmptyState
              compact
              icon="layers"
              title="No categories configured"
              text="Add categories and subcategories to display them here."
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {overviewCategories.map((c) => {
                const img = resolveAssetUrl(c.image_url);
                const subCount = c.subcategories?.length || 0;
                return (
                  <Link
                    key={c.id}
                    to="/app/products?tab=categories"
                    className="group rounded-2xl border border-slate-200/80 bg-white hover:border-emerald-300 hover:shadow-sm p-3.5 flex flex-col items-center text-center transition"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center overflow-hidden mb-2.5">
                      {img ? (
                        <img
                          loading="lazy"
                          decoding="async"
                          src={img}
                          alt={c.name}
                          className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <span className="text-3xl">{c.icon || "📦"}</span>
                      )}
                    </div>
                    <div className="font-bold text-[#0B1E36] text-[13px] truncate w-full">{c.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      ({subCount} {subCount === 1 ? "Subcategory" : "Subcategories"})
                    </div>
                    <span
                      className={`mt-2 inline-block px-3 py-0.5 rounded-full text-[11px] font-bold ${
                        c.status === "active"
                          ? "bg-emerald-50 text-[#0D8A58]"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {c.status === "active" ? "Active" : "Inactive"}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-slate-100 text-[#0B1E36] flex items-center justify-center">
                <Icon name="zap" className="w-4 h-4" />
              </span>
              <h2 className="text-[15px] font-bold text-[#0B1E36]">Recent Activity</h2>
            </div>
            <Link to="/app/bills-orders" className="text-xs font-bold text-[#0D8A58] hover:underline">
              View All →
            </Link>
          </div>

          {loading ? (
            <div className="space-y-3 py-2">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-9 rounded-xl bg-slate-50 animate-pulse" />
              ))}
            </div>
          ) : recentActivity.length === 0 ? (
            <EmptyState compact icon="zap" title="No recent activity" text="Orders, bills, and customers will appear here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentActivity.map((act) => {
                const iconCls =
                  act.kind === "order"
                    ? "bg-emerald-50 text-emerald-600"
                    : act.kind === "bill"
                    ? "bg-violet-50 text-violet-600"
                    : act.kind === "customer"
                    ? "bg-sky-50 text-sky-600"
                    : "bg-amber-50 text-amber-600";
                const iconName =
                  act.kind === "order"
                    ? "cart"
                    : act.kind === "bill"
                    ? "receipt"
                    : act.kind === "customer"
                    ? "users"
                    : "box";
                return (
                  <li key={act.key}>
                    <Link
                      to={act.link}
                      className="py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50/70 -mx-2 px-2 rounded-xl transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${iconCls}`}>
                          <Icon name={iconName} className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0B1E36] truncate">{act.title}</div>
                          <div className="text-[11px] text-slate-400">{act.time}</div>
                        </div>
                      </div>
                      {act.amount !== undefined && (
                        <span className="text-xs font-extrabold text-[#0B1E36] tabular shrink-0">
                          {inr(act.amount)}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/* ───────────────────────── Smooth Area Line Chart ───────────────────────── */

function AreaSalesChart({ data, loading }: { data: { label: string; sales: number }[]; loading: boolean }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (loading) {
    return <div className="h-[215px] flex items-center justify-center text-xs text-slate-400">Loading chart…</div>;
  }

  const maxVal = Math.max(100, ...data.map((d) => d.sales));
  const ceilMax = maxVal <= 100 ? 1000 : Math.ceil(maxVal * 1.18);

  // Peak index defaults as highlighted tooltip when not hovering
  let peakIdx = 0;
  for (let i = 1; i < data.length; i++) {
    if (data[i].sales >= data[peakIdx].sales) peakIdx = i;
  }
  const activeIdx = hoverIdx !== null ? hoverIdx : peakIdx;

  const W = 680;
  const H = 200;
  const padL = 42;
  const padR = 18;
  const padT = 34;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const pts = data.map((d, i) => {
    const x = data.length === 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW;
    const y = padT + plotH - (d.sales / ceilMax) * plotH;
    return { x, y, ...d };
  });

  // Smooth cubic curve path
  let linePath = "";
  let areaPath = "";
  if (pts.length > 0) {
    linePath = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const cx = (p0.x + p1.x) / 2;
      linePath += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    areaPath = `${linePath} L ${pts[pts.length - 1].x} ${padT + plotH} L ${pts[0].x} ${padT + plotH} Z`;
  }

  const yTicks = [0, 0.33, 0.66, 1].map((t) => ({
    val: ceilMax * t,
    y: padT + plotH - t * plotH,
  }));

  const labelStep = data.length > 14 ? 4 : data.length > 9 ? 2 : 1;
  const activePt = pts[activeIdx];

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[215px] overflow-visible select-none">
        <defs>
          <linearGradient id="dashSalesAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal dashed/subtle grid lines & Y-axis labels */}
        {yTicks.map((t, idx) => (
          <g key={idx}>
            <line
              x1={padL}
              y1={t.y}
              x2={W - padR}
              y2={t.y}
              stroke="#F1F5F9"
              strokeWidth="1"
            />
            <text
              x={padL - 8}
              y={t.y + 3}
              textAnchor="end"
              className="fill-slate-400 text-[10px] font-semibold"
            >
              {compactAxisAmount(t.val)}
            </text>
          </g>
        ))}

        {/* Shaded area + emerald line */}
        {pts.length > 1 && <path d={areaPath} fill="url(#dashSalesAreaGrad)" />}
        {pts.length > 1 && (
          <path d={linePath} fill="none" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />
        )}

        {/* Data points & X-axis labels */}
        {pts.map((p, i) => {
          const isAct = i === activeIdx;
          return (
            <g
              key={i}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect x={p.x - 16} y={padT - 10} width={32} height={plotH + 20} fill="transparent" />
              <circle
                cx={p.x}
                cy={p.y}
                r={isAct ? 5.5 : 3.5}
                fill={isAct ? "#059669" : "#10B981"}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              {i % labelStep === 0 && (
                <text
                  x={p.x}
                  y={H - 6}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10.5px] font-semibold"
                >
                  {p.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Floating green tooltip pill above active/peak point */}
        {activePt && (
          <g transform={`translate(${Math.min(Math.max(activePt.x, padL + 42), W - padR - 42)}, ${Math.max(8, activePt.y - 26)})`}>
            <rect x="-42" y="-12" width="84" height="22" rx="7" fill="#0D8A58" />
            <text x="0" y="3" textAnchor="middle" className="fill-white text-[10.5px] font-extrabold">
              {inr(activePt.sales)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

/* ───────────────────────── Top Categories Donut Chart ───────────────────────── */

function TopCategoriesDonut({
  slices,
}: {
  slices: Array<{ name: string; pct: number; count: number; color: string }>;
}) {
  const top = slices[0];
  const r = 42;
  const circ = 2 * Math.PI * r;
  let accPct = 0;

  return (
    <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-4 py-1">
      <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
          <circle cx="55" cy="55" r={r} fill="none" stroke="#F1F5F9" strokeWidth="14" />
          {slices.map((s) => {
            const segLen = (Math.max(0, s.pct) / 100) * circ;
            const dashOffset = -(accPct / 100) * circ;
            accPct += s.pct;
            return (
              <circle
                key={s.name}
                cx="55"
                cy="55"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth="14"
                strokeDasharray={`${segLen} ${circ}`}
                strokeDashoffset={dashOffset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="text-[19px] font-extrabold text-[#0B1E36] leading-none tabular">{top?.pct ?? 0}%</span>
          <span className="text-[10px] font-semibold text-slate-500 truncate max-w-[66px] mt-0.5">
            {top?.name || ""}
          </span>
        </div>
      </div>

      <ul className="flex-1 w-full space-y-2.5 text-xs">
        {slices.map((s) => (
          <li key={s.name} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
              <span className="font-semibold text-slate-700 truncate">{s.name}</span>
            </span>
            <span className="font-bold text-[#0B1E36] tabular shrink-0">{s.pct}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
