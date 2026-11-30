import { useCallback, useEffect, useState } from "react";
import { fetchAdminProducts, setAdminProductBlock, apiError, type AdminProduct } from "../../api/adminPlatform";
import { Empty, Field, Loading, Modal, Notice, PageHead, Pager, Pill, TableWrap, rupee, td, th } from "../../components/admin/AdminUi";

const VIS: Record<string, string> = { both: "Shop + online", marketplace: "Online only", pos: "Shop only", hidden: "Hidden" };

export default function AdminProducts() {
  const [rows, setRows] = useState<AdminProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [blockedCount, setBlockedCount] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<AdminProduct | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const limit = 25;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetchAdminProducts({ q: search, blocked: filter, page });
      setRows(r.data.data || []);
      setTotal(r.data.pagination?.total || 0);
      setBlockedCount(r.data.stats?.blocked || 0);
    } catch (err) {
      setError(apiError(err, "Could not load products"));
    } finally {
      setLoading(false);
    }
  }, [search, filter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const unblock = async (p: AdminProduct) => {
    setMsg(null);
    try {
      await setAdminProductBlock(p.id, false);
      setMsg(`"${p.name}" is visible on the marketplace again.`);
      load();
    } catch (err) {
      setError(apiError(err));
    }
  };

  const submitBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blocking) return;
    setSaving(true);
    setError(null);
    try {
      await setAdminProductBlock(blocking.id, true, reason.trim());
      setMsg(`"${blocking.name}" is now hidden from the marketplace.`);
      setBlocking(null);
      setReason("");
      load();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHead
        eyebrow="Catalogue"
        title="Products"
        subtitle="Every product listed by every shop. Block a product to hide it from the marketplace; the shop can still sell it at the counter."
      />
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSearch(q.trim());
        }}
      >
        <input className="input h-10 text-sm flex-1 min-w-[180px] bg-white" placeholder="Search name, SKU or brand" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input h-10 text-sm bg-white" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="">All products</option>
          <option value="true">Blocked ({blockedCount})</option>
          <option value="false">Not blocked</option>
        </select>
        <button type="submit" className="btn-primary btn-sm text-xs h-10 px-4">
          Search
        </button>
      </form>
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice kind="ok">{msg}</Notice>}
      <div className="card overflow-hidden">
        {loading ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>No products found.</Empty>
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Product</th>
                  <th className={th}>Owner</th>
                  <th className={th}>Price</th>
                  <th className={th}>Shown in</th>
                  <th className={th}>Status</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className={td}>
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-400 font-mono">
                        {p.sku}
                        {p.brand ? ` · ${p.brand}` : ""}
                      </div>
                      {p.admin_blocked && p.admin_block_reason && <div className="text-xs text-rose-600 mt-0.5">Blocked: {p.admin_block_reason}</div>}
                    </td>
                    <td className={td}>{p.owner?.name || "—"}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      {rupee(p.selling_price)}
                      {Number(p.mrp) > Number(p.selling_price) && <span className="ml-1 text-xs text-slate-400 line-through">{rupee(p.mrp)}</span>}
                    </td>
                    <td className={td}>{VIS[p.visibility] || p.visibility}</td>
                    <td className={td}>{p.admin_blocked ? <Pill value="blocked" /> : <Pill value={p.status} />}</td>
                    <td className={`${td} text-right`}>
                      {p.admin_blocked ? (
                        <button type="button" className="px-2.5 py-1 rounded-lg border border-emerald-200 text-emerald-700 text-xs font-semibold hover:bg-emerald-50" onClick={() => unblock(p)}>
                          Unblock
                        </button>
                      ) : (
                        <button type="button" className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50" onClick={() => { setBlocking(p); setReason(""); }}>
                          Block
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
        <Pager page={page} limit={limit} total={total} onPage={setPage} />
      </div>

      {blocking && (
        <Modal title="Hide product from the marketplace" onClose={() => setBlocking(null)}>
          <form onSubmit={submitBlock} className="space-y-3">
            <p className="text-sm text-slate-600">
              <b>{blocking.name}</b> will disappear from the marketplace and online ordering. The shop can't undo this.
            </p>
            <Field label="Reason" hint="Saved in the audit log">
              <input className="input h-10 text-sm w-full" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Fake brand, wrong category" minLength={3} maxLength={255} required />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary btn-sm text-xs" onClick={() => setBlocking(null)}>
                Cancel
              </button>
              <button type="submit" className="btn-sm text-xs px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50" disabled={saving}>
                {saving ? "Blocking…" : "Block product"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
