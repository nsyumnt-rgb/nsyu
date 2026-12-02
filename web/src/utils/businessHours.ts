/**
 * Shop business hours: working days, opening/closing time per day, a lunch
 * break, holidays and a "temporarily closed" switch. Stored on the server in
 * shop.settings.businessHours and read by the Settings page and the public
 * shop page. Times are "HH:MM" (24h) in Indian time.
 */

export type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface DayHours {
  open: boolean;
  from: string;
  to: string;
}

export interface Holiday {
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface BusinessHours {
  days: Record<DayKey, DayHours>;
  lunch: { enabled: boolean; from: string; to: string };
  holidays: Holiday[];
  tempClosed: boolean;
  tempClosedNote?: string;
}

export const DAY_KEYS: DayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const DAY_LABELS: Record<DayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function defaultBusinessHours(): BusinessHours {
  const days = {} as Record<DayKey, DayHours>;
  for (const k of DAY_KEYS) days[k] = { open: k !== "sun", from: "09:30", to: "21:30" };
  return { days, lunch: { enabled: false, from: "13:30", to: "14:30" }, holidays: [], tempClosed: false, tempClosedNote: "" };
}

/** Turns whatever is stored (or nothing) into a complete, safe BusinessHours. */
export function normalizeBusinessHours(raw: unknown): BusinessHours {
  const base = defaultBusinessHours();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as any;
  for (const k of DAY_KEYS) {
    const d = r.days?.[k];
    if (d && typeof d === "object") {
      base.days[k] = {
        open: Boolean(d.open),
        from: TIME_RE.test(d.from) ? d.from : base.days[k].from,
        to: TIME_RE.test(d.to) ? d.to : base.days[k].to,
      };
    }
  }
  if (r.lunch && typeof r.lunch === "object") {
    base.lunch = {
      enabled: Boolean(r.lunch.enabled),
      from: TIME_RE.test(r.lunch.from) ? r.lunch.from : base.lunch.from,
      to: TIME_RE.test(r.lunch.to) ? r.lunch.to : base.lunch.to,
    };
  }
  if (Array.isArray(r.holidays)) {
    base.holidays = r.holidays
      .filter((h: any) => h && DATE_RE.test(String(h.date)))
      .map((h: any) => ({ date: String(h.date), note: h.note ? String(h.note).slice(0, 80) : "" }))
      .sort((a: Holiday, b: Holiday) => a.date.localeCompare(b.date));
  }
  base.tempClosed = Boolean(r.tempClosed);
  base.tempClosedNote = r.tempClosedNote ? String(r.tempClosedNote).slice(0, 120) : "";
  return base;
}

/** Returns a message for the first problem, or null when the hours make sense. */
export function validateBusinessHours(h: BusinessHours): string | null {
  const openDays = DAY_KEYS.filter((k) => h.days[k].open);
  if (openDays.length === 0 && !h.tempClosed) return "Pick at least one working day, or switch on Temporarily closed.";
  for (const k of openDays) {
    const d = h.days[k];
    if (!TIME_RE.test(d.from) || !TIME_RE.test(d.to)) return `Enter both times for ${DAY_LABELS[k]}.`;
    if (d.to <= d.from) return `${DAY_LABELS[k]}: closing time must be after opening time.`;
  }
  if (h.lunch.enabled) {
    if (!TIME_RE.test(h.lunch.from) || !TIME_RE.test(h.lunch.to)) return "Enter both lunch break times.";
    if (h.lunch.to <= h.lunch.from) return "Lunch break must end after it starts.";
    const outside = openDays.find((k) => h.lunch.from < h.days[k].from || h.lunch.to > h.days[k].to);
    if (outside) return `Lunch break is outside ${DAY_LABELS[outside]}'s opening hours.`;
  }
  return null;
}

/** "13:30" → "1:30 PM" */
export function formatTime(t: string): string {
  if (!TIME_RE.test(t)) return t;
  const [h, m] = t.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

/** Day, date and time right now in India, whatever the viewer's own clock zone. */
function nowInIndia(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  const day = get("weekday").toLowerCase().slice(0, 3) as DayKey;
  return { day, date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

export type HoursState = "open" | "lunch" | "closed";

/** Whether the shop is open at `now`, with a short customer-facing line. */
export function hoursStatus(h: BusinessHours, now = new Date()): { state: HoursState; label: string; detail: string } {
  const { day, date, time } = nowInIndia(now);
  if (h.tempClosed) {
    return { state: "closed", label: "Temporarily closed", detail: h.tempClosedNote || "" };
  }
  const holiday = h.holidays.find((x) => x.date === date);
  if (holiday) return { state: "closed", label: "Closed today", detail: holiday.note || "Holiday" };

  const today = h.days[day];
  if (today?.open && time >= today.from && time < today.to) {
    if (h.lunch.enabled && time >= h.lunch.from && time < h.lunch.to) {
      return { state: "lunch", label: "Lunch break", detail: `Back at ${formatTime(h.lunch.to)}` };
    }
    const closesSoonAt = h.lunch.enabled && time < h.lunch.from && h.lunch.from > today.from ? h.lunch.from : today.to;
    return { state: "open", label: "Open now", detail: `${closesSoonAt === today.to ? "Closes" : "Lunch break"} at ${formatTime(closesSoonAt)}` };
  }
  if (today?.open && time < today.from) {
    return { state: "closed", label: "Closed now", detail: `Opens today at ${formatTime(today.from)}` };
  }
  // Find the next working day (skipping holidays) within two weeks.
  const idx = DAY_KEYS.indexOf(day);
  const base = new Date(`${date}T00:00:00Z`);
  for (let i = 1; i <= 14; i++) {
    const k = DAY_KEYS[(idx + i) % 7];
    const d = new Date(base.getTime() + i * 86400000).toISOString().slice(0, 10);
    if (h.days[k].open && !h.holidays.some((x) => x.date === d)) {
      const when = i === 1 ? "tomorrow" : DAY_LABELS[k];
      return { state: "closed", label: "Closed now", detail: `Opens ${when} at ${formatTime(h.days[k].from)}` };
    }
  }
  return { state: "closed", label: "Closed now", detail: "" };
}

/** Week rows for display, e.g. [{ days: "Mon – Sat", hours: "9:30 AM – 9:30 PM" }, { days: "Sun", hours: "Closed" }]. */
export function weekSummary(h: BusinessHours): { days: string; hours: string }[] {
  const rows: { keys: DayKey[]; hours: string }[] = [];
  for (const k of DAY_KEYS) {
    const d = h.days[k];
    const hours = d.open ? `${formatTime(d.from)} – ${formatTime(d.to)}` : "Closed";
    const last = rows[rows.length - 1];
    if (last && last.hours === hours) last.keys.push(k);
    else rows.push({ keys: [k], hours });
  }
  const short = (k: DayKey) => DAY_LABELS[k].slice(0, 3);
  return rows.map((r) => ({
    days: r.keys.length === 1 ? short(r.keys[0]) : `${short(r.keys[0])} – ${short(r.keys[r.keys.length - 1])}`,
    hours: r.hours,
  }));
}

/** Upcoming holidays only (today onwards, India date). */
export function upcomingHolidays(h: BusinessHours, now = new Date()): Holiday[] {
  const { date } = nowInIndia(now);
  return h.holidays.filter((x) => x.date >= date);
}
