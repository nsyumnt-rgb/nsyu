import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { listSales, updateSale } from "../api/sales";
import { listOutstandingBalances } from "../api/ledger";
import { listProducts } from "../api/products";
import { getOrders, updateOrderStatus, type OrderRecord } from "../api/orders";
import ReferenceLink from "../components/ReferenceLink";
import ProductItemIcon from "../components/ProductItemIcon";
import SalesHeatmapCard from "../components/SalesHeatmapCard";
import DemandForecastTable from "../components/DemandForecastTable";
import ErrorBoundary from "../components/ErrorBoundary";
import { Avatar, DeltaPill, EmptyState, Icon, Meter, Segmented, SuiteKpiCard, Toast } from "../components/ui";

/* ───────────────────────── period helpers ───────────────────────── */

type Period = "today" | "week" | "month" | "all";
const PERIOD_LABEL: Record<Period, string> = { today: "Today", week: "Last 7 days", month: "Last 30 days", all: "All time" };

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

/** Chart window: daily bars for short periods, monthly for "all time". */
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
      label: days === 7 ? d.toLocaleDateString("en-IN", { weekday: "short" }) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
    };
  });
  return { range: { from: addDays(today, -(days - 1)), to: new Date() }, buckets, monthly: false };
}

const iso = (d?: Date) => (d ? d.toISOString() : undefined);
const inr = (n: number) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const saleValue = (s: any) => (s.status === "cancelled" ? 0 : Number(s.total_amount) || 0);
const sum = (rows: any[], f: (r: any) => number) => rows.reduce((a, r) => a + f(r), 0);

/* ───────────────────────── order workflow ───────────────────────── */

const STAGE: Record<string, { label: string; tone: string; next?: { status: string; action: string } }> = {
  pending: { label: "New", tone: "badge-brand", next: { status: "confirmed", action: "Accept" } },
  confirmed: { label: "Accepted", tone: "badge-warn", next: { status: "processing", action: "Pack" } },
  processing: { label: "Packed", tone: "badge-warn", next: { status: "shipped", action: "Dispatch" } },
  shipped: { label: "Out for delivery", tone: "badge-brand", next: { status: "delivered", action: "Mark delivered" } },
  delivered: { label: "Delivered", tone: "badge-active" },
  completed: { label: "Completed", tone: "badge-active" },
  converted_to_bill: { label: "Billed", tone: "badge-active" },
  billed: { label: "Billed", tone: "badge-active" },
  cancelled: { label: "Cancelled", tone: "badge-inactive" },
};
const stageOf = (status: string) => STAGE[status] || STAGE[String(status).toLowerCase()] || { label: status, tone: "badge-inactive" };

/* ───────────────────────── page ───────────────────────── */

