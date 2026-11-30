import { useEffect, useState } from "react";
import { searchMarket, type MarketListing } from "../../api/marketplace";
import MarketCard from "../MarketCard";

interface SimilarProductsShelfProps {
  shopId: number;
  category?: string | null;
  currentProductId: number;
  title?: string;
}

export default function SimilarProductsShelf({
  shopId,
  category,
  currentProductId,
  title = "Similar Products You Might Like",
}: SimilarProductsShelfProps) {
  const [items, setItems] = useState<MarketListing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);

    const queryParams: Parameters<typeof searchMarket>[0] = {
      limit: 10,
    };
    if (category) {
      queryParams.category = category;
    }

    searchMarket(queryParams)
      .then((res) => {
        if (!active) return;
        const filtered = (res.data || []).filter(
          (l: MarketListing) => l.productId !== currentProductId
        );
        setItems(filtered.slice(0, 6));
      })
      .catch((err) => {
        console.warn("Failed to load similar products:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [shopId, category, currentProductId]);

  if (loading || items.length === 0) {
    return null;
  }

  return (
    <section className="space-y-4 pt-4 border-t border-slate-100">
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-5 rounded-full bg-brand-700 inline-block" />
        <h2 className="text-base sm:text-lg font-extrabold text-navy-900 tracking-tight">
          {title}
        </h2>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
        {items.map((listing) => (
          <MarketCard
            key={`similar-${listing.shop.id}-${listing.productId}`}
            listing={listing}
          />
        ))}
      </div>
    </section>
  );
}
