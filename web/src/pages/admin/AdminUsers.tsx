import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AdminOwners from "./AdminOwners";
import {
  fetchAdminUsers,
  setAdminUserStatus,
  apiError,
  type AdminCustomerUser,
  type AdminStaffUser,
} from "../../api/adminPlatform";
import { Empty, Loading, Notice, PageHead, Pager, Pill, TableWrap, Tabs, dateIN, td, th } from "../../components/admin/AdminUi";

type Tab = "owners" | "staff" | "customers";

export default function AdminUsers() {
  const [params, setParams] = useSearchParams();
  const tab = (["owners", "staff", "customers"].includes(params.get("tab") || "") ? params.get("tab") : "owners") as Tab;
  const setTab = (t: Tab) => setParams({ tab: t });

  return (
    <div className="space-y-5">
      <PageHead eyebrow="Users" title="Users" subtitle="Shop owners, their staff, and customer accounts across the platform" />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "owners", label: "Shop owners" },
          { key: "staff", label: "Staff" },
          { key: "customers", label: "Customers" },
        ]}
      />
      {tab === "owners" ? <AdminOwners embedded /> : <UserList key={tab} type={tab} />}
    </div>
  );
}

function UserList({ type }: { type: "staff" | "customers" }) {
  const [rows, setRows] = useState<(AdminStaffUser | AdminCustomerUser)[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const limit = 25;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetchAdminUsers<AdminStaffUser | AdminCustomerUser>(type, { q: search, status, page });
      setRows(r.data.data || []);
      setTotal(r.data.pagination?.total || 0);
    } catch (err) {
      setError(apiError(err, "Could not load users"));
    } finally {
      setLoading(false);
    }
  }, [type, search, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const blockedValue = type === "staff" ? "inactive" : "disabled";
  const toggle = async (id: number, current: string) => {
    const next = current === "active" ? blockedValue : "active";
    if (next !== "active" && !window.confirm(type === "staff" ? "Block this staff login?" : "Block this customer account? They won't be able to sign in or order.")) return;
    setBusy(id);
    setMsg(null);
    try {
      await setAdminUserStatus(type, id, next);
      setMsg(next === "active" ? "Access restored." : "Access blocked.");
      await load();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSearch(q.trim());
        }}
      >
        <input
          className="input h-10 text-sm flex-1 min-w-[180px] bg-white"
          placeholder={type === "staff" ? "Search name, email or phone" : "Search name, phone or email"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select className="input h-10 text-sm bg-white" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value={blockedValue}>Blocked</option>
          {type === "customers" && <option value="pending_approval">Waiting for approval</option>}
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
          <Empty>No {type === "staff" ? "staff" : "customer accounts"} found.</Empty>
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Name</th>
                  <th className={th}>Contact</th>
                  <th className={th}>{type === "staff" ? "Owner" : "Shop"}</th>
                  {type === "customers" && <th className={th}>Last sign-in</th>}
                  <th className={th}>Status</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u: any) => (
                  <tr key={u.id}>
                    <td className={`${td} font-semibold text-slate-900`}>{u.name || "—"}</td>
                    <td className={td}>
                      <div>{u.phone || "—"}</div>
                      <div className="text-xs text-slate-400">{u.email || ""}</div>
                    </td>
                    <td className={td}>
                      {type === "staff" ? (
                        u.owner?.name || "—"
                      ) : (
                        <>
                          {u.shop?.name || "—"} <span className="font-mono text-[11px] text-slate-400">{u.shop?.code}</span>
                        </>
                      )}
                    </td>
                    {type === "customers" && <td className={td}>{dateIN(u.last_login_at, true)}</td>}
                    <td className={td}>
                      <Pill value={u.status === blockedValue ? "blocked" : u.status} />
                    </td>
                    <td className={`${td} text-right`}>
                      {u.status !== "pending_approval" && (
                        <button
                          type="button"
                          disabled={busy === u.id}
                          onClick={() => toggle(u.id, u.status)}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold disabled:opacity-50 ${
                            u.status === "active" ? "border-rose-200 text-rose-700 hover:bg-rose-50" : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                          }`}
                        >
                          {u.status === "active" ? "Block" : "Unblock"}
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
    </div>
  );
}
