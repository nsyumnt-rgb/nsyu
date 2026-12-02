import { Link } from "react-router-dom";
import { useRecentlyViewedStore, type RecentlyViewedItem } from "../../store/recentlyViewedStore";
import { resolveAssetUrl } from "../../api/client";
import { rupees } from "../MarketCard";

interface RecentlyViewedShelfProps {
  currentProductId?: number;
  title?: string;
}

export default function RecentlyViewedShelf({
  currentProductId,
  title = "Recently Viewed Products",
}: RecentlyViewedShelfProps) {
  const { items, clearRecentlyViewed, removeItem } = useRecentlyViewedStore();

  const displayItems = currentProductId
    ? items.filter((it) => it.productId !== currentProductId)
    : items;

  if (displayItems.length === 0) {
    return null;
  }

  return (
    <section className="space-y-3 pt-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">👁️</span>
          <h3 className="text-base sm:text-lg font-bold text-navy-950">{title}</h3>
          <span className="text-xs text-slate-400 font-semibold">({displayItems.length})</span>
        </div>
        <button
          type="button"
          onClick={clearRecentlyViewed}
          className="text-xs text-slate-400 hover:text-rose-600 transition font-medium"
        >
          Clear history
        </button>
      </div>

      <div className="overflow-x-auto pb-2 -mx-1 px-1">
        <div className="flex items-stretch gap-3 min-w-min">
          {displayItems.map((item: RecentlyViewedItem) => {
            const imgSrc = resolveAssetUrl(item.imageUrl);
            const link = `/market/shop/${encodeURIComponent(item.shopCode || String(item.shopId))}/product/${item.productId}`;

            return (
              <div
                key={`${item.shopId}-${item.productId}`}
                className="w-36 sm:w-44 shrink-0 bg-white rounded-2xl border border-slate-200/80 p-3 shadow-2xs hover:shadow-md transition flex flex-col justify-between group relative"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    removeItem(item.productId);
                  }}
                  className="absolute top-2 right-2 w-5 h-5 rounded-full bg-black/40 text-white text-[10px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition z-10"
                  title="Remove from history"
                >
                  ✕
                </button>

                <div>
                  <Link to={link} className="block aspect-square w-full rounded-xl bg-slate-100 overflow-hidden mb-2">
                    {imgSrc ? (
                      <img decoding="async"
                        src={imgSrc}
                        alt={item.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-3xl">📦</div>
                    )}
                  </Link>

                  {item.shopName && (
                    <div className="text-[10px] text-brand-700 font-semibold truncate mb-0.5">
                      {item.shopName}
                    </div>
                  )}

                  <Link
                    to={link}
                    className="text-xs font-bold text-slate-800 line-clamp-2 hover:text-brand-700 transition"
                    title={item.name}
                  >
                    {item.name}
                  </Link>
                </div>

                <div className="pt-2 mt-auto">
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-xs font-black text-navy-950 tabular">
                      {rupees(item.price)}
                    </span>
                    {item.mrp && item.mrp > item.price && (
                      <span className="text-[10px] text-slate-400 line-through tabular">
                        {rupees(item.mrp)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
