import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  fetchAdminPlans,
  seedAdminPlans,
  createAdminPlan,
  updateAdminPlan,
  fetchAdminSubscriptions,
  assignAdminSubscription,
  cancelAdminSubscription,
  fetchAdminSubscriptionPayments,
  recordAdminSubscriptionPayment,
  apiError,
  type ShopSubscriptionRow,
  type SubscriptionPaymentRow,
  type SubscriptionPlan,
} from "../../api/adminPlatform";
import { Empty, Field, Loading, Modal, Notice, PageHead, Pager, Pill, TableWrap, Tabs, dateIN, rupee, td, th } from "../../components/admin/AdminUi";

type Tab = "shops" | "plans" | "payments";
const PERIOD: Record<string, string> = { monthly: "per month", quarterly: "per 3 months", yearly: "per year", lifetime: "one time" };
const STATE_LABEL: Record<string, string> = { active: "Active", expiring: "Ends within 7 days", expired: "Expired", cancelled: "Cancelled", none: "No plan" };
const today = () => new Date().toISOString().slice(0, 10);

export default function AdminSubscriptions() {
  const [params, setParams] = useSearchParams();
  const tab = (["shops", "plans", "payments"].includes(params.get("tab") || "") ? params.get("tab") : "shops") as Tab;
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const loadPlans = useCallback(() => fetchAdminPlans().then((r) => setPlans(r.data.data || [])).catch(() => {}), []);
  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  return (
    <div className="space-y-5">
      <PageHead eyebrow="Billing" title="Subscriptions & Billing" subtitle="Plans you offer to shops, which shop is on which plan, and the payments they've made" />
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        tabs={[
          { key: "shops", label: "Shops" },
          { key: "plans", label: "Plans", count: plans.length },
          { key: "payments", label: "Payments" },
        ]}
      />
      {tab === "shops" && <ShopsTab plans={plans} onChanged={loadPlans} onOpenPlans={() => setParams({ tab: "plans" })} />}
      {tab === "plans" && <PlansTab plans={plans} reload={loadPlans} />}
      {tab === "payments" && <PaymentsTab />}
    </div>
  );
}

