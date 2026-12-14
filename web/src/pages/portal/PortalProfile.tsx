import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePortalStore } from "../../store/portalStore";
import {
  updatePortalProfileApi,
  getPortalProfileApi,
  logoutCustomerApi,
  changePortalPasswordApi,
  listPortalAddressesApi,
  createPortalAddressApi,
  deletePortalAddressApi,
  deletePortalAccountApi,
} from "../../api/portal";
import { apiErrorMessage } from "../../api/client";
import { getPortalMessagePrefsApi, updatePortalMessagePrefsApi, type PortalMessagePrefs } from "../../api/portal";
import { Switch } from "../../components/ui";
import { markLoggedOut } from "../../utils/afterLogout";

export default function PortalProfile() {
  const navigate = useNavigate();
  const customer = usePortalStore((s) => s.customer);
  const updateCustomerProfile = usePortalStore((s) => s.updateCustomerProfile);

  const [name, setName] = useState(customer?.name || "");
  const [email, setEmail] = useState(customer?.email || "");
  const [address, setAddress] = useState(customer?.address || "");
  const [gstin, setGstin] = useState(customer?.gstin || "");
  const [whatsapp, setWhatsapp] = useState(customer?.whatsappNumber || "");

  // Fill the form from the latest saved profile (the page can open before it has loaded).
  useEffect(() => {
    getPortalProfileApi()
      .then((c) => {
        if (!c) return;
        setName(c.name || "");
        setEmail(c.email || "");
        setAddress(c.address || "");
        setGstin(c.gstin || "");
        setWhatsapp(c.whatsappNumber || "");
      })
      .catch(() => {});
  }, []);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(false);

    if (name.trim().length < 2) {
      setError("Please enter your name");
      setSaving(false);
      return;
    }
    try {
      // Empty strings are sent on purpose: they clear an optional field.
      const res = await updatePortalProfileApi({
        name: name.trim(),
        email: email.trim(),
        address: address.trim(),
        gstin: gstin.replace(/\s+/g, "").toUpperCase(),
        whatsappNumber: whatsapp.trim(),
      });
      const d = res?.data || {};
      setName(d.name ?? name);
      setGstin(d.gstin || "");
      updateCustomerProfile({
        name: d.name ?? name,
        email: d.email ?? null,
        address: d.address ?? null,
        gstin: d.gstin ?? null,
        whatsappNumber: d.whatsappNumber ?? "",
      });
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    markLoggedOut();
    await logoutCustomerApi();
    navigate("/", { replace: true });
  };

  const balance = Number(customer?.currentBalance ?? 0);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-5 md:p-6 shadow-sm border border-slate-100 flex items-center justify-between">
        <div>
          <h1 className="page-title">Profile & Shop Settings</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage your contact details and view linked shop information.</p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl text-xs transition border border-rose-200"
        >
          Sign Out
        </button>
      </div>

      {success && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <span>✓ Profile information updated successfully.</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <span>{error}</span>
        </div>
      )}

      {/* Account Info Form */}
      <form onSubmit={handleSave} className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-5">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider pb-2 border-b border-slate-100">
          Account Information
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              Full Name / Business Name
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sharma Electronics"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">Shown on your bills from this shop</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
              Verified Mobile Number
            </label>
            <input
              type="text"
              disabled
              value={customer?.phone ? `+91 ${customer.phone}` : ""}
              className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 cursor-not-allowed"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">Login number. Ask the shop to change it.</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              GSTIN (optional)
            </label>
            <input
              type="text"
              maxLength={15}
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              placeholder="22AAAAA0000A1Z5"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono uppercase text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">15 characters. Printed on your GST bills.</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
              Current Ledger Balance
            </label>
            <div
              className={`px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-black ${
                balance > 0 ? "text-rose-600" : balance < 0 ? "text-emerald-600" : "text-slate-800"
              }`}
            >
              ₹{Math.abs(balance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              <span className="text-xs font-normal text-slate-500 ml-1.5">
                ({balance > 0 ? "Due to shop" : balance < 0 ? "Advance credit" : "Zero balance"})
              </span>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
            WhatsApp Number (optional)
          </label>
          <input
            type="tel"
            inputMode="tel"
            maxLength={20}
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder={customer?.phone ? "Same as login: " + customer.phone : "10-digit mobile number"}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
          />
          <span className="text-[10px] text-slate-400 mt-1 block">Only if your WhatsApp is on a different number. Leave empty to use your login number.</span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
            Email Address
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="e.g. sharma@example.com"
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
            Delivery / Billing Address
          </label>
          <textarea
            rows={3}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Shop address or home address for order deliveries..."
            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
          />
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-[#047857] hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow transition"
          >
            {saving ? "Saving Changes..." : "Save Profile Details"}
          </button>
        </div>
      </form>

      <SavedAddressesCard />
      <MessagePrefsCard />
      <ChangePasswordCard />
      <DeleteAccountCard />

      {/* Linked Shop Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider pb-2 border-b border-slate-100">
          Linked Shop Information
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <span className="text-slate-400 block">Shop Name</span>
            <span className="font-bold text-sm text-slate-800">{customer?.shop?.name}</span>
          </div>

          <div>
            <span className="text-slate-400 block">Shop Code</span>
            <span className="font-bold text-sm text-slate-800 font-mono uppercase">{customer?.shop?.code}</span>
          </div>

          <div>
            <span className="text-slate-400 block">Shop Helpline Phone</span>
            <span className="font-semibold text-slate-800">
              {customer?.shop?.phone ? `+91 ${customer.shop.phone}` : "—"}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block">Shop Email</span>
            <span className="font-semibold text-slate-800">{customer?.shop?.email || "—"}</span>
          </div>

          <div className="sm:col-span-2">
            <span className="text-slate-400 block">Shop Address</span>
            <span className="font-semibold text-slate-800">{customer?.shop?.address || "—"}</span>
          </div>
        </div>
      </div>
    </div>
  );
}


/** Change password (needs the current one). Other devices are signed out; this one stays signed in. */
function ChangePasswordCard() {
  const refreshToken = usePortalStore((st) => st.refreshToken);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (next.trim().length < 6) return setMsg({ ok: false, text: "New password must be at least 6 characters." });
    if (next !== confirm) return setMsg({ ok: false, text: "The new passwords don't match." });
    setBusy(true);
    try {
      const r = await changePortalPasswordApi({ currentPassword: current, newPassword: next, refreshToken });
      setMsg({ ok: true, text: r.message || "Password changed." });
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      setMsg({ ok: false, text: apiErrorMessage(err, "Could not change the password") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Change password</h2>
        <button type="button" onClick={() => setShow((v) => !v)} className="text-[12px] font-semibold text-brand-700 hover:underline">{show ? "Hide" : "Show"} passwords</button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <label className="block">
          <span className="label">Current password</span>
          <input type={show ? "text" : "password"} autoComplete="current-password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Leave empty if you only use OTP" />
        </label>
        <label className="block">
          <span className="label">New password</span>
          <input type={show ? "text" : "password"} autoComplete="new-password" minLength={6} required className="input" value={next} onChange={(e) => setNext(e.target.value)} placeholder="At least 6 characters" />
        </label>
        <label className="block">
          <span className="label">Confirm new password</span>
          <input type={show ? "text" : "password"} autoComplete="new-password" minLength={6} required className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
      </div>
      {msg && <p className={`text-[13px] rounded-lg px-3 py-2 ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{msg.text}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={busy} className="btn-primary">{busy ? "Saving…" : "Change password"}</button>
      </div>
    </form>
  );
}

function MessagePrefsCard() {
  const [p, setP] = useState<PortalMessagePrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getPortalMessagePrefsApi().then(setP).catch(() => setP(null));
  }, []);
  if (!p) return null;

  async function save() {
    if (!p) return;
    setBusy(true);
    setMsg(null);
    try {
      setP(await updatePortalMessagePrefsApi(p));
      setMsg({ ok: true, text: "Preferences saved" });
    } catch (err) {
      setMsg({ ok: false, text: apiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-4">
      <div className="pb-2 border-b border-slate-100">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Messages from the shop</h2>
        <p className="text-[12.5px] text-slate-500 mt-1">Choose how you get updates. You can use WhatsApp, email, both, or neither.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Order, bill & payment updates</div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Switch checked={p.allowWhatsapp} onChange={(v) => setP({ ...p, allowWhatsapp: v })} label="WhatsApp" />
            <Switch checked={p.allowEmail} onChange={(v) => setP({ ...p, allowEmail: v })} label="Email" />
          </div>
        </div>
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Offers & greetings</div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Switch checked={p.promoWhatsapp} onChange={(v) => setP({ ...p, promoWhatsapp: v })} label="WhatsApp" />
            <Switch checked={p.promoEmail} onChange={(v) => setP({ ...p, promoEmail: v })} label="Email" />
          </div>
        </div>
        <label className="block">
          <span className="label">Date of birth (optional)</span>
          <input type="date" className="input" value={p.dateOfBirth || ""} onChange={(e) => setP({ ...p, dateOfBirth: e.target.value })} />
        </label>
      </div>
      {msg && <p className={`text-[13px] rounded-lg px-3 py-2 ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{msg.text}</p>}
      <div className="flex justify-end">
        <button type="button" disabled={busy} onClick={save} className="btn-primary">{busy ? "Saving…" : "Save preferences"}</button>
      </div>
    </div>
  );
}

function SavedAddressesCard() {
  const [addrs, setAddrs] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ label: "Home", house_building: "", street_area: "", landmark: "", city: "", state: "", pincode: "" });
  const [err, setErr] = useState<string | null>(null);

  const load = () => listPortalAddressesApi().then(setAddrs).catch(() => setAddrs([]));
  useEffect(() => { load(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await createPortalAddressApi(form);
      setForm({ label: "Home", house_building: "", street_area: "", landmark: "", city: "", state: "", pincode: "" });
      setAdding(false);
      await load();
    } catch (error) {
      setErr(apiErrorMessage(error, "Could not save address"));
    }
  }

  return (
    <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Saved Delivery Addresses</h2>
        <button type="button" onClick={() => setAdding((v) => !v)} className="text-xs font-bold text-emerald-700 hover:underline">
          {adding ? "Cancel" : "+ Add Address"}
        </button>
      </div>
      {adding && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
          <input className="input" placeholder="Label (Home/Work)" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          <input className="input" placeholder="House / Building *" required value={form.house_building} onChange={(e) => setForm({ ...form, house_building: e.target.value })} />
          <input className="input sm:col-span-2" placeholder="Street / Area *" required value={form.street_area} onChange={(e) => setForm({ ...form, street_area: e.target.value })} />
          <input className="input" placeholder="City *" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          <input className="input" placeholder="State *" required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
          <input className="input" placeholder="Pincode *" required value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} />
          <input className="input" placeholder="Landmark (optional)" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} />
          {err && <p className="sm:col-span-2 text-xs text-rose-700 font-semibold">{err}</p>}
          <div className="sm:col-span-2 flex justify-end">
            <button type="submit" className="btn-primary">Save Address</button>
          </div>
        </form>
      )}
      {addrs.length === 0 ? (
        <p className="text-xs text-slate-500">No saved addresses yet.</p>
      ) : (
        <div className="space-y-2">
          {addrs.map((a) => (
            <div key={a.id} className="flex items-start justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/60 text-xs">
              <div>
                <span className="font-bold text-slate-900">{a.label}</span> · <span className="text-slate-600">{a.contact_name} ({a.contact_phone})</span>
                <p className="text-slate-600 mt-0.5">{a.house_building}, {a.street_area}, {a.city}, {a.state} - {a.pincode}</p>
              </div>
              <button
                type="button"
                onClick={() => deletePortalAddressApi(a.id).then(load).catch(() => {})}
                className="text-rose-600 hover:underline font-semibold ml-3 shrink-0"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DeleteAccountCard() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function handleDelete() {
    if (!window.confirm("Delete your customer portal account? Saved addresses, wishlist, and login credentials will be removed while shop billing history stays archived.")) {
      return;
    }
    setBusy(true);
    try {
      await deletePortalAccountApi("Self-service deletion");
      markLoggedOut();
      usePortalStore.getState().logoutCustomer();
      navigate("/", { replace: true });
    } catch {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl p-6 border border-rose-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h2 className="text-sm font-bold text-rose-800">Delete Customer Account</h2>
        <p className="text-xs text-slate-500 mt-0.5">Deactivate login access and clear saved profile data while retaining shop invoice records.</p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={handleDelete}
        className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold shrink-0"
      >
        {busy ? "Deleting..." : "Delete Account"}
      </button>
    </div>
  );
}
