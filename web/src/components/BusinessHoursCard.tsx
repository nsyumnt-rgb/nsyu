import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client";
import { useAuthStore } from "../store/authStore";
import {
  DAY_KEYS,
  DAY_LABELS,
  formatTime,
  hoursStatus,
  normalizeBusinessHours,
  upcomingHolidays,
  validateBusinessHours,
  type BusinessHours,
  type DayKey,
} from "../utils/businessHours";

/**
 * Settings → Shop: working days, opening and closing time for each day, lunch
 * break, holidays and "temporarily closed". Saved to the shop on the server
 * (shop.settings.businessHours) and shown to customers on the shop's page.
 */
export default function BusinessHoursCard() {
  const rawShopId = useAuthStore((s) => s.shopId);
  const activeShop = useAuthStore((s) => s.activeShop);
  const setActiveShop = useAuthStore((s) => s.setActiveShop);
  const accountType = useAuthStore((s) => s.accountType);
  const owner = useAuthStore((s) => s.owner);
  const isOwner = accountType === "owner" || accountType === "super_admin" || Boolean(owner);
  const shopId = rawShopId || activeShop?.id || null;

  const [hours, setHours] = useState<BusinessHours>(() => normalizeBusinessHours(activeShop?.settings?.businessHours));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [newHoliday, setNewHoliday] = useState({ date: "", note: "" });

  // Load the saved hours for this shop.
  useEffect(() => {
    if (!shopId) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    api
      .get(`/shops/${shopId}/settings`)
      .then((res) => {
        if (alive) setHours(normalizeBusinessHours(res.data?.data?.businessHours));
      })
      .catch(() => {
        /* keep what we have */
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [shopId]);

  const change = (fn: (h: BusinessHours) => BusinessHours) => {
    setHours((h) => fn(structuredClone(h)));
    setDone(false);
    setError(null);
  };

  const setDay = (k: DayKey, patch: Partial<BusinessHours["days"][DayKey]>) =>
    change((h) => {
      h.days[k] = { ...h.days[k], ...patch };
      return h;
    });

  const copyToAll = (from: DayKey) =>
    change((h) => {
      for (const k of DAY_KEYS) if (h.days[k].open) h.days[k] = { ...h.days[k], from: h.days[from].from, to: h.days[from].to };
      return h;
    });

  const addHoliday = () => {
    if (!newHoliday.date) return;
    change((h) => {
      h.holidays = [...h.holidays.filter((x) => x.date !== newHoliday.date), { date: newHoliday.date, note: newHoliday.note.trim() }].sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      return h;
    });
    setNewHoliday({ date: "", note: "" });
  };

  async function save() {
    if (!shopId) return;
    const problem = validateBusinessHours(hours);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Past holidays are dropped on save so the list stays short.
      const clean = { ...hours, holidays: upcomingHolidays(hours) };
      const res = await api.put(`/shops/${shopId}/settings`, { businessHours: clean });
      const saved = res.data?.data;
      setHours(normalizeBusinessHours(saved?.businessHours ?? clean));
      if (activeShop && saved) setActiveShop({ ...activeShop, settings: saved });
      setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save business hours. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  const status = hoursStatus(hours);
  const pill =
    status.state === "open"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : status.state === "lunch"
        ? "bg-amber-50 text-amber-700 border-amber-200"
        : "bg-rose-50 text-rose-700 border-rose-200";
  const disabled = !isOwner || saving || loading;
  const timeInput = "px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 font-mono bg-white disabled:bg-slate-50 disabled:text-slate-400";
  const holidays = upcomingHolidays(hours);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center text-lg">🕘</div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Business Hours</h2>
            <p className="text-xs text-slate-500">
              Working days, timings, lunch break and holidays. Customers see these on your shop page.
            </p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[12px] font-semibold ${pill}`} title="Right now, as customers see it">
          <span className="w-1.5 h-1.5 rounded-full bg-current" />
          {status.label}
          {status.detail && <span className="font-normal opacity-80">· {status.detail}</span>}
        </span>
      </div>

      {!isOwner && <p className="text-[12px] text-slate-500">Only the shop owner can change business hours.</p>}

      {/* Temporarily closed */}
      <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 cursor-pointer">
        <input
          type="checkbox"
          className="mt-0.5 w-4 h-4 accent-rose-600"
          checked={hours.tempClosed}
          disabled={disabled}
          onChange={(e) => change((h) => ({ ...h, tempClosed: e.target.checked }))}
        />
        <span className="flex-1 min-w-0">
          <span className="block text-[13px] font-semibold text-slate-800">Temporarily closed</span>
          <span className="block text-[12px] text-slate-500">Shows the shop as closed until you switch this off, whatever the timings say.</span>
          {hours.tempClosed && (
            <input
              type="text"
              maxLength={120}
              disabled={disabled}
              value={hours.tempClosedNote || ""}
              onChange={(e) => change((h) => ({ ...h, tempClosedNote: e.target.value }))}
              placeholder="Reason for customers (optional), e.g. Renovation, back on 15 Dec"
              className="mt-2 w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
            />
          )}
        </span>
      </label>

      {/* Working days & timings */}
      <div>
        <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Working days &amp; timings</h3>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {DAY_KEYS.map((k) => {
            const d = hours.days[k];
            return (
              <div key={k} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 sm:px-4 py-2.5">
                <label className="flex items-center gap-2.5 w-32 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-emerald-600" checked={d.open} disabled={disabled} onChange={(e) => setDay(k, { open: e.target.checked })} />
                  <span className={`text-[13px] font-semibold ${d.open ? "text-slate-800" : "text-slate-400"}`}>{DAY_LABELS[k]}</span>
                </label>
                {d.open ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="time" aria-label={`${DAY_LABELS[k]} opening time`} className={timeInput} value={d.from} disabled={disabled} onChange={(e) => setDay(k, { from: e.target.value })} />
                    <span className="text-[12px] text-slate-400">to</span>
                    <input type="time" aria-label={`${DAY_LABELS[k]} closing time`} className={timeInput} value={d.to} disabled={disabled} onChange={(e) => setDay(k, { to: e.target.value })} />
                    <button
                      type="button"
                      onClick={() => copyToAll(k)}
                      disabled={disabled}
                      className="text-[11.5px] font-semibold text-blue-600 hover:text-blue-800 disabled:text-slate-300 px-1.5"
                      title="Use these timings for every working day"
                    >
                      Apply to all days
                    </button>
                  </div>
                ) : (
                  <span className="text-[12px] font-semibold text-rose-500">Closed</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Lunch break */}
      <div className="rounded-xl border border-slate-200 px-4 py-3 space-y-2">
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            className="w-4 h-4 accent-amber-500"
            checked={hours.lunch.enabled}
            disabled={disabled}
            onChange={(e) => change((h) => ({ ...h, lunch: { ...h.lunch, enabled: e.target.checked } }))}
          />
          <span className="text-[13px] font-semibold text-slate-800">Lunch break</span>
          <span className="text-[12px] text-slate-500">Same time on every working day</span>
        </label>
        {hours.lunch.enabled && (
          <div className="flex flex-wrap items-center gap-2 pl-6">
            <input type="time" aria-label="Lunch break starts" className={timeInput} value={hours.lunch.from} disabled={disabled} onChange={(e) => change((h) => ({ ...h, lunch: { ...h.lunch, from: e.target.value } }))} />
            <span className="text-[12px] text-slate-400">to</span>
            <input type="time" aria-label="Lunch break ends" className={timeInput} value={hours.lunch.to} disabled={disabled} onChange={(e) => change((h) => ({ ...h, lunch: { ...h.lunch, to: e.target.value } }))} />
            <span className="text-[12px] text-slate-500">
              ({formatTime(hours.lunch.from)} – {formatTime(hours.lunch.to)})
            </span>
          </div>
        )}
      </div>

      {/* Holidays */}
      <div className="rounded-xl border border-slate-200 px-4 py-3 space-y-3">
        <div>
          <h3 className="text-[13px] font-semibold text-slate-800">Holidays</h3>
          <p className="text-[12px] text-slate-500">Days the shop stays closed, like Diwali or a family function.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" aria-label="Holiday date" min={today} className={timeInput} value={newHoliday.date} disabled={disabled} onChange={(e) => setNewHoliday((n) => ({ ...n, date: e.target.value }))} />
          <input
            type="text"
            maxLength={80}
            aria-label="Holiday reason"
            placeholder="Reason (optional)"
            className="flex-1 min-w-[160px] px-3 py-1.5 text-xs rounded-lg border border-slate-200"
            value={newHoliday.note}
            disabled={disabled}
            onChange={(e) => setNewHoliday((n) => ({ ...n, note: e.target.value }))}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addHoliday())}
          />
          <button type="button" onClick={addHoliday} disabled={disabled || !newHoliday.date} className="btn-secondary btn-sm">
            Add holiday
          </button>
        </div>
        {holidays.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {holidays.map((x) => (
              <li key={x.date} className="inline-flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-full bg-rose-50 border border-rose-100 text-[12px] text-rose-800">
                <span className="font-semibold">
                  {new Date(`${x.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                </span>
                {x.note && <span className="text-rose-700/80">· {x.note}</span>}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => change((h) => ({ ...h, holidays: h.holidays.filter((y) => y.date !== x.date) }))}
                  className="w-5 h-5 rounded-full hover:bg-rose-100 text-rose-600 leading-none"
                  aria-label={`Remove holiday ${x.date}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12px] text-slate-400">No upcoming holidays.</p>
        )}
      </div>

      {error && <p className="text-[12.5px] text-rose-600 font-medium">{error}</p>}
      {done && <p className="text-[12.5px] text-emerald-700 font-medium">✓ Business hours saved. Customers now see the new timings.</p>}

      {isOwner && (
        <div className="flex justify-end">
          <button type="button" onClick={save} disabled={disabled} className="btn-primary">
            {saving ? "Saving…" : "Save business hours"}
          </button>
        </div>
      )}
    </section>
  );
}
