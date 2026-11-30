import { useEffect, useState } from "react";
import { fetchAdminAnalytics, apiError, type AdminAnalytics } from "../../api/adminPlatform";
import { Empty, Loading, Notice, PageHead, TableWrap, rupee, td, th } from "../../components/admin/AdminUi";

const monthLabel = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
};

export default function AdminReports() {
  const [months, setMonths] = useState(12);
  const [data, setData] = useState<AdminAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchAdminAnalytics(months)
      .then((r) => setData(r.data.data))
      .catch((err) => setError(apiError(err, "Could not load analytics")))
      .finally(() => setLoading(false));
  }, [months]);

  const exportCsv = () => {
    if (!data) return;
    const lines = [["Month", "Sales amount", "Bills", "Orders", "New shops", "New owners"].join(",")];
    data.monthly.forEach((m) => lines.push([m.month, m.salesAmount.toFixed(2), m.salesCount, m.orders, m.newShops, m.newOwners].join(",")));
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `nsyu-platform-${months}m.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const periodSales = data?.monthly.reduce((s, m) => s + m.salesAmount, 0) || 0;
  const periodShops = data?.monthly.reduce((s, m) => s + m.newShops, 0) || 0;
  const max = Math.max(1, ...(data?.monthly.map((m) => m.salesAmount) || [1]));
  const statusTotal = Object.values(data?.shopsByStatus || {}).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-5">
      <PageHead
        eyebrow="Insights"
        title="Reports & Analytics"
        subtitle="Sales across all shops, platform growth and the busiest shops"
        actions={
          <>
            <select className="input h-10 text-sm bg-white" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              <option value={3}>Last 3 months</option>
              <option value={6}>Last 6 months</option>
              <option value={12}>Last 12 months</option>
              <option value={24}>Last 24 months</option>
            </select>
            <button type="button" className="btn-secondary btn-sm text-xs h-10" onClick={exportCsv} disabled={!data}>
              Export CSV
            </button>
          </>
        }
      />
      {error && <Notice kind="error">{error}</Notice>}
      {loading && !data ? (
        <Loading />
      ) : data ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label={`Sales, last ${months} months`} value={rupee(periodSales)} />
            <Stat label="Sales, all time" value={rupee(data.totals.salesAmount)} sub={`${data.totals.salesCount.toLocaleString("en-IN")} bills`} />
            <Stat label="Shops billing in last 30 days" value={String(data.activeShops30d)} sub={`of ${statusTotal} shops`} />
            <Stat label="Subscription income" value={rupee(data.totals.subscriptionRevenue)} sub={`${periodShops} new shops in period`} />
          </div>

          <section className="card p-5">
            <h2 className="text-base font-bold text-navy-900 mb-4">Sales by month (all shops)</h2>
            <div className="flex items-end gap-1.5 h-48" role="img" aria-label="Monthly sales chart">
              {data.monthly.map((m) => (
                <div key={m.month} className="flex-1 min-w-0 flex flex-col items-center gap-1 h-full justify-end group">
                  <div className="text-[10px] text-slate-500 opacity-0 group-hover:opacity-100 whitespace-nowrap tabular">{rupee(m.salesAmount)}</div>
                  <div className="w-full rounded-t-md bg-brand-600/80 group-hover:bg-brand-600" style={{ height: `${Math.max(2, (m.salesAmount / max) * 100)}%` }} title={`${monthLabel(m.month)}: ${rupee(m.salesAmount)}`} />
                  <div className="text-[10px] text-slate-500 truncate w-full text-center">{monthLabel(m.month)}</div>
                </div>
              ))}
            </div>
          </section>

          <div className="grid lg:grid-cols-2 gap-5">
            <section className="card overflow-hidden">
              <h2 className="text-base font-bold text-navy-900 px-5 pt-5 pb-3">Top shops by sales</h2>
              {data.topShops.length === 0 ? (
                <Empty>No bills in this period.</Empty>
              ) : (
                <TableWrap>
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={th}>#</th>
                        <th className={th}>Shop</th>
                        <th className={`${th} text-right`}>Bills</th>
                        <th className={`${th} text-right`}>Sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topShops.map((s, i) => (
                        <tr key={s.shopId}>
                          <td className={td}>{i + 1}</td>
                          <td className={td}>
                            <b className="text-slate-900">{s.name}</b> <span className="font-mono text-[11px] text-slate-400">{s.code}</span>
                          </td>
                          <td className={`${td} text-right tabular`}>{s.bills}</td>
                          <td className={`${td} text-right font-bold tabular`}>{rupee(s.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </section>

            <section className="card overflow-hidden">
              <h2 className="text-base font-bold text-navy-900 px-5 pt-5 pb-3">Growth by month</h2>
              <TableWrap>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={th}>Month</th>
                      <th className={`${th} text-right`}>Bills</th>
                      <th className={`${th} text-right`}>Orders</th>
                      <th className={`${th} text-right`}>New shops</th>
                      <th className={`${th} text-right`}>New owners</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.monthly].reverse().map((m) => (
                      <tr key={m.month}>
                        <td className={td}>{monthLabel(m.month)}</td>
                        <td className={`${td} text-right tabular`}>{m.salesCount}</td>
                        <td className={`${td} text-right tabular`}>{m.orders}</td>
                        <td className={`${td} text-right tabular`}>{m.newShops}</td>
                        <td className={`${td} text-right tabular`}>{m.newOwners}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </section>
          </div>

          <section className="card p-5">
            <h2 className="text-base font-bold text-navy-900 mb-3">Shops by status</h2>
            <div className="flex flex-wrap gap-3">
              {Object.entries(data.shopsByStatus).map(([k, v]) => (
                <div key={k} className="rounded-xl border border-border px-4 py-2">
                  <div className="text-[11px] font-bold uppercase text-slate-500">{k.replace(/_/g, " ")}</div>
                  <div className="text-lg font-extrabold text-navy-900 tabular">{v}</div>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4 min-w-0">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-xl font-extrabold text-navy-900 tabular truncate">{value}</div>
      {sub && <div className="text-xs text-slate-400">{sub}</div>}
    </div>
  );
}
