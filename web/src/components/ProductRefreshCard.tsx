import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client";
import { useAuthStore } from "../store/authStore";
import { PRODUCT_REFRESH_OPTIONS, productRefreshMinutes } from "../hooks/useProductAutoRefresh";

const label = (m: number) => (m === 0 ? "Off (refresh by hand)" : m === 1 ? "Every 1 minute" : `Every ${m} minutes`);

/**
 * Settings → Shop: how often Billing, Products and Inventory (website and
 * phone app) fetch product details again. Default every 5 minutes.
 */
export default function ProductRefreshCard() {
  const rawShopId = useAuthStore((s) => s.shopId);
  const activeShop = useAuthStore((s) => s.activeShop);
  const setActiveShop = useAuthStore((s) => s.setActiveShop);
  const accountType = useAuthStore((s) => s.accountType);
  const owner = useAuthStore((s) => s.owner);
  const isOwner = accountType === "owner" || accountType === "super_admin" || Boolean(owner);
  const shopId = rawShopId || activeShop?.id || null;

  const [minutes, setMinutes] = useState(() => productRefreshMinutes(activeShop?.settings));
  const [savedMinutes, setSavedMinutes] = useState(minutes);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!shopId) {
      setLoading(false);
      return;
    }
    let alive = true;
    api
      .get(`/shops/${shopId}/settings`)
      .then((res) => {
        if (!alive) return;
        const m = productRefreshMinutes(res.data?.data);
        setMinutes(m);
        setSavedMinutes(m);
      })
      .catch(() => {
        /* keep what we have */
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [shopId]);

  async function save() {
    if (!shopId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.put(`/shops/${shopId}/settings`, { productRefreshMinutes: minutes });
      const saved = res.data?.data;
      const m = productRefreshMinutes(saved ?? { productRefreshMinutes: minutes });
      setMinutes(m);
      setSavedMinutes(m);
      if (activeShop && saved) setActiveShop({ ...activeShop, settings: saved });
      setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center text-lg">🔄</div>
        <div>
          <h2 className="text-base font-bold text-slate-900">Product Auto-Refresh</h2>
          <p className="text-xs text-slate-500">
            How often Billing, Products and Inventory get the latest product details (price, stock, new items) on the website and phone app.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px]">
          <label htmlFor="product-refresh" className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
            Refresh product details
          </label>
          <select
            id="product-refresh"
            value={minutes}
            disabled={!isOwner || loading || saving}
            onChange={(e) => {
              setMinutes(Number(e.target.value));
              setDone(false);
              setError(null);
            }}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 disabled:text-slate-400"
          >
            {PRODUCT_REFRESH_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {label(m)}
                {m === 5 ? " (default)" : ""}
              </option>
            ))}
          </select>
        </div>
        {isOwner && (
          <button type="button" onClick={save} disabled={saving || loading || minutes === savedMinutes} className="btn-primary btn-sm">
            {saving ? "Saving…" : "Save"}
          </button>
        )}
        {done && <span className="text-[12.5px] font-semibold text-emerald-700">✓ Saved</span>}
      </div>
      {!isOwner && <p className="text-[12px] text-slate-500">Only the shop owner can change this.</p>}
      {error && <p className="text-[12.5px] text-rose-600">{error}</p>}
    </section>
  );
}
