import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AdminNotifications from "./AdminNotifications";
import { fetchAdminSettings, saveAdminSettings, changeAdminPassword, apiError, type PlatformSettings } from "../../api/adminPlatform";
import { Field, Loading, Notice, PageHead, Pill, Tabs } from "../../components/admin/AdminUi";

type Tab = "general" | "notifications" | "security";

export default function AdminSettings() {
  const [params, setParams] = useSearchParams();
  const tab = (["general", "notifications", "security"].includes(params.get("tab") || "") ? params.get("tab") : "general") as Tab;
  return (
    <div className="space-y-5">
      {tab !== "notifications" && <PageHead eyebrow="Platform" title="Platform Settings" subtitle="Sign-ups, shop approval, announcements, notifications and your admin password" />}
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        tabs={[
          { key: "general", label: "General" },
          { key: "notifications", label: "Notifications" },
          { key: "security", label: "Security" },
        ]}
      />
      {tab === "general" && <General />}
      {tab === "notifications" && <AdminNotifications />}
      {tab === "security" && <Security />}
    </div>
  );
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <div className="text-sm font-semibold text-slate-800">{label}</div>
        <div className="text-xs text-slate-500">{hint}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full shrink-0 transition ${checked ? "bg-emerald-500" : "bg-slate-300"}`}
      >
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}

function General() {
  const [form, setForm] = useState<PlatformSettings | null>(null);
  const [system, setSystem] = useState<{ emailRelay: boolean; whatsappAppConfigured: boolean; database: string; nodeEnv: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminSettings()
      .then((r) => {
        setForm(r.data.data.settings);
        setSystem(r.data.data.system);
      })
      .catch((err) => setError(apiError(err, "Could not load settings")));
  }, []);

  if (!form) return error ? <Notice kind="error">{error}</Notice> : <Loading />;
  const set = <K extends keyof PlatformSettings>(k: K, v: PlatformSettings[K]) => setForm({ ...form, [k]: v });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setError(null);
    try {
      const r = await saveAdminSettings(form);
      setForm(r.data.data);
      setMsg("Settings saved.");
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-5 max-w-3xl">
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice kind="ok">{msg}</Notice>}
      <section className="card p-5 space-y-3">
        <h2 className="text-base font-bold text-navy-900">Platform details</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Platform name">
            <input className="input h-10 text-sm w-full" value={form.platform_name} onChange={(e) => set("platform_name", e.target.value)} maxLength={60} required />
          </Field>
          <Field label="Support phone">
            <input className="input h-10 text-sm w-full" type="tel" value={form.support_phone} onChange={(e) => set("support_phone", e.target.value)} maxLength={20} />
          </Field>
          <Field label="Support email">
            <input className="input h-10 text-sm w-full" type="email" value={form.support_email} onChange={(e) => set("support_email", e.target.value)} />
          </Field>
        </div>
      </section>

      <section className="card px-5 py-2 divide-y divide-slate-100">
        <Toggle checked={form.allow_shop_signup} onChange={(v) => set("allow_shop_signup", v)} label="Allow new sign-ups" hint="When off, nobody can create a new owner account from the website or app." />
        <Toggle
          checked={form.auto_approve_shops}
          onChange={(v) => set("auto_approve_shops", v)}
          label="Approve new shops automatically"
          hint="When on, new shops go live at once. When off, they wait in Shops for your approval."
        />
      </section>

      <section className="card p-5 space-y-2">
        <h2 className="text-base font-bold text-navy-900">Announcement</h2>
        <Field label="Shown at the top of every shop's dashboard" hint="Leave empty to show nothing. Up to 500 characters.">
          <textarea className="input text-sm w-full min-h-[80px] py-2" value={form.announcement} onChange={(e) => set("announcement", e.target.value)} maxLength={500} placeholder="e.g. The app will be down for maintenance on Sunday 2–3 AM." />
        </Field>
      </section>

      <div className="flex justify-end">
        <button type="submit" className="btn-primary text-sm px-5 disabled:opacity-50" disabled={saving}>
          {saving ? "Saving…" : "Save settings"}
        </button>
      </div>

      {system && (
        <section className="card p-5">
          <h2 className="text-base font-bold text-navy-900 mb-2">System status</h2>
          <ul className="text-sm divide-y divide-slate-100">
            <li className="py-2 flex justify-between gap-3">
              <span>Email relay (needed to send shop emails from Render)</span>
              <Pill value={system.emailRelay ? "active" : "expired"} label={system.emailRelay ? "Set up" : "Not set up"} />
            </li>
            <li className="py-2 flex justify-between gap-3">
              <span>WhatsApp app secret (checks delivery updates)</span>
              <Pill value={system.whatsappAppConfigured ? "active" : "none"} label={system.whatsappAppConfigured ? "Set up" : "Not set"} />
            </li>
            <li className="py-2 flex justify-between gap-3">
              <span>Database</span>
              <span className="font-mono text-xs">{system.database}</span>
            </li>
            <li className="py-2 flex justify-between gap-3">
              <span>Environment</span>
              <span className="font-mono text-xs">{system.nodeEnv}</span>
            </li>
          </ul>
        </section>
      )}
    </form>
  );
}

function Security() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setError(null);
    if (next !== confirm) {
      setError("The two new passwords don't match.");
      return;
    }
    setSaving(true);
    try {
      await changeAdminPassword(current, next);
      setMsg("Password changed. Use the new password next time you sign in.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="card p-5 space-y-3 max-w-md">
      <h2 className="text-base font-bold text-navy-900">Change your admin password</h2>
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice kind="ok">{msg}</Notice>}
      <Field label="Current password">
        <input className="input h-10 text-sm w-full" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </Field>
      <Field label="New password" hint="At least 8 characters, with letters and numbers">
        <input className="input h-10 text-sm w-full" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} minLength={8} required />
      </Field>
      <Field label="New password again">
        <input className="input h-10 text-sm w-full" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={8} required />
      </Field>
      <div className="flex justify-end">
        <button type="submit" className="btn-primary btn-sm text-xs disabled:opacity-50" disabled={saving}>
          {saving ? "Changing…" : "Change password"}
        </button>
      </div>
    </form>
  );
}
