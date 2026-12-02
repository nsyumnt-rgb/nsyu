import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getMarketShop, type MarketShopDetail } from "../../api/marketplace";
import { resolveAssetUrl } from "../../api/client";
import { hoursStatus, normalizeBusinessHours, upcomingHolidays, weekSummary, formatTime } from "../../utils/businessHours";
import ListingBrowser from "./ListingBrowser";

/* MultiShop wireframe 2 — one shop's storefront, using that shop's own categories. */
export default function MarketShop() {
  const { code = "" } = useParams();
  const [shop, setShop] = useState<MarketShopDetail | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    setShop(null);
    setMissing(false);
    getMarketShop(code).then(setShop).catch(() => setMissing(true));
  }, [code]);

  if (missing) {
    return (
      <div className="card p-12 text-center max-w-lg mx-auto">
        <h1 className="text-[18px] font-bold">Shop not found</h1>
        <p className="text-[13px] text-slate-500 mt-1">It may be closed or no longer on the marketplace.</p>
        <Link to="/market/shops" className="btn-primary mt-5">Browse shops</Link>
      </div>
    );
  }
  if (!shop) return <div className="card h-40 animate-pulse" />;

  // Timings only show once the owner has saved them.
  const hours = shop.hours ? normalizeBusinessHours(shop.hours) : null;
  const status = hours ? hoursStatus(hours) : null;
  const holidays = hours ? upcomingHolidays(hours).slice(0, 3) : [];
  const logo = resolveAssetUrl(shop.logo);
  const banner = resolveAssetUrl(shop.banner);
  return (
    <div className="space-y-8">
      <section className={`hero-brand p-6 sm:p-8 ${banner ? "min-h-[220px] sm:min-h-[300px] flex items-end" : ""}`}>
        {banner && (
          <>
            <img loading="lazy" decoding="async" src={banner} alt="" className="absolute inset-0 w-full h-full object-cover" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-950/85 via-navy-950/40 to-transparent" />
          </>
        )}
        <div className="relative w-full flex flex-col sm:flex-row sm:items-center gap-5">
          <span className="w-20 h-20 rounded-2xl bg-white text-navy-900 flex items-center justify-center text-[30px] font-bold overflow-hidden shrink-0">
            {logo ? <img loading="lazy" decoding="async" src={logo} alt="" className="w-full h-full object-cover" /> : shop.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[26px] sm:text-[32px] font-bold !text-white tracking-tight">{shop.name}</h1>
            <p className="text-[13.5px] text-brand-100/85 mt-1">
              {shop.categories.slice(0, 3).map((c) => c.name).join(" · ") || "Local shop"}
              {shop.address ? ` · ${shop.address}` : ""}
            </p>
            {status && (
              <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 text-[13px]">
                <span
                  className={`badge ${
                    status.state === "open" ? "bg-emerald-100 text-emerald-800" : status.state === "lunch" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {status.label}
                </span>
                {status.detail && <span className="text-brand-100/90">{status.detail}</span>}
              </p>
            )}
            {!shop.acceptsOrders && <p className="mt-2 inline-block badge bg-amber-100 text-amber-800">Not taking online orders right now</p>}
          </div>
          {shop.phone && (
            <a href={`tel:${shop.phone}`} className="px-5 h-11 inline-flex items-center rounded-xl bg-white text-navy-900 font-semibold hover:bg-brand-50 self-start sm:self-auto">
              Call shop
            </a>
          )}
        </div>
      </section>

      {hours && (
        <section className="card p-5 sm:p-6">
          <h2 className="text-[15px] font-bold text-slate-900">Shop timings</h2>
          <div className="mt-3 grid gap-x-10 gap-y-1 sm:grid-cols-2 text-[13.5px]">
            <dl className="space-y-1">
              {weekSummary(hours).map((r) => (
                <div key={r.days} className="flex justify-between gap-6">
                  <dt className="text-slate-500">{r.days}</dt>
                  <dd className={`font-semibold tabular ${r.hours === "Closed" ? "text-rose-600" : "text-slate-800"}`}>{r.hours}</dd>
                </div>
              ))}
            </dl>
            <div className="space-y-1 text-slate-600">
              {hours.lunch.enabled && (
                <p>
                  Lunch break: <span className="font-semibold text-slate-800">{formatTime(hours.lunch.from)} – {formatTime(hours.lunch.to)}</span>
                </p>
              )}
              {holidays.map((h) => (
                <p key={h.date}>
                  Closed on{" "}
                  <span className="font-semibold text-slate-800">
                    {new Date(`${h.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
                  </span>
                  {h.note ? ` (${h.note})` : ""}
                </p>
              ))}
            </div>
          </div>
        </section>
      )}

      <ListingBrowser
        fixedShopId={shop.id}
        categories={shop.categories}
        title={(q, total) => (q ? `“${q}” in ${shop.name}` : `All products${total !== null ? ` (${total})` : ""}`)}
      />
    </div>
  );
}
