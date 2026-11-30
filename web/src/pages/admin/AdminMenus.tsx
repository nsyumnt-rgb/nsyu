import { useEffect, useMemo, useState } from "react";
import { fetchAdminMenus, saveAdminGlobalMenus, saveAdminShopMenus, apiError, type AdminMenuData } from "../../api/adminPlatform";
import { Loading, Notice, PageHead, Pill } from "../../components/admin/AdminUi";

/** Switch shop menus (POS Billing, Orders, Reports…) on or off — for every shop or one shop. */
export default function AdminMenus() {
  const [data, setData] = useState<AdminMenuData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shopId, setShopId] = useState<number | "">("");
  const [shopQ, setShopQ] = useState("");

  const load = () =>
    fetchAdminMenus()
      .then((r) => setData(r.data.data))
      .catch((err) => setError(apiError(err, "Could not load menus")));

  useEffect(() => {
    load();
  }, []);

  const shop = useMemo(() => data?.shops.find((s) => s.id === shopId) || null, [data, shopId]);
  const shopsFiltered = useMemo(() => {
    const t = shopQ.trim().toLowerCase();
    return (data?.shops || []).filter((s) => !t || `${s.name} ${s.code}`.toLowerCase().includes(t));
  }, [data, shopQ]);
  const shopsWithLocks = (data?.shops || []).filter((s) => s.locked.length > 0);

  const toggleGlobal = async (code: string) => {
    if (!data) return;
    const next = data.global.includes(code) ? data.global.filter((c) => c !== code) : [...data.global, code];
    if (!data.global.includes(code) && !window.confirm("Switch this menu off for EVERY shop? Owners and staff won't be able to open it.")) return;
    setSaving(true);
    setMsg(null);
    setError(null);
    try {
      await saveAdminGlobalMenus(next);
      setMsg("Saved. Shops see the change the next time their app loads.");
      await load();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleShop = async (code: string) => {
    if (!shop) return;
    const next = shop.locked.includes(code) ? shop.locked.filter((c) => c !== code) : [...shop.locked, code];
    setSaving(true);
    setMsg(null);
    setError(null);
    try {
      await saveAdminShopMenus(shop.id, next);
      setMsg(`Saved for ${shop.name}.`);
      await load();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  if (!data) return error ? <Notice kind="error">{error}</Notice> : <Loading />;

  return (
    <div className="space-y-5">
      <PageHead
        eyebrow="Control"
        title="Menu Management"
        subtitle="Turn shop menus on or off. A switched-off menu disappears for the owner and staff, and its screens stop working."
      />
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice kind="ok">{msg}</Notice>}

      <section className="card p-5 space-y-3">
        <div>
          <h2 className="text-base font-bold text-navy-900">All shops</h2>
          <p className="text-xs text-slate-500">Menus switched off here are off for every shop on the platform.</p>
        </div>
        <MenuGrid menus={data.menus} offCodes={data.global} onToggle={toggleGlobal} disabled={saving} />
      </section>

      <section className="card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
          <div>
            <h2 className="text-base font-bold text-navy-900">One shop</h2>
            <p className="text-xs text-slate-500">Switch menus off only for a chosen shop.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input className="input h-10 text-sm bg-white w-44" placeholder="Find shop" value={shopQ} onChange={(e) => setShopQ(e.target.value)} />
            <select className="input h-10 text-sm bg-white min-w-[200px]" value={shopId} onChange={(e) => setShopId(e.target.value ? Number(e.target.value) : "")}>
              <option value="">Choose a shop…</option>
              {shopsFiltered.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code}){s.locked.length ? ` · ${s.locked.length} off` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
        {shop ? (
          <>
            <div className="flex items-center gap-2 text-sm">
              <b>{shop.name}</b> <span className="font-mono text-xs text-slate-400">{shop.code}</span> <Pill value={shop.status} />
            </div>
            <MenuGrid menus={data.menus} offCodes={shop.locked} inheritedOff={data.global} onToggle={toggleShop} disabled={saving} />
          </>
        ) : (
          <p className="text-sm text-slate-400">Choose a shop to see its menus.</p>
        )}
      </section>

      {shopsWithLocks.length > 0 && (
        <section className="card p-5">
          <h2 className="text-base font-bold text-navy-900 mb-2">Shops with menus switched off</h2>
          <ul className="divide-y divide-slate-100">
            {shopsWithLocks.map((s) => (
              <li key={s.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <b>{s.name}</b> <span className="font-mono text-xs text-slate-400">{s.code}</span>
                </span>
                <span className="flex flex-wrap gap-1.5 items-center">
                  {s.locked.map((c) => (
                    <span key={c} className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold">
                      {data.menus.find((m) => m.code === c)?.label || c}
                    </span>
                  ))}
                  <button type="button" className="text-xs font-bold text-brand-700 hover:underline ml-1" onClick={() => setShopId(s.id)}>
                    Edit
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function MenuGrid({
  menus,
  offCodes,
  inheritedOff = [],
  onToggle,
  disabled,
}: {
  menus: AdminMenuData["menus"];
  offCodes: string[];
  inheritedOff?: string[];
  onToggle: (code: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
      {menus.map((m) => {
        const inherited = inheritedOff.includes(m.code);
        const on = !offCodes.includes(m.code) && !inherited;
        return (
          <div key={m.code} className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${on ? "border-border bg-white" : "border-rose-200 bg-rose-50/50"}`}>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-800">{m.label}</div>
              <div className="text-[11px] text-slate-500 truncate">{inherited ? "Off for all shops" : m.description}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label={`${m.label} ${on ? "on" : "off"}`}
              disabled={disabled || inherited}
              onClick={() => onToggle(m.code)}
              className={`relative w-11 h-6 rounded-full shrink-0 transition disabled:opacity-50 ${on ? "bg-emerald-500" : "bg-slate-300"}`}
            >
              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
