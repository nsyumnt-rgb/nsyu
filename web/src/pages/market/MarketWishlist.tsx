import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getWishlistListings, getWishlistShops, type MarketListing, type MarketShop } from "../../api/marketplace";
import MarketCard from "../../components/MarketCard";
import { useWishlistStore } from "../../store/wishlistStore";
import ShopCard from "./ShopCard";

type Tab = "products" | "shops";

/**
 * Wishlist: the products and shops a shopper hearted on the marketplace.
 * Saved in this browser (no account needed); every item is fetched live so price and stock are current.
 */
export default function MarketWishlist() {
  const productIds = useWishlistStore((s) => s.productIds);
  const shopCodes = useWishlistStore((s) => s.shopCodes);
  const [tab, setTab] = useState<Tab>("products");
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [shops, setShops] = useState<MarketShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Refetch only when the saved set changes (not on every heart toggle order change).
  const productKey = useMemo(() => [...productIds].sort((a, b) => a - b).join(","), [productIds]);
  const shopKey = useMemo(() => [...shopCodes].sort().join(","), [shopCodes]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    Promise.all([getWishlistListings(productIds), getWishlistShops(shopCodes)])
      .then(([l, s]) => {
        if (!alive) return;
        setListings(l);
        setShops(s);
      })
      .catch(() => alive && setError(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productKey, shopKey]);

  // A product un-hearted on this page disappears straight away, without waiting for a refetch.
  const visibleListings = listings.filter((l) => productIds.includes(l.productId));
  const visibleShops = shops.filter((s) => shopCodes.includes(s.code));
  const unavailable = productIds.filter((id) => !listings.some((l) => l.productId === id)).length;

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "products", label: "Products", count: productIds.length },
    { id: "shops", label: "Shops", count: shopCodes.length },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-950">My wishlist</h1>
          <p className="text-[13px] text-slate-500 mt-1">Products and shops you saved with the ♥. Saved on this device.</p>
        </div>
        <div className="flex rounded-xl border border-border bg-white p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-1.5 rounded-lg text-[13px] font-bold transition ${
                tab === t.id ? "bg-brand-50 text-brand-800" : "text-slate-500 hover:text-navy-900"
              }`}
            >
              {t.label} <span className="ml-1 text-[12px] font-semibold opacity-70">{t.count}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card h-64 animate-pulse bg-slate-50" />
          ))}
        </div>
      ) : error ? (
        <div className="card p-10 text-center text-[13px] text-rose-600">Couldn't load your wishlist. Please try again.</div>
      ) : tab === "products" ? (
        visibleListings.length === 0 ? (
          <Empty
            text={productIds.length ? "The products you saved aren't on sale right now." : "No saved products yet. Tap the ♥ on any product to save it here."}
            to="/market/search"
            cta="Browse products"
          />
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
              {visibleListings.map((l) => (
                <MarketCard key={`${l.shop.id}-${l.productId}`} listing={l} />
              ))}
            </div>
            {unavailable > 0 && (
              <p className="text-[12px] text-slate-500">
                {unavailable} saved product{unavailable > 1 ? "s are" : " is"} not on sale right now and {unavailable > 1 ? "are" : "is"} hidden.
              </p>
            )}
          </>
        )
      ) : visibleShops.length === 0 ? (
        <Empty
          text={shopCodes.length ? "The shops you saved aren't open on the marketplace right now." : "No saved shops yet. Tap the ♥ on a shop to save it here."}
          to="/market/shops"
          cta="Browse shops"
        />
      ) : (
        <div className="space-y-3">
          {visibleShops.map((s) => (
            <ShopCard key={s.id} shop={s} isListView />
          ))}
        </div>
      )}
    </div>
  );
}

function Empty({ text, to, cta }: { text: string; to: string; cta: string }) {
  return (
    <div className="card p-10 text-center space-y-4">
      <div className="mx-auto w-12 h-12 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center text-xl">♥</div>
      <p className="text-[14px] text-slate-600">{text}</p>
      <Link to={to} className="btn-primary inline-flex">
        {cta}
      </Link>
    </div>
  );
}
