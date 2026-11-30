import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { fetchAdminTransactions, apiError, type AdminTxn } from "../../api/adminPlatform";
import { Empty, Loading, Notice, PageHead, Pager, Pill, TableWrap, Tabs, dateIN, rupee, td, th } from "../../components/admin/AdminUi";

type Kind = "orders" | "sales" | "payments";
const LABEL: Record<Kind, string> = { orders: "Orders", sales: "Bills / sales", payments: "Payments received" };

export default function AdminTransactions() {
  const [params, setParams] = useSearchParams();
  const kind = (["orders", "sales", "payments"].includes(params.get("tab") || "") ? params.get("tab") : "orders") as Kind;
  const [rows, setRows] = useState<AdminTxn[]>([]);
  const [total, setTotal] = useState(0);
  const [sum, setSum] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const limit = 25;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetchAdminTransactions({ type: kind, q: search, from, to, page });
      setRows(r.data.data || []);
      setTotal(r.data.pagination?.total || 0);
      setSum(r.data.totals?.amount || 0);
    } catch (err) {
      setError(apiError(err, "Could not load transactions"));
    } finally {
      setLoading(false);
    }
  }, [kind, search, from, to, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHead eyebrow="Money" title="Orders & Transactions" subtitle="Orders, bills and payments from every shop on the platform" />
      <Tabs
        value={kind}
        onChange={(k) => {
          setPage(1);
          setParams({ tab: k });
        }}
        tabs={(Object.keys(LABEL) as Kind[]).map((k) => ({ key: k, label: LABEL[k] }))}
      />
      <form
        className="flex flex-wrap gap-2 items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSearch(q.trim());
        }}
      >
        <input
          className="input h-10 text-sm flex-1 min-w-[160px] bg-white"
          placeholder={kind === "orders" ? "Order number or status" : kind === "sales" ? "Invoice number" : "Transaction ID or reference"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <label className="text-xs text-slate-500">
          From
          <input type="date" className="input h-10 text-sm bg-white block" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        </label>
        <label className="text-xs text-slate-500">
          To
          <input type="date" className="input h-10 text-sm bg-white block" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        </label>
        <button type="submit" className="btn-primary btn-sm text-xs h-10 px-4">
          Search
        </button>
      </form>

      <div className="grid grid-cols-2 gap-3 max-w-md">
        <div className="card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{LABEL[kind]}</div>
          <div className="text-xl font-extrabold text-navy-900 tabular">{total.toLocaleString("en-IN")}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total value</div>
          <div className="text-xl font-extrabold text-navy-900 tabular">{rupee(sum)}</div>
        </div>
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      <div className="card overflow-hidden">
        {loading ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>Nothing found for these filters.</Empty>
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>{kind === "payments" ? "Reference" : "Number"}</th>
                  <th className={th}>Date</th>
                  <th className={th}>Shop</th>
                  <th className={th}>Customer</th>
                  <th className={th}>{kind === "payments" ? "Method" : "Payment"}</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-right`}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className={`${td} font-mono text-xs font-bold text-slate-900`}>{t.number}</td>
                    <td className={`${td} whitespace-nowrap`}>{dateIN(t.date, true)}</td>
                    <td className={td}>
                      {t.shop?.name || "—"} <span className="font-mono text-[11px] text-slate-400">{t.shop?.code}</span>
                    </td>
                    <td className={td}>
                      <div>{t.customer?.name || "—"}</div>
                      <div className="text-xs text-slate-400">{t.customer?.phone || ""}</div>
                    </td>
                    <td className={`${td} capitalize`}>{(kind === "payments" ? t.method : t.payment_status || t.method || "—")?.replace(/_/g, " ")}</td>
                    <td className={td}>
                      <Pill value={t.status} />
                    </td>
                    <td className={`${td} text-right font-bold tabular whitespace-nowrap`}>{rupee(t.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
        <Pager page={page} limit={limit} total={total} onPage={setPage} />
      </div>
    </div>
  );
}
