import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import MarketCard from "../MarketCard";
import type { MarketListing } from "../../api/marketplace";

interface FlashSaleBannerProps {
  products?: MarketListing[];
  targetHref?: string;
  title?: string;
}

export default function FlashSaleBanner({
  products = [],
  targetHref = "/market/search?sort=discount",
  title = "⚡ FLASH DEALS & FESTIVAL OFFERS",
}: FlashSaleBannerProps) {
  // Calculate remaining time till end of day (or an 8-hour cycle)
  const calculateTimeLeft = () => {
    const now = new Date();
    // Midnight tonight
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const diff = Math.max(0, midnight.getTime() - now.getTime());

    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((diff / 1000 / 60) % 60);
    const seconds = Math.floor((diff / 1000) % 60);

    return { hours, minutes, seconds };
  };

  const [timeLeft, setTimeLeft] = useState(calculateTimeLeft());

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const pad = (n: number) => String(n).padStart(2, "0");

  const dealProducts = products.filter(
    (p) => p.discountPercent > 0 || (p.mrp && p.mrp > p.price)
  );
  const displayItems = (dealProducts.length > 0 ? dealProducts : products).slice(0, 6);

  return (
    <section className="rounded-3xl overflow-hidden border border-amber-200/80 bg-gradient-to-br from-amber-500 via-orange-500 to-rose-600 text-white p-5 sm:p-7 shadow-lg space-y-6">
      {/* Top Banner Row with Countdown */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="text-center md:text-left space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/20 backdrop-blur-xs text-amber-200 text-xs font-bold uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-amber-300 animate-ping" />
            <span>Limited Time Deal</span>
          </div>
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white drop-shadow-xs">
            {title}
          </h2>
          <p className="text-xs sm:text-sm text-amber-100 font-medium">
            Special discounts across categories · Direct from local neighborhood stores
          </p>
        </div>

        {/* Live Countdown Stepper Box */}
        <div className="flex items-center gap-2 shrink-0 bg-black/25 backdrop-blur-md p-3 rounded-2xl border border-white/20">
          <span className="text-xs font-extrabold uppercase tracking-wider text-amber-200 mr-1 hidden sm:inline">
            Ends In:
          </span>
          <div className="flex items-center gap-1.5 text-center">
            <div className="w-12 h-12 bg-white text-navy-950 rounded-xl flex flex-col items-center justify-center shadow-md">
              <span className="text-base sm:text-lg font-black leading-none tabular">{pad(timeLeft.hours)}</span>
              <span className="text-[9px] font-bold text-slate-500 uppercase mt-0.5">Hours</span>
            </div>
            <span className="text-lg font-black text-amber-300">:</span>
            <div className="w-12 h-12 bg-white text-navy-950 rounded-xl flex flex-col items-center justify-center shadow-md">
              <span className="text-base sm:text-lg font-black leading-none tabular">{pad(timeLeft.minutes)}</span>
              <span className="text-[9px] font-bold text-slate-500 uppercase mt-0.5">Mins</span>
            </div>
            <span className="text-lg font-black text-amber-300">:</span>
            <div className="w-12 h-12 bg-amber-300 text-navy-950 rounded-xl flex flex-col items-center justify-center shadow-md">
              <span className="text-base sm:text-lg font-black leading-none tabular">{pad(timeLeft.seconds)}</span>
              <span className="text-[9px] font-bold text-amber-900 uppercase mt-0.5">Secs</span>
            </div>
          </div>
        </div>
      </div>

      {/* Product Grid inside Flash Sale */}
      {displayItems.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 pt-2">
          {displayItems.map((p) => (
            <div key={`flash-${p.shop.id}-${p.productId}`} className="bg-white rounded-2xl p-0.5 shadow-md">
              <MarketCard listing={p} />
            </div>
          ))}
        </div>
      )}

      {/* Footer Link */}
      <div className="pt-1 flex items-center justify-between text-xs text-amber-100 font-semibold border-t border-white/15">
        <span>⚡ Prices refresh automatically once timer reaches zero</span>
        <Link
          to={targetHref}
          className="px-4 py-1.5 bg-white text-orange-600 hover:bg-amber-50 rounded-full font-bold shadow-md transition hover:scale-105 active:scale-95 inline-flex items-center gap-1"
        >
          <span>View All Deals</span>
          <span>&rarr;</span>
        </Link>
      </div>
    </section>
  );
}