export default function Dashboard() {
  const navigate = useNavigate();
  const shopId = useAuthStore((s) => s.shopId);
  const activeShop = useAuthStore((s) => s.activeShop);
  const owner = useAuthStore((s) => s.owner);

  const [period, setPeriod] = useState<Period>("month");
  const [loading, setLoading] = useState(true);
  const [kpi, setKpi] = useState({ sales: 0, prevSales: 0, orders: 0, prevOrders: 0, productsCount: 0 });
  const [hasPrev, setHasPrev] = useState(true);
  const [chartSales, setChartSales] = useState<any[]>([]);
  const [dues, setDues] = useState<{ total: number; top: { id?: number; name: string; amount: number }[]; denied: boolean }>({ total: 0, top: [], denied: false });
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [busyOrder, setBusyOrder] = useState<number | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const chart = useMemo(() => chartWindow(period), [period]);

  const load = useCallback(async () => {
    setLoading(true);
    const { cur, prev } = rangesFor(period);
    const empty = { data: { data: [] as any[] } };
    const salesQ = (r: Range) => listSales({ from: iso(r.from), to: iso(r.to), limit: 1000, allShops: true } as any).catch(() => empty);
    const ordersQ = (r: Range) => getOrders({ startDate: iso(r.from), endDate: iso(r.to) }).catch(() => empty);

    const [s, ps, o, po, cs, out, prod, allOrders] = await Promise.all([
      salesQ(cur),
      prev ? salesQ(prev) : Promise.resolve(empty),
      ordersQ(cur),
      prev ? ordersQ(prev) : Promise.resolve(empty),
      salesQ(chart.range),
      listOutstandingBalances().catch((e) => ({ denied: e?.response?.status === 403 }) as any),
      listProducts({ shopId: shopId || undefined } as any).catch(() => empty),
      getOrders().catch(() => empty),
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

    if ((out as any)?.denied) {
      setDues({ total: 0, top: [], denied: true });
    } else {
      const custList = Array.isArray(out?.data?.data) ? out.data.data : [];
      const list = custList
        .map((c: any) => ({ id: c.id, name: c.name || "Customer", amount: Number(c.current_balance || 0) }))
        .filter((c: any) => c.amount > 0)
        .sort((a: any, b: any) => b.amount - a.amount);
      const totalRec = list.reduce((acc: number, c: any) => acc + c.amount, 0);
      setDues({ total: totalRec, top: list.slice(0, 5), denied: false });
    }
    setProducts(arr(prod));
    setOrders(arr(allOrders));
    setLoading(false);
  }, [period, chart.range, shopId]);

  useEffect(() => {
    load();
  }, [load]);

  const changeOrderStatus = async (order: OrderRecord, nextStatus: string) => {
    const isBilled =
      String(order.status || "").toUpperCase() === "BILLED" ||
      String(order.status || "").toLowerCase() === "converted_to_bill" ||
      Boolean(order.converted_sale_id || order.billed_bill_id);

    setBusyOrder(order.id);
    try {
      if (isBilled) {
        if (nextStatus === "billed") return;
        const saleId = order.converted_sale_id || order.convertedSale?.id;
        if (!saleId) return;
        await updateSale(saleId, { status: nextStatus });
        if (nextStatus === "paid" || nextStatus === "unpaid") {
          await updateOrderStatus(order.id, { payment_status: nextStatus === "paid" ? "Paid" : "Pending" }).catch(() => {});
        }
        setToast({ ok: true, text: `Order ${order.order_number || order.id} updated.` });
        load();
      } else {
        await updateOrderStatus(order.id, { status: nextStatus, ...(nextStatus !== "delivered" ? { force: true } : {}) });
        setToast({ ok: true, text: `Order ${order.order_number || order.id} marked ${nextStatus}.` });
        setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)));
      }
    } catch {
      setToast({ ok: false, text: "Could not update order status." });
    } finally {
      setBusyOrder(null);
    }
  };

  const advanceOrder = async (order: OrderRecord) => {
    const next = stageOf(order.status).next;
    if (!next) return;
    await changeOrderStatus(order, next.status);
  };

  const name = owner?.name;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  // Bucket sales for chart
  const series = useMemo(() => {
    const bucket = (rows: any[], dateField: string, val: (r: any) => number) => {
      const map = new Map<string, number>();
      for (const r of rows) {
        const raw = r[dateField] || r.invoice_date || r.createdAt || r.created_at;
        if (!raw) continue;
        const d = new Date(raw);
        const k = chart.monthly ? `${d.getFullYear()}-${d.getMonth()}` : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        map.set(k, (map.get(k) || 0) + val(r));
      }
      return map;
    };
    const sm = bucket(chartSales, "sale_date", saleValue);
    return chart.buckets.map((b) => ({ label: b.label, sales: sm.get(b.key) || 0 }));
  }, [chartSales, chart]);

  // Low stock products
  const lowStock = useMemo(() => {
    return products
      .map((p) => {
        const s = (p.productStockEntries || [])[0];
        const stock = Number(s?.current_stock ?? p.current_stock ?? p.stock ?? 0);
        const min = Number(p.min_stock ?? 5);
        return { p, stock, min };
      })
      .filter((x) => x.stock <= x.min);
  }, [products]);

  const totals = {
    sales: sum(series, (x) => x.sales),
  };
  const openOrders = orders.filter((o) => stageOf(o.status).next).length;
  const outCount = lowStock.filter((x) => x.stock <= 0).length;
  const maxDue = Math.max(1, ...dues.top.map((d) => d.amount));

  return (
    <div className="space-y-3 pb-8">
      {/* Compact Executive Header + Quick Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#16314F] text-white flex items-center justify-center shadow-xs shrink-0">
            <Icon name="trend" className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] sm:text-[22px] font-extrabold text-[#0B1E36] tracking-tight leading-tight truncate">
                {greet}{name ? `, ${name}` : ""}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {activeShop?.name || "Your Store"}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium truncate">
              {new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
              {" · "}
              {openOrders > 0 ? `${openOrders} open order${openOrders > 1 ? "s" : ""}` : "No pending orders"}
              {lowStock.length > 0 && ` · ${lowStock.length} low stock`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Segmented
            size="sm"
            value={period}
            onChange={setPeriod}
            options={(Object.keys(PERIOD_LABEL) as Period[]).map((p) => ({ key: p, label: PERIOD_LABEL[p] }))}
          />
          <Link to="/app/billing" className="px-3 py-1.5 rounded-xl bg-[#0D8A58] hover:bg-[#0A7047] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition">
            <Icon name="receipt" className="w-3.5 h-3.5" /> New POS Bill
          </Link>
          <Link to="/app/products?add=1" className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1 transition">
            <Icon name="plus" className="w-3.5 h-3.5" /> Product
          </Link>
        </div>
      </div>

      {/* Compact Low-stock alert */}
      {!loading && lowStock.length > 0 && (
        <Link
          to="/app/inventory"
          className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 hover:bg-amber-100/70 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="alert" className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-xs font-bold text-amber-900 truncate">
              {lowStock.length} product{lowStock.length === 1 ? "" : "s"} low on stock
              {outCount > 0 && <span className="text-rose-600"> · {outCount} out of stock</span>}
            </span>
          </div>
          <span className="text-[11.5px] font-bold text-amber-800 shrink-0 inline-flex items-center gap-1">
            Restock in Inventory <Icon name="arrowRight" className="w-3.5 h-3.5" />
          </span>
        </Link>
      )}

      {/* 4 Executive Pastel KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <SuiteKpiCard
          tone="blue"
          icon="trend"
          label={`Sales (${PERIOD_LABEL[period]})`}
          value={loading ? "—" : inr(kpi.sales)}
          hint={<DeltaPill cur={kpi.sales} prev={kpi.prevSales} hasPrev={hasPrev} />}
          loading={loading}
          onClick={() => navigate("/app/bills-orders?type=bills")}
        />
        <SuiteKpiCard
          tone="emerald"
          icon="cart"
          label={`Orders (${PERIOD_LABEL[period]})`}
          value={loading ? "—" : kpi.orders.toLocaleString("en-IN")}
          hint={<DeltaPill cur={kpi.orders} prev={kpi.prevOrders} hasPrev={hasPrev} />}
          loading={loading}
          onClick={() => navigate("/app/bills-orders?type=orders")}
        />
        <SuiteKpiCard
          tone="violet"
          icon="layers"
          label="Catalog Products"
          value={loading ? "—" : String(kpi.productsCount)}
          hint={<span className="text-slate-500">{lowStock.length} low stock · {outCount} out</span>}
          loading={loading}
          onClick={() => navigate("/app/products")}
        />
        <SuiteKpiCard
          tone="amber"
          icon="wallet"
          label="Khata Dues"
          value={loading ? "—" : dues.denied ? "—" : inr(dues.total)}
          hint={<span className="text-rose-600">{dues.denied ? "No permission" : dues.top.length ? `${dues.top.length} customers due` : "All cleared"}</span>}
          loading={loading}
          onClick={() => navigate("/app/customers?tab=ledger")}
        />
      </div>

      {/* Sales Trend + Low Stock */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        <section className="card xl:col-span-8 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div>
              <h2 className="text-[14px] font-bold text-[#0B1E36]">Daily Sales Trend</h2>
              <p className="text-[11.5px] text-slate-500">
                {chart.monthly ? "Monthly revenue" : `Last ${series.length} days`} · Total {inr(totals.sales)}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" /> Live Revenue
            </span>
          </div>
          <div className="pt-2">
            <BarChart data={series} loading={loading} />
          </div>
        </section>

        <section className="card xl:col-span-4 flex flex-col bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <h2 className="text-[14px] font-bold text-[#0B1E36]">Low Stock</h2>
              {lowStock.length > 0 && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">{lowStock.length}</span>}
              {outCount > 0 && <span className="text-[11px] text-slate-400">{outCount} out</span>}
            </div>
            <Link to="/app/inventory" className="text-xs font-bold text-emerald-700 hover:text-emerald-900">
              Inventory →
            </Link>
          </div>
          {lowStock.length === 0 ? (
            loading ? <Skeleton rows={4} /> : <EmptyState compact icon="checkCircle" tone="emerald" title="Stock healthy" text="All items above safety level." />
          ) : (
            <ul className="divide-y divide-slate-100 flex-1 my-1">
              {lowStock.slice(0, 5).map(({ p, stock, min }) => (
                <li key={p.id} className="py-2 flex items-center gap-2.5">
                  <ProductItemIcon name={p.name} category={p.category?.name} imageUrl={p.images?.[0]?.url} size="sm" />
                  <div className="flex-1 min-w-0">
                    <ReferenceLink type="product" refNumber={p.name} className="!font-sans block truncate text-xs font-semibold text-navy-900 hover:text-brand-600">
                      {p.name}
                    </ReferenceLink>
                    <Meter value={stock} max={Math.max(min * 2, 1)} tone={stock <= 0 ? "rose" : "amber"} className="mt-1" />
                  </div>
                  <span className={`text-[11.5px] font-bold tabular whitespace-nowrap ${stock <= 0 ? "text-rose-600" : "text-amber-600"}`}>
                    {stock <= 0 ? "Out" : `${stock}/${min}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Recent Orders + Customer Khata Dues Side-by-Side */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        <section className="card xl:col-span-7 overflow-hidden bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div>
              <h2 className="text-[14px] font-bold text-[#0B1E36]">Recent Orders</h2>
              <p className="text-[11.5px] text-slate-500">Customer orders &amp; quick status updates</p>
            </div>
            <Link to="/app/bills-orders?type=orders" className="text-xs font-bold text-emerald-700 hover:text-emerald-900">
              View all →
            </Link>
          </div>

          {orders.length === 0 ? (
            loading ? <Skeleton rows={3} /> : <EmptyState compact icon="cart" title="No orders yet" text="Orders will appear here in real-time." />
          ) : (
            <div className="overflow-x-auto mt-1">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 uppercase text-[10px] tracking-wider">
                    <th className="py-2">Order #</th>
                    <th className="py-2">Customer</th>
                    <th className="py-2">Amount</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.slice(0, 5).map((o) => {
                    const st = stageOf(o.status);
                    const isBilled =
                      String(o.status || "").toUpperCase() === "BILLED" ||
                      String(o.status || "").toLowerCase() === "converted_to_bill" ||
                      Boolean(o.converted_sale_id || o.billed_bill_id);
                    const curSt = String(o.status || "pending").toLowerCase();
                    const billedVal =
                      o.convertedSale?.status === "cancelled"
                        ? "cancelled"
                        : o.convertedSale?.status === "unpaid"
                        ? "unpaid"
                        : "billed";
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-2 font-mono font-bold text-[#0B1E36]">{o.order_number || o.id}</td>
                        <td className="py-2 text-slate-700 truncate max-w-[140px]">{o.customer?.name || "Customer"}</td>
                        <td className="py-2 font-bold text-emerald-700 tabular">{inr(Number(o.total_amount || 0))}</td>
                        <td className="py-2">
                          {isBilled ? (
                            <select
                              value={billedVal}
                              disabled={busyOrder === o.id}
                              onChange={(e) => changeOrderStatus(o, e.target.value)}
                              aria-label={`Order status for ${o.order_number || o.id}`}
                              className="pl-2.5 pr-7 py-0.5 rounded-full border border-violet-200 bg-violet-50 text-violet-700 text-[11px] font-bold outline-none cursor-pointer"
                            >
                              <option value="billed">Billed</option>
                              <option value="paid">Completed (Paid)</option>
                              <option value="unpaid">Pending (Unpaid)</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          ) : (
                            <select
                              value={curSt}
                              disabled={busyOrder === o.id}
                              onChange={(e) => changeOrderStatus(o, e.target.value)}
                              aria-label={`Order status for ${o.order_number || o.id}`}
                              className="pl-2.5 pr-7 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-slate-800 text-[11px] font-bold outline-none cursor-pointer"
                            >
                              <option value="pending">Pending</option>
                              <option value="confirmed">Confirmed</option>
                              <option value="processing">Processing</option>
                              <option value="shipped">Shipped</option>
                              <option value="delivered">Delivered</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          {st.next && (
                            <button
                              type="button"
                              disabled={busyOrder === o.id}
                              onClick={() => advanceOrder(o)}
                              className="px-2.5 py-1 rounded-lg bg-[#0D8A58] hover:bg-[#0A7047] text-white font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                            >
                              {busyOrder === o.id ? "..." : st.next.action}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card xl:col-span-5 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <h2 className="text-[14px] font-bold text-[#0B1E36]">Customer Khata Dues</h2>
            <Link to="/app/customers?tab=ledger" className="text-xs font-bold text-emerald-700 hover:text-emerald-900">
              Open Ledger →
            </Link>
          </div>
          {dues.denied ? (
            <EmptyState compact icon="ban" title="No access" text="Customer balance access is restricted." />
          ) : dues.top.length === 0 ? (
            loading ? <Skeleton rows={4} /> : <EmptyState compact icon="checkCircle" tone="emerald" title="All cleared" text="No customer has an outstanding balance due." />
          ) : (
            <ul className="divide-y divide-slate-100 my-1">
              {dues.top.map((c) => (
                <li key={`${c.id}-${c.name}`} className="py-2 flex items-center gap-2.5">
                  <Avatar name={c.name} size="sm" />
                  <div className="flex-1 min-w-0">
                    <Link to={`/app/customers?tab=ledger&customerId=${c.id}`} className="block text-xs font-semibold text-navy-900 hover:text-brand-700 truncate">{c.name}</Link>
                    <Meter value={c.amount} max={maxDue} tone="rose" className="mt-1" />
                  </div>
                  <span className="text-xs font-bold text-rose-600 tabular whitespace-nowrap">{inr(c.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Sales Heatmap & Demand Forecast side-by-side */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <ErrorBoundary compact fallbackTitle="Sales Activity Heatmap Unavailable">
          <SalesHeatmapCard />
        </ErrorBoundary>
        <ErrorBoundary compact fallbackTitle="Stock Demand Forecast Unavailable">
          <DemandForecastTable />
        </ErrorBoundary>
      </div>

      {toast && <Toast ok={toast.ok} text={toast.text} />}
    </div>
  );
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="p-3 space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-4 bg-slate-100 rounded animate-pulse" />
      ))}
    </div>
  );
}

function BarChart({ data, loading }: { data: { label: string; sales: number }[]; loading: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.sales));
  const top = Math.ceil(max * 1.15);
  const H = 140;

  if (loading) return <div className="h-[160px] flex items-center justify-center text-xs text-slate-400">Loading sales data...</div>;
  if (!loading && data.every((d) => d.sales === 0)) {
    return (
      <div className="h-[160px] flex items-center justify-center">
        <EmptyState compact icon="trend" title="No sales in this period" text="Create sales in POS Billing to view revenue analytics." />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="relative h-[145px] flex items-end justify-between gap-1 sm:gap-2 pt-4">
        {data.map((d, i) => (
          <div
            key={d.label + i}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover((h) => (h === i ? null : h))}
            className="group relative flex-1 min-w-0 h-full flex flex-col justify-end items-center cursor-pointer"
          >
            <div
              className="w-full max-w-[28px] rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400 hover:from-emerald-700 hover:to-emerald-500 transition-all duration-300"
              style={{ height: `${Math.max(4, (d.sales / top) * H)}px` }}
            />
            <span className="text-[10px] text-slate-400 mt-2 truncate w-full text-center">{d.label}</span>
          </div>
        ))}
      </div>
      {hover !== null && (
        <div className="text-center text-xs font-bold text-emerald-800">
          {data[hover].label}: {inr(data[hover].sales)}
        </div>
      )}
    </div>
  );
}
