import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AdminShopView from "./AdminShopView";
import { fetchAdminTickets, updateAdminTicket, apiError, type AdminTicket } from "../../api/adminPlatform";
import { Empty, Field, Loading, Modal, Notice, PageHead, Pager, Pill, TableWrap, Tabs, dateIN, td, th } from "../../components/admin/AdminUi";

type Tab = "complaints" | "viewer";

export default function AdminSupport() {
  const [params, setParams] = useSearchParams();
  // Old links (/admin/support?shopId=…) open the shop viewer.
  const tab: Tab = params.get("tab") === "viewer" || (params.get("shopId") && params.get("tab") !== "complaints") ? "viewer" : "complaints";
  return (
    <div className="space-y-5">
      {tab === "complaints" && <PageHead eyebrow="Help" title="Support & Complaints" subtitle="Customer complaints from every shop, and a read-only view of any shop's data for support" />}
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        tabs={[
          { key: "complaints", label: "Complaints" },
          { key: "viewer", label: "Shop data viewer" },
        ]}
      />
      {tab === "complaints" ? <Complaints /> : <AdminShopView />}
    </div>
  );
}

const STATUSES = [
  { key: "", label: "All" },
  { key: "open", label: "Open" },
  { key: "in_progress", label: "In progress" },
  { key: "resolved", label: "Resolved" },
  { key: "closed", label: "Closed" },
];

function Complaints() {
  const [rows, setRows] = useState<AdminTicket[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("open");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<AdminTicket | null>(null);
  const limit = 25;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetchAdminTickets({ status, q: search, page });
      setRows(r.data.data || []);
      setCounts(r.data.counts || {});
      setTotal(r.data.pagination?.total || 0);
    } catch (err) {
      setError(apiError(err, "Could not load complaints"));
    } finally {
      setLoading(false);
    }
  }, [status, search, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => {
                setStatus(s.key);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border ${status === s.key ? "bg-brand-600 text-white border-brand-600" : "bg-white text-slate-600 border-border"}`}
            >
              {s.label}
              {s.key && counts[s.key] !== undefined ? ` (${counts[s.key]})` : ""}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(q.trim());
          }}
        >
          <input className="input h-9 text-sm bg-white w-56" placeholder="Ticket, subject or customer" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" className="btn-primary btn-sm text-xs h-9 px-3">
            Search
          </button>
        </form>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="card overflow-hidden">
        {loading ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>No complaints here.</Empty>
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Ticket</th>
                  <th className={th}>Subject</th>
                  <th className={th}>Customer</th>
                  <th className={th}>Shop</th>
                  <th className={th}>Priority</th>
                  <th className={th}>Status</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className={`${td} font-mono text-xs`}>
                      {t.ticket_number}
                      <div className="text-[11px] text-slate-400 font-sans">{dateIN(t.createdAt || t.created_at)}</div>
                    </td>
                    <td className={`${td} font-semibold text-slate-900`}>{t.subject}</td>
                    <td className={td}>
                      {t.customer_name}
                      <div className="text-xs text-slate-400">{t.customer_phone || ""}</div>
                    </td>
                    <td className={td}>{t.shop?.name || "—"}</td>
                    <td className={td}>
                      <Pill value={t.priority === "urgent" || t.priority === "high" ? "expired" : "none"} label={t.priority} />
                    </td>
                    <td className={td}>
                      <Pill value={t.status} />
                    </td>
                    <td className={`${td} text-right`}>
                      <button type="button" className="btn-secondary btn-sm text-xs" onClick={() => setOpen(t)}>
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
        <Pager page={page} limit={limit} total={total} onPage={setPage} />
      </div>
      {open && (
        <TicketModal
          ticket={open}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function TicketModal({ ticket, onClose, onSaved }: { ticket: AdminTicket; onClose: () => void; onSaved: () => void }) {
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const thread = ticket.messages?.length ? ticket.messages : [{ sender: "customer", senderName: ticket.customer_name, text: ticket.message }];

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim() && !status) {
      setError("Write a reply or choose a new status.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateAdminTicket(ticket.id, { reply: reply.trim() || undefined, status: status || undefined });
      onSaved();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`${ticket.ticket_number} · ${ticket.subject}`} onClose={onClose} wide>
      <div className="flex flex-wrap gap-2 text-xs text-slate-500 mb-3">
        <span>{ticket.shop?.name}</span>·<span className="capitalize">{ticket.category?.replace(/_/g, " ")}</span>·<Pill value={ticket.status} />
      </div>
      <div className="space-y-2 max-h-72 overflow-y-auto mb-4">
        {thread.map((m, i) => (
          <div key={i} className={`rounded-xl px-3 py-2 text-sm ${m.sender === "customer" ? "bg-slate-50 border border-slate-200" : "bg-emerald-50 border border-emerald-200 ml-6"}`}>
            <div className="text-[11px] font-bold text-slate-500 mb-0.5">
              {m.senderName || (m.sender === "customer" ? ticket.customer_name : "Support")}
              {m.timestamp ? ` · ${dateIN(m.timestamp, true)}` : ""}
            </div>
            <div className="whitespace-pre-wrap text-slate-800">{m.text}</div>
          </div>
        ))}
      </div>
      <form onSubmit={save} className="space-y-3">
        {error && <Notice kind="error">{error}</Notice>}
        <Field label="Reply as NSYU support" hint="The customer and shop see this in the ticket">
          <textarea className="input text-sm w-full min-h-[80px] py-2" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} />
        </Field>
        <Field label="Change status">
          <select className="input h-10 text-sm w-full bg-white" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Keep as is</option>
            <option value="in_progress">In progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
            <option value="open">Re-open</option>
          </select>
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary btn-sm text-xs" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary btn-sm text-xs disabled:opacity-50" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