function ShopsTab({ plans, onChanged, onOpenPlans }: { plans: SubscriptionPlan[]; onChanged: () => void; onOpenPlans: () => void }) {
  const [rows, setRows] = useState<ShopSubscriptionRow[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [seedingPlans, setSeedingPlans] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [assign, setAssign] = useState<ShopSubscriptionRow | null>(null);
  const [pay, setPay] = useState<ShopSubscriptionRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetchAdminSubscriptions();
      setRows(r.data.data || []);
      setSummary(r.data.summary || {});
    } catch (err) {
      setError(apiError(err, "Could not load subscriptions"));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const cancel = async (r: ShopSubscriptionRow) => {
    if (!r.subscription || !window.confirm(`Cancel ${r.shop.name}'s ${r.subscription.plan_name} plan?`)) return;
    try {
      await cancelAdminSubscription(r.subscription.id);
      setMsg("Subscription cancelled.");
      load();
      onChanged();
    } catch (err) {
      setError(apiError(err));
    }
  };

  const term = q.trim().toLowerCase();
  const shown = rows.filter((r) => (!filter || r.state === filter) && (!term || `${r.shop.name} ${r.shop.code} ${r.owner?.name || ""}`.toLowerCase().includes(term)));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {(["active", "expiring", "expired", "none", "cancelled"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(filter === k ? "" : k)}
            className={`card p-3 text-left ${filter === k ? "ring-2 ring-brand-500" : ""}`}
          >
            <div className="text-[11px] font-bold uppercase text-slate-500">{STATE_LABEL[k]}</div>
            <div className="text-lg font-extrabold text-navy-900 tabular">{summary[k] || 0}</div>
          </button>
        ))}
      </div>
      <input className="input h-10 text-sm bg-white w-full sm:w-72" placeholder="Find shop or owner" value={q} onChange={(e) => setQ(e.target.value)} />
      {plans.filter((p) => p.is_active).length === 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-amber-950">
            No active plans yet. Create a plan in the Plans tab or load the 3 starter plans before putting shops on a plan.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={seedingPlans}
              onClick={async () => {
                setSeedingPlans(true);
                setError(null);
                try {
                  const res = await seedAdminPlans();
                  setMsg(res.data?.message || "Starter plans created.");
                  onChanged();
                } catch (err) {
                  setError(apiError(err, "Could not create starter plans"));
                } finally {
                  setSeedingPlans(false);
                }
              }}
              className="btn-primary btn-sm text-xs disabled:opacity-50"
            >
              {seedingPlans ? "Creating…" : "Load Starter Plans"}
            </button>
            <button type="button" onClick={onOpenPlans} className="btn-secondary btn-sm text-xs">
              Go to Plans tab
            </button>
          </div>
        </div>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice kind="ok">{msg}</Notice>}
      <div className="card overflow-hidden">
        {loading ? (
          <Loading />
        ) : shown.length === 0 ? (
          <Empty>No shops match.</Empty>
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Shop</th>
                  <th className={th}>Plan</th>
                  <th className={th}>Valid till</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-right`}>Paid so far</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.shop.id}>
                    <td className={td}>
                      <b className="text-slate-900">{r.shop.name}</b> <span className="font-mono text-[11px] text-slate-400">{r.shop.code}</span>
                      <div className="text-xs text-slate-400">{r.owner?.name}</div>
                    </td>
                    <td className={td}>
                      {r.subscription && r.state !== "cancelled" ? (
                        <>
                          {r.subscription.plan_name}
                          <div className="text-xs text-slate-400">
                            {rupee(r.subscription.price)} {PERIOD[r.subscription.billing_period] || ""}
                          </div>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{r.subscription && r.state !== "cancelled" ? (r.subscription.end_date ? dateIN(r.subscription.end_date) : "No end date") : "—"}</td>
                    <td className={td}>
                      <Pill value={r.state} label={STATE_LABEL[r.state]} />
                    </td>
                    <td className={`${td} text-right whitespace-nowrap`}>
                      <b className="tabular">{rupee(r.paid.amount)}</b>
                      {r.paid.last && <div className="text-xs text-slate-400">last {dateIN(r.paid.last)}</div>}
                    </td>
                    <td className={`${td} text-right whitespace-nowrap`}>
                      <div className="flex justify-end gap-1.5">
                        <button type="button" className="btn-secondary btn-sm text-xs" onClick={() => setAssign(r)} disabled={!plans.some((p) => p.is_active)}>
                          {r.subscription && r.state !== "cancelled" ? "Renew / change" : "Add plan"}
                        </button>
                        <button type="button" className="btn-secondary btn-sm text-xs" onClick={() => setPay(r)}>
                          Record payment
                        </button>
                        {r.subscription && r.subscription.status === "active" && (
                          <button type="button" className="px-2 py-1 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50" onClick={() => cancel(r)}>
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </div>
      {assign && (
        <AssignModal
          row={assign}
          plans={plans.filter((p) => p.is_active)}
          onClose={() => setAssign(null)}
          onSaved={(m) => {
            setAssign(null);
            setMsg(m);
            load();
            onChanged();
          }}
        />
      )}
      {pay && (
        <PaymentModal
          row={pay}
          onClose={() => setPay(null)}
          onSaved={() => {
            setPay(null);
            setMsg("Payment recorded.");
            load();
          }}
        />
      )}
    </div>
  );
}

function AssignModal({ row, plans, onClose, onSaved }: { row: ShopSubscriptionRow; plans: SubscriptionPlan[]; onClose: () => void; onSaved: (msg: string) => void }) {
  const cur = row.subscription && row.state !== "cancelled" ? row.subscription : null;
  // A renewal starts the day after the current plan ends (if it hasn't ended yet).
  const defaultStart = (() => {
    if (cur?.end_date && cur.end_date >= today()) {
      const d = new Date(`${cur.end_date}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      return d.toISOString().slice(0, 10);
    }
    return today();
  })();
  const [planId, setPlanId] = useState<number>(cur?.plan_id && plans.some((p) => p.id === cur.plan_id) ? cur.plan_id : plans[0]?.id || 0);
  const [start, setStart] = useState(defaultStart);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = plans.find((p) => p.id === planId);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const r: any = await assignAdminSubscription({ shop_id: row.shop.id, plan_id: planId, start_date: start, notes: notes.trim() || undefined });
      onSaved(r.data?.message || "Plan saved.");
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Plan for ${row.shop.name}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        {error && <Notice kind="error">{error}</Notice>}
        {cur && (
          <p className="text-xs text-slate-500">
            Now on <b>{cur.plan_name}</b>
            {cur.end_date ? ` till ${dateIN(cur.end_date)}` : ""}. Saving replaces it.
          </p>
        )}
        <Field label="Plan">
          <select className="input h-10 text-sm w-full bg-white" value={planId} onChange={(e) => setPlanId(Number(e.target.value))}>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {rupee(p.price)} {PERIOD[p.billing_period]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Starts on" hint={plan?.billing_period === "lifetime" ? "Lifetime plans don't end." : "The end date is worked out from the plan's billing period."}>
          <input type="date" className="input h-10 text-sm w-full" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="Note (optional)">
          <input className="input h-10 text-sm w-full" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary btn-sm text-xs" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary btn-sm text-xs disabled:opacity-50" disabled={saving || !planId}>
            {saving ? "Saving…" : "Save plan"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PaymentModal({ row, onClose, onSaved }: { row: ShopSubscriptionRow; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState(row.subscription && row.state !== "cancelled" ? String(row.subscription.price) : "");
  const [method, setMethod] = useState("upi");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(today());
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await recordAdminSubscriptionPayment({ shop_id: row.shop.id, amount: Number(amount), method, reference: reference.trim() || undefined, paid_on: paidOn, notes: notes.trim() || undefined });
      onSaved();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Payment from ${row.shop.name}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        {error && <Notice kind="error">{error}</Notice>}
        <p className="text-xs text-slate-500">Record money the shop has already paid you. This doesn't charge anyone.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)">
            <input type="number" min="1" step="0.01" className="input h-10 text-sm w-full" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </Field>
          <Field label="Paid on">
            <input type="date" max={today()} className="input h-10 text-sm w-full" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} required />
          </Field>
        </div>
        <Field label="Method">
          <select className="input h-10 text-sm w-full bg-white" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="upi">UPI</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="cheque">Cheque</option>
            <option value="other">Other</option>
          </select>
        </Field>
        <Field label="Reference (optional)" hint="UPI or bank transaction ID">
          <input className="input h-10 text-sm w-full" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} />
        </Field>
        <Field label="Note (optional)">
          <input className="input h-10 text-sm w-full" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary btn-sm text-xs" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary btn-sm text-xs disabled:opacity-50" disabled={saving}>
            {saving ? "Saving…" : "Record payment"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PlansTab({ plans, reload }: { plans: SubscriptionPlan[]; reload: () => void }) {
  const [edit, setEdit] = useState<Partial<SubscriptionPlan> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    setSaving(true);
    setError(null);
    const body = { name: edit.name, price: Number(edit.price), billing_period: edit.billing_period, description: edit.description || "", features: edit.features || "", is_active: edit.is_active !== false };
    try {
      if (edit.id) await updateAdminPlan(edit.id, body);
      else await createAdminPlan(body);
      setEdit(null);
      reload();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end gap-2">
        {plans.length === 0 && (
          <button
            type="button"
            disabled={seeding}
            onClick={async () => {
              setSeeding(true);
              setError(null);
              try {
                await seedAdminPlans();
                reload();
              } catch (err) {
                setError(apiError(err, "Could not load starter plans"));
              } finally {
                setSeeding(false);
              }
            }}
            className="btn-secondary btn-sm text-xs disabled:opacity-50"
          >
            {seeding ? "Loading…" : "Load Starter Plans"}
          </button>
        )}
        <button type="button" className="btn-primary btn-sm text-xs" onClick={() => setEdit({ name: "", price: 0, billing_period: "monthly", is_active: true })}>
          + New plan
        </button>
      </div>
      {plans.length === 0 ? (
        <div className="card">
          <Empty>No plans yet. Create your first plan, e.g. "Basic — ₹299 per month".</Empty>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {plans.map((p) => (
            <div key={p.id} className={`card p-5 space-y-2 ${p.is_active ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-navy-900">{p.name}</h3>
                {!p.is_active && <Pill value="inactive" label="Off" />}
              </div>
              <div className="text-2xl font-extrabold text-navy-900 tabular">
                {rupee(p.price)} <span className="text-xs font-semibold text-slate-500">{PERIOD[p.billing_period]}</span>
              </div>
              {p.description && <p className="text-sm text-slate-600">{p.description}</p>}
              {p.features && (
                <ul className="text-xs text-slate-600 list-disc pl-4 space-y-0.5">
                  {p.features.split("\n").filter(Boolean).map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              )}
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-slate-500">{p.shops} shop{p.shops === 1 ? "" : "s"} on this plan</span>
                <button type="button" className="btn-secondary btn-sm text-xs" onClick={() => setEdit(p)}>
                  Edit
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && (
        <Modal title={edit.id ? `Edit ${edit.name}` : "New plan"} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-3">
            {error && <Notice kind="error">{error}</Notice>}
            <Field label="Plan name">
              <input className="input h-10 text-sm w-full" value={edit.name || ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required minLength={2} maxLength={100} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Price (₹)">
                <input type="number" min="0" step="0.01" className="input h-10 text-sm w-full" value={edit.price ?? 0} onChange={(e) => setEdit({ ...edit, price: e.target.value as any })} required />
              </Field>
              <Field label="Billing period">
                <select className="input h-10 text-sm w-full bg-white" value={edit.billing_period} onChange={(e) => setEdit({ ...edit, billing_period: e.target.value as any })}>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Every 3 months</option>
                  <option value="yearly">Yearly</option>
                  <option value="lifetime">One time (lifetime)</option>
                </select>
              </Field>
            </div>
            <Field label="Short description (optional)">
              <input className="input h-10 text-sm w-full" value={edit.description || ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} maxLength={1000} />
            </Field>
            <Field label="What's included (optional)" hint="One item per line">
              <textarea className="input text-sm w-full min-h-[80px] py-2" value={edit.features || ""} onChange={(e) => setEdit({ ...edit, features: e.target.value })} maxLength={2000} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={edit.is_active !== false} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} />
              Plan can be given to shops
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary btn-sm text-xs" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary btn-sm text-xs disabled:opacity-50" disabled={saving}>
                {saving ? "Saving…" : "Save plan"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

const METHOD: Record<string, string> = { upi: "UPI", bank_transfer: "Bank transfer", cash: "Cash", card: "Card", cheque: "Cheque", other: "Other" };

function PaymentsTab() {
  const [rows, setRows] = useState<SubscriptionPaymentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchAdminSubscriptionPayments(page)
      .then((r) => {
        setRows(r.data.data || []);
        setTotal(r.data.total || 0);
        setCount(r.data.pagination?.total || 0);
      })
      .catch((err) => setError(apiError(err, "Could not load payments")))
      .finally(() => setLoading(false));
  }, [page]);

  return (
    <div className="space-y-3">
      <div className="card p-4 max-w-xs">
        <div className="text-[11px] font-bold uppercase text-slate-500">Received in total</div>
        <div className="text-xl font-extrabold text-navy-900 tabular">{rupee(total)}</div>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="card overflow-hidden">
        {loading ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>No payments recorded yet.</Empty>
        ) : (
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>Shop</th>
                  <th className={th}>Method</th>
                  <th className={th}>Reference</th>
                  <th className={`${th} text-right`}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className={`${td} whitespace-nowrap`}>{dateIN(p.paid_on)}</td>
                    <td className={td}>
                      {p.shop?.name || "—"} <span className="font-mono text-[11px] text-slate-400">{p.shop?.code}</span>
                      {p.notes && <div className="text-xs text-slate-400">{p.notes}</div>}
                    </td>
                    <td className={td}>{METHOD[p.method] || p.method}</td>
                    <td className={`${td} font-mono text-xs`}>{p.reference || "—"}</td>
                    <td className={`${td} text-right font-bold tabular`}>{rupee(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
        <Pager page={page} limit={25} total={count} onPage={setPage} />
      </div>
    </div>
  );
}
