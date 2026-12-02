/** Small "Product details updated at …" line shown on product screens. */
export default function LastRefreshed({ at, minutes, className = "" }: { at: Date | null; minutes: number; className?: string }) {
  if (!at) return null;
  const time = at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  return (
    <p className={`inline-flex items-center gap-1.5 text-[11.5px] text-slate-500 ${className}`} title="Change this in Settings → Shop → Product Auto-Refresh">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
      Last refreshed: <span className="font-semibold text-slate-700 tabular">{time}</span>
      <span className="text-slate-400">· {minutes ? `auto every ${minutes} min` : "auto-refresh off"}</span>
    </p>
  );
}
