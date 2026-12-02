import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  addListingToMarketCart,
  getMarketCart,
  getMarketListing,
  getProductReviews,
  submitProductReview,
  subscribeProductAlert,
  searchMarket,
  type MarketCart,
  type MarketListing,
  type MarketListingDetail,
  type ProductReviewsResponse,
} from "../../api/marketplace";
import { resolveAssetUrl, apiErrorMessage } from "../../api/client";
import { usePortalStore } from "../../store/portalStore";
import { useCompareStore } from "../../store/compareStore";
import { useCartDrawerStore } from "../../store/cartDrawerStore";
import MarketCard, { listingHref, rupees } from "../../components/MarketCard";
import ProductQASection from "../../components/storefront/ProductQASection";
import FrequentlyBoughtTogether from "../../components/storefront/FrequentlyBoughtTogether";
import RecentlyViewedShelf from "../../components/storefront/RecentlyViewedShelf";
import SimilarProductsShelf from "../../components/storefront/SimilarProductsShelf";
import { useRecentlyViewedStore } from "../../store/recentlyViewedStore";
import { ProductPlaceholder } from "../../components/ProductArt";

function formatVideoEmbed(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const ytMatch = trimmed.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/embed/${ytMatch[1]}`;
  }
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/(?:[^\/]*)\/videos\/|album\/(?:\d+)\/video\/|video\/|)(\d+)/);
  if (vimeoMatch && vimeoMatch[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }
  return trimmed;
}

export default function MarketProduct() {
  const { shopId = "", productId = "" } = useParams();
  const navigate = useNavigate();
  const customer = usePortalStore((s) => s.customer);
  const { addItem: addToCompare, items: compareItems } = useCompareStore();

  const [cart, setCart] = useState<MarketCart | null>(null);
  const [item, setItem] = useState<MarketListingDetail | null>(null);
  const [related, setRelated] = useState<MarketListing[]>([]);
  const [reviewsData, setReviewsData] = useState<ProductReviewsResponse | null>(null);

  const [missing, setMissing] = useState(false);
  const [img, setImg] = useState(0);
  const [qty, setQty] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [tab, setTab] = useState<"description" | "specs" | "video" | "reviews" | "qa">("description");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Alert Modal State (Features 52, 53)
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertType, setAlertType] = useState<"back_in_stock" | "price_drop">("back_in_stock");
  const [alertTargetPrice, setAlertTargetPrice] = useState("");
  const [alertEmail, setAlertEmail] = useState(customer?.email || "");
  const [alertPhone, setAlertPhone] = useState(customer?.phone || "");
  const [alertSubmitting, setAlertSubmitting] = useState(false);
  const [alertMsg, setAlertMsg] = useState<string | null>(null);

  // Review Modal State
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newReviewTitle, setNewReviewTitle] = useState("");
  const [newReviewComment, setNewReviewComment] = useState("");
  const [newReviewAuthor, setNewReviewAuthor] = useState(customer?.name || "");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  useEffect(() => {
    let alive = true;
    setItem(null);
    setMissing(false);
    setImg(0);
    setQty(1);
    setMsg(null);
    const pId = Number(productId);
    const sId = Number(shopId);

    getMarketListing(sId, pId)
      .then((d) => {
        if (!alive) return;
        setItem(d);
        if (d.variants && d.variants.length > 0) {
          setSelectedVariantId(d.variants[0].id);
        } else {
          setSelectedVariantId(null);
        }
        if (d.category) {
          searchMarket({ category: d.category, shopId: d.shop.id, inStock: true, limit: 5 })
            .then((r) => alive && setRelated(r.data.filter((x) => x.productId !== d.productId).slice(0, 4)))
            .catch(() => {});
        }
        // Record in Recently Viewed Store (Feature 32)
        useRecentlyViewedStore.getState().addViewedItem({
          shopId: d.shop.id,
          productId: d.productId,
          name: d.name,
          price: d.price,
          mrp: d.mrp || undefined,
          imageUrl: d.images?.[0]?.url || d.imageUrl || null,
          category: d.category || null,
          shopName: d.shop.name,
          shopCode: d.shop.code,
        });
      })
      .catch(() => alive && setMissing(true));

    getProductReviews(sId, pId)
      .then((r) => alive && setReviewsData(r))
      .catch(() => {});

    getMarketCart().then((c) => alive && setCart(c)).catch(() => {});
    window.scrollTo({ top: 0 });
    return () => {
      alive = false;
    };
  }, [shopId, productId]);

  if (missing) {
    return (
      <div className="card p-12 text-center max-w-lg mx-auto">
        <h1 className="text-[18px] font-bold">Product not available</h1>
        <p className="text-[13px] text-slate-500 mt-1">The shop may have removed it.</p>
        <Link to="/market/search" className="btn-primary mt-5">Search products</Link>
      </div>
    );
  }
  if (!item) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 animate-pulse">
        <div className="aspect-square rounded-[22px] bg-[#EEEEEE]" />
        <div className="space-y-4 pt-4">
          <div className="h-8 w-3/4 bg-slate-100 rounded" />
          <div className="h-10 w-1/2 bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  const gallery = (item.images.length ? item.images.map((i) => i.url) : item.imageUrl ? [item.imageUrl] : [])
    .map((u) => resolveAssetUrl(u))
    .filter(Boolean) as string[];
  const signedIn = Boolean(customer);
  const activeVariant = item.variants?.find((v) => v.id === selectedVariantId) || null;
  const currentPrice = activeVariant && activeVariant.sellingPrice > 0 ? activeVariant.sellingPrice : item.price;
  const currentMrp = activeVariant && activeVariant.mrp > 0 ? activeVariant.mrp : item.mrp;
  const currentStock = activeVariant ? activeVariant.currentStock : item.stock;
  const isCurrentInStock = activeVariant ? activeVariant.currentStock > 0 : item.inStock;
  const currentDiscountPercent =
    currentMrp > currentPrice ? Math.round(((currentMrp - currentPrice) / currentMrp) * 100) : item.discountPercent;

  const inCart =
    cart?.groups.find((g) => g.shop.id === item.shop.id)?.cart?.items.find((c) => c.productId === item.productId)?.quantity ?? 0;
  const maxQty = currentStock > 0 ? Math.max(0, currentStock - inCart) : isCurrentInStock ? 99 : 0;
  const cheapest = [item, ...item.otherOffers].filter((o) => o.inStock).sort((a, b) => a.price - b.price)[0];
  const isCompared = compareItems.some((c) => c.productId === item.productId);
  const videoEmbed = formatVideoEmbed(item.videoUrl);

  async function add(buyNow: boolean) {
    if (!item) return;
    setBusy(true);
    setMsg(null);
    try {
      const updatedCart = await addListingToMarketCart(
        item,
        qty,
        activeVariant
          ? {
              id: activeVariant.id,
              title: activeVariant.title,
              price: activeVariant.sellingPrice,
              mrp: activeVariant.mrp,
              sku: activeVariant.sku,
              stock: activeVariant.currentStock,
            }
          : undefined
      );
      setCart(updatedCart);
      window.dispatchEvent(new Event("market-cart-changed"));
      if (buyNow) {
        if (!signedIn) {
          sessionStorage.setItem("post_login_redirect", "/market/checkout");
          window.dispatchEvent(new CustomEvent("open-login-modal", { detail: { tab: "customer" } }));
        } else {
          navigate("/market/cart");
        }
      } else {
        setMsg({ ok: true, text: `Added ${qty} to your cart` });
        useCartDrawerStore.getState().openDrawer();
      }
    } catch (err) {
      setMsg({ ok: false, text: apiErrorMessage(err, "Could not add to cart") });
    } finally {
      setBusy(false);
    }
  }

  async function handleAlertSubscribe(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setAlertSubmitting(true);
    try {
      const res = await subscribeProductAlert({
        shopId: item.shop.id,
        productId: item.productId,
        email: alertEmail || undefined,
        phone: alertPhone || undefined,
        alertType,
        targetPrice: alertType === "price_drop" && alertTargetPrice ? Number(alertTargetPrice) : undefined,
      });
      setAlertMsg(res.message || "Subscribed successfully!");
      setTimeout(() => {
        setAlertModalOpen(false);
        setAlertMsg(null);
      }, 2500);
    } catch (err) {
      setAlertMsg(apiErrorMessage(err, "Failed to subscribe for alert"));
    } finally {
      setAlertSubmitting(false);
    }
  }

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setReviewSubmitting(true);
    try {
      await submitProductReview({
        shopId: item.shop.id,
        productId: item.productId,
        rating: newRating,
        title: newReviewTitle,
        comment: newReviewComment,
        customerName: newReviewAuthor,
      });
      setReviewModalOpen(false);
      setNewReviewTitle("");
      setNewReviewComment("");
      // Refresh reviews
      const updated = await getProductReviews(item.shop.id, item.productId);
      setReviewsData(updated);
      setTab("reviews");
    } catch (err) {
      alert(apiErrorMessage(err, "Could not post review"));
    } finally {
      setReviewSubmitting(false);
    }
  }

  return (
    <div className="space-y-10">
      <nav className="text-[13px] text-slate-500 flex flex-wrap gap-1.5" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-brand-700">Home</Link>
        <span>/</span>
        <Link to={`/market/shop/${encodeURIComponent(item.shop.code)}`} className="hover:text-brand-700">{item.shop.name}</Link>
        {item.category && (
          <>
            <span>/</span>
            <Link to={`/market/search?category=${encodeURIComponent(item.category)}`} className="hover:text-brand-700">{item.category}</Link>
          </>
        )}
        <span>/</span>
        <span className="text-navy-900 font-medium truncate max-w-[50vw]">{item.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
        <div>
          <div className="relative aspect-square rounded-[22px] bg-[#F3F4F2] overflow-hidden flex items-center justify-center">
            {gallery.length ? (
              <img decoding="async" src={gallery[img]} alt={item.name} className="w-full h-full object-contain p-[10%] mix-blend-multiply" />
            ) : (
              <ProductPlaceholder name={item.name} category={item.category} brand={item.brand} />
            )}
            {item.discountPercent > 0 && (
              <span className="absolute left-4 bottom-4 px-3 py-1 rounded-full bg-white text-[13px] font-bold text-rose-600 shadow-sm">
                {item.discountPercent}% OFF
              </span>
            )}
            {videoEmbed && (
              <button
                type="button"
                onClick={() => setTab("video")}
                className="absolute right-4 bottom-4 px-3 py-1.5 rounded-full bg-navy-900/90 text-white text-[12px] font-bold shadow-md hover:bg-navy-900 flex items-center gap-1.5 transition-colors"
              >
                <span>▶</span> Watch Video
              </button>
            )}
          </div>
          {gallery.length > 1 && (
            <div className="mt-3 grid grid-cols-5 gap-2.5">
              {gallery.slice(0, 10).map((src, i) => (
                <button
                  key={src + i}
                  type="button"
                  onClick={() => setImg(i)}
                  aria-label={`Image ${i + 1}`}
                  className={`aspect-square rounded-xl bg-[#EEEEEE] ring-2 ${i === img ? "ring-brand-600" : "ring-transparent hover:ring-slate-300"}`}
                >
                  <img decoding="async" src={src} alt="" className="w-full h-full object-contain p-2 mix-blend-multiply" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[24px] sm:text-[30px] font-bold leading-tight tracking-tight text-navy-900">{item.name}</h1>
            <button
              type="button"
              onClick={() => addToCompare(item)}
              className={`shrink-0 text-[12px] font-semibold px-3 py-1.5 rounded-full border transition-colors flex items-center gap-1.5 ${
                isCompared
                  ? "bg-brand-50 border-brand-300 text-brand-800"
                  : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
              }`}
              title="Compare side-by-side with other products"
            >
              <span>⚖</span> {isCompared ? "In Comparison" : "Compare"}
            </button>
          </div>

          {/* Rating Summary */}
          {reviewsData && reviewsData.totalReviews > 0 && (
            <div className="mt-2.5 flex items-center gap-2">
              <div className="flex items-center text-amber-500 text-sm">
                {"★".repeat(Math.round(reviewsData.averageRating))}
                {"☆".repeat(5 - Math.round(reviewsData.averageRating))}
              </div>
              <span className="text-[13px] font-bold text-navy-900">{reviewsData.averageRating}</span>
              <button
                type="button"
                onClick={() => setTab("reviews")}
                className="text-[12.5px] text-slate-500 hover:text-brand-700 hover:underline"
              >
                ({reviewsData.totalReviews} customer {reviewsData.totalReviews === 1 ? "review" : "reviews"})
              </button>
            </div>
          )}

          <p className="mt-2 text-[13px] text-slate-500">
            {item.brand ? `${item.brand} · ` : ""}Sold by{" "}
            <Link to={`/market/shop/${encodeURIComponent(item.shop.code)}`} className="font-semibold text-brand-700 hover:underline">
              {item.shop.name}
            </Link>
            {item.shop.address ? ` · ${item.shop.address}` : ""}
          </p>

          <div className="mt-5 flex items-baseline flex-wrap gap-x-3">
            <span className="text-[32px] font-bold text-navy-900 tabular">{rupees(currentPrice)}</span>
            {currentDiscountPercent > 0 && (
              <span className="text-[14px] text-slate-500">
                MRP <s className="tabular">{rupees(currentMrp)}</s> · <b className="text-rose-600">{currentDiscountPercent}% off</b>
              </span>
            )}
          </div>
          <p className="text-[12px] text-slate-500 mt-1">
            {item.gstPercent > 0 ? `Includes ${item.gstPercent}% GST` : "Inclusive of all taxes"}
          </p>

          {/* Product Variant Matrix Selector */}
          {item.variants && item.variants.length > 0 && (
            <div className="mt-5 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-bold text-navy-900 uppercase tracking-wider">
                  Options & Variants ({item.variants.length})
                </span>
                {activeVariant && (
                  <span className="text-[11.5px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-200/60 font-mono">
                    SKU: {activeVariant.sku}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2.5">
                {item.variants.map((v) => {
                  const isSelected = v.id === selectedVariantId;
                  const isOut = v.currentStock <= 0;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      className={`group text-left px-3.5 py-2.5 rounded-xl border transition-all ${
                        isSelected
                          ? "bg-white border-brand-600 shadow-sm ring-2 ring-brand-500/20"
                          : "bg-white/80 border-slate-200 hover:border-slate-300 hover:bg-white text-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className={`text-[13px] font-semibold ${isSelected ? "text-brand-900" : "text-slate-800"}`}>
                          {v.title}
                        </span>
                        {isSelected && <span className="text-brand-600 text-xs font-bold">✓</span>}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[12px]">
                        <span className="font-bold text-navy-900 tabular">{rupees(v.sellingPrice)}</span>
                        {v.mrp > v.sellingPrice && (
                          <span className="text-slate-400 line-through text-[11px]">{rupees(v.mrp)}</span>
                        )}
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            isOut ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {isOut ? "Sold out" : `${v.currentStock} in stock`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stock availability & Back-in-Stock Alert */}
          <div className="mt-4 flex items-center justify-between">
            <p
              className={`text-[13.5px] font-semibold ${
                isCurrentInStock
                  ? currentStock > 0 && currentStock <= 5
                    ? "text-amber-700"
                    : "text-emerald-700"
                  : "text-rose-600"
              }`}
            >
              {isCurrentInStock
                ? currentStock > 0 && currentStock <= 5
                  ? `Only ${currentStock} left in stock`
                  : "In stock"
                : "Currently out of stock"}
            </p>

            {!isCurrentInStock ? (
              <button
                type="button"
                onClick={() => {
                  setAlertType("back_in_stock");
                  setAlertModalOpen(true);
                }}
                className="text-[12px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1.5 rounded-full transition-colors flex items-center gap-1 shadow-2xs"
              >
                <span>🔔</span> Back-in-Stock Alert
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAlertType("price_drop");
                  setAlertTargetPrice(String(currentPrice));
                  setAlertModalOpen(true);
                }}
                className="text-[12px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-full transition-colors flex items-center gap-1 shadow-2xs"
                title="Get notified when this item's price drops"
              >
                <span>📉</span> Price-Drop Alert
              </button>
            )}
          </div>

          {cheapest && cheapest.shop.id !== item.shop.id && cheapest.price < item.price && (
            <Link
              to={listingHref(cheapest)}
              className="mt-3 block rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-[13px] text-emerald-800 hover:bg-emerald-100"
            >
              Cheaper at <b>{cheapest.shop.name}</b> for <b>{rupees(cheapest.price)}</b> →
            </Link>
          )}

          <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
            <div className="flex items-center rounded-xl ring-1 ring-border bg-white h-12 self-start sm:self-auto">
              <button
                type="button"
                disabled={qty <= 1}
                onClick={() => setQty((q) => q - 1)}
                className="w-12 h-full text-[18px] font-bold disabled:opacity-40"
                aria-label="Decrease quantity"
              >
                −
              </button>
              <span className="w-10 text-center font-bold tabular" aria-live="polite">
                {qty}
              </span>
              <button
                type="button"
                disabled={qty >= maxQty}
                onClick={() => setQty((q) => q + 1)}
                className="w-12 h-full text-[18px] font-bold disabled:opacity-40"
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>
            <button
              type="button"
              disabled={!isCurrentInStock || busy || maxQty <= 0}
              onClick={() => add(false)}
              className="btn-primary h-12 flex-1 disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none"
            >
              {busy ? "Adding…" : "Add to cart"}
            </button>
            <button
              type="button"
              disabled={!isCurrentInStock || busy || maxQty <= 0}
              onClick={() => add(true)}
              className="btn-secondary h-12 flex-1"
            >
              Buy now
            </button>
          </div>

          {inCart > 0 && <p className="mt-2 text-[12px] text-slate-500">{inCart} already in your cart from {item.shop.name}.</p>}
          {msg && (
            <div
              className={`mt-3 rounded-lg px-3 py-2 text-[13px] ${
                msg.ok ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"
              }`}
            >
              {msg.text} {msg.ok && <Link to="/market/cart" className="font-semibold underline ml-1">View cart</Link>}
            </div>
          )}

          <div className="mt-6 rounded-2xl border border-border p-4 text-[13px] text-slate-600 bg-slate-50/50">
            <div className="font-semibold text-navy-900 flex items-center gap-1.5">
              <span>🚚</span> Fast Delivery & Store Pickup
            </div>
            Delivery or store pickup from {item.shop.name} available at checkout.
          </div>
        </div>
      </div>

      {/* Frequently Bought Together Bundle (Feature 34) */}
      <FrequentlyBoughtTogether
        shopId={item.shop.id}
        productId={item.productId}
      />

      {/* Tabs: Description | Specifications | Video | Reviews */}
      <section className="pt-4">
        <div className="flex gap-2 border-b border-border pb-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab("description")}
            className={`px-4 min-h-[40px] rounded-full text-[13.5px] font-semibold border transition-colors ${
              tab === "description" ? "bg-navy-900 text-white border-navy-900" : "bg-white text-slate-600 border-border hover:bg-slate-50"
            }`}
          >
            Description
          </button>
          <button
            type="button"
            onClick={() => setTab("specs")}
            className={`px-4 min-h-[40px] rounded-full text-[13.5px] font-semibold border transition-colors ${
              tab === "specs" ? "bg-navy-900 text-white border-navy-900" : "bg-white text-slate-600 border-border hover:bg-slate-50"
            }`}
          >
            Specifications
          </button>
          {videoEmbed && (
            <button
              type="button"
              onClick={() => setTab("video")}
              className={`px-4 min-h-[40px] rounded-full text-[13.5px] font-semibold border transition-colors flex items-center gap-1.5 ${
                tab === "video" ? "bg-navy-900 text-white border-navy-900" : "bg-white text-slate-600 border-border hover:bg-slate-50"
              }`}
            >
              <span>▶</span> Video Tour
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("reviews")}
            className={`px-4 min-h-[40px] rounded-full text-[13.5px] font-semibold border transition-colors flex items-center gap-1.5 ${
              tab === "reviews" ? "bg-navy-900 text-white border-navy-900" : "bg-white text-slate-600 border-border hover:bg-slate-50"
            }`}
          >
            <span>★</span> Reviews {reviewsData ? `(${reviewsData.totalReviews})` : ""}
          </button>
          <button
            type="button"
            onClick={() => setTab("qa")}
            className={`px-4 min-h-[40px] rounded-full text-[13.5px] font-semibold border transition-colors flex items-center gap-1.5 ${
              tab === "qa" ? "bg-navy-900 text-white border-navy-900" : "bg-white text-slate-600 border-border hover:bg-slate-50"
            }`}
          >
            <span>💬</span> Q&A
          </button>
        </div>

        <div className="pt-6 max-w-4xl">
          {tab === "description" && (
            <p className="text-[14px] text-slate-700 leading-relaxed whitespace-pre-line">
              {item.description && item.description !== item.name ? item.description : "No description provided for this item yet."}
            </p>
          )}

          {tab === "specs" && (
            <div className="space-y-6">
              <dl className="grid grid-cols-1 sm:grid-cols-2 border border-border rounded-2xl overflow-hidden">
                {[
                  ["SKU", activeVariant?.sku || item.sku],
                  ["Brand", item.brand || "—"],
                  ["Category", item.category || "General"],
                  ["MRP", currentMrp ? rupees(currentMrp) : "—"],
                  ["Selling Price", rupees(currentPrice)],
                  ["GST Applicable", item.gstPercent > 0 ? `${item.gstPercent}%` : "0%"],
                  ["Store Availability", isCurrentInStock ? "Available" : "Out of stock"],
                  ["Selected Variant", activeVariant ? activeVariant.title : "Default"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between px-4 py-3 border-b border-slate-100 text-[13px]">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="font-medium text-navy-900">{v}</dd>
                  </div>
                ))}
              </dl>

              {item.variants && item.variants.length > 0 && (
                <div className="rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="bg-slate-100/70 px-4 py-2.5 font-bold text-[13px] text-navy-900">
                    All Available Options & Variants
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12.5px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <tr>
                          <th className="px-4 py-2.5">Variant Title</th>
                          <th className="px-4 py-2.5">SKU</th>
                          <th className="px-4 py-2.5">Price</th>
                          <th className="px-4 py-2.5">MRP</th>
                          <th className="px-4 py-2.5">Stock</th>
                          <th className="px-4 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {item.variants.map((v) => (
                          <tr key={v.id} className={v.id === selectedVariantId ? "bg-brand-50/50 font-medium" : ""}>
                            <td className="px-4 py-2.5 text-navy-900 font-medium">{v.title}</td>
                            <td className="px-4 py-2.5 font-mono text-slate-500">{v.sku}</td>
                            <td className="px-4 py-2.5 font-bold text-navy-900">{rupees(v.sellingPrice)}</td>
                            <td className="px-4 py-2.5 text-slate-400 line-through">{v.mrp ? rupees(v.mrp) : "—"}</td>
                            <td className="px-4 py-2.5">
                              <span className={v.currentStock > 0 ? "text-emerald-700 font-semibold" : "text-rose-600"}>
                                {v.currentStock > 0 ? `${v.currentStock} in stock` : "Out of stock"}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => setSelectedVariantId(v.id)}
                                className={`text-xs px-2.5 py-1 rounded-md font-semibold border ${
                                  v.id === selectedVariantId
                                    ? "bg-brand-700 text-white border-brand-700"
                                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                                }`}
                              >
                                {v.id === selectedVariantId ? "Selected" : "Select"}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "video" && videoEmbed && (
            <div className="aspect-video w-full max-w-3xl rounded-2xl overflow-hidden shadow-lg border border-slate-200 bg-black">
              {videoEmbed.includes("youtube") || videoEmbed.includes("vimeo") ? (
                <iframe
                  src={videoEmbed}
                  title="Product video tour"
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video src={videoEmbed} controls className="w-full h-full object-contain">
                  Your browser does not support the video tag.
                </video>
              )}
            </div>
          )}

          {tab === "reviews" && (
            <div className="space-y-8">
              {/* Reviews Summary Header */}
              <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6">
                <div className="text-center sm:text-left">
                  <div className="text-4xl font-extrabold text-navy-900">
                    {reviewsData?.averageRating || 0}
                    <span className="text-xl text-slate-400 font-normal"> / 5</span>
                  </div>
                  <div className="flex items-center justify-center sm:justify-start text-amber-500 text-lg my-1">
                    {"★".repeat(Math.round(reviewsData?.averageRating || 0))}
                    {"☆".repeat(5 - Math.round(reviewsData?.averageRating || 0))}
                  </div>
                  <div className="text-xs text-slate-500">Based on {reviewsData?.totalReviews || 0} ratings</div>
                </div>

                {/* Rating Distribution */}
                <div className="flex-1 max-w-xs w-full space-y-1.5 text-xs">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = reviewsData?.distribution[star] || 0;
                    const pct = reviewsData?.totalReviews ? Math.round((count / reviewsData.totalReviews) * 100) : 0;
                    return (
                      <div key={star} className="flex items-center gap-2">
                        <span className="w-8 text-slate-500">{star} ★</span>
                        <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="w-6 text-right text-slate-400">{count}</span>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setReviewModalOpen(true)}
                    className="btn-primary px-5 py-2.5 text-xs shadow-sm"
                  >
                    Write a Review
                  </button>
                </div>
              </div>

              {/* Reviews List */}
              {reviewsData && reviewsData.reviews.length > 0 ? (
                <div className="space-y-4">
                  {reviewsData.reviews.map((rev) => (
                    <div key={rev.id} className="p-5 rounded-2xl border border-slate-200 bg-white">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-navy-900">{rev.customerName}</span>
                          {rev.isVerifiedPurchase && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              ✓ Verified Buyer
                            </span>
                          )}
                        </div>
                        <div className="text-amber-500 text-xs">
                          {"★".repeat(rev.rating)}
                          {"☆".repeat(5 - rev.rating)}
                        </div>
                      </div>
                      {rev.title && <div className="font-semibold text-xs text-slate-900 mb-1">{rev.title}</div>}
                      {rev.comment && <p className="text-xs text-slate-600 leading-relaxed">{rev.comment}</p>}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-slate-500 text-sm">
                  Be the first to review this product! Share your feedback with other customers.
                </div>
              )}
            </div>
          )}

          {tab === "qa" && (
            <ProductQASection
              productId={item.productId}
              shopId={item.shop.id}
              productName={item.name}
            />
          )}
        </div>
      </section>

      {/* Cross-Shop Offers */}
      <section>
        <h2 className="text-[20px] font-semibold mb-3">Also sold by other shops</h2>
        {item.otherOffers.length === 0 ? (
          <p className="text-[13px] text-slate-500">No other shop on the marketplace lists this product right now.</p>
        ) : (
          <div className="card overflow-x-auto">
            <table className="min-w-[480px]">
              <thead>
                <tr>
                  <th>Shop</th>
                  <th className="!text-right">Price</th>
                  <th>Availability</th>
                  <th className="!text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {item.otherOffers.map((o) => (
                  <tr key={`${o.shop.id}-${o.productId}`}>
                    <td>
                      <Link to={`/market/shop/${encodeURIComponent(o.shop.code)}`} className="font-medium text-navy-900 hover:text-brand-700">
                        {o.shop.name}
                      </Link>
                      {o.shop.address && <div className="text-[11.5px] text-slate-400">{o.shop.address}</div>}
                    </td>
                    <td className={`text-right font-bold tabular ${o.price < item.price ? "text-emerald-600" : "text-navy-900"}`}>
                      {rupees(o.price)}
                    </td>
                    <td>{o.inStock ? <span className="badge-active">In stock</span> : <span className="badge-inactive">Out of stock</span>}</td>
                    <td className="text-right">
                      <Link to={listingHref(o)} className="btn-secondary btn-sm">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section>
          <h2 className="text-[20px] font-semibold mb-4">More from {item.shop.name}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {related.map((l) => (
              <MarketCard key={`${l.shop.id}-${l.productId}`} listing={l} />
            ))}
          </div>
        </section>
      )}

      {/* Similar Products You Might Like (Feature 33) */}
      <SimilarProductsShelf
        shopId={item.shop.id}
        category={item.category}
        currentProductId={item.productId}
      />

      {/* Recently Viewed Products (Feature 32) */}
      <RecentlyViewedShelf currentProductId={item.productId} />

      {/* Back In Stock or Price Drop Alert Modal */}
      {alertModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-fade-in">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-lg text-navy-900 flex items-center gap-2">
                <span>{alertType === "price_drop" ? "📉" : "🔔"}</span>
                <span>{alertType === "price_drop" ? "Price-Drop Alert" : "Back-in-Stock Alert"}</span>
              </h3>
              <button
                type="button"
                onClick={() => setAlertModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              {alertType === "price_drop"
                ? `Enter your details to receive an instant WhatsApp or Email notification when the price of ${item.name} drops!`
                : `Enter your email or WhatsApp number and we will notify you immediately once ${item.name} is back in stock.`}
            </p>

            <form onSubmit={handleAlertSubscribe} className="space-y-3">
              {alertType === "price_drop" && (
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Target Price (₹) — Notify when price drops to or below
                  </label>
                  <input
                    type="number"
                    value={alertTargetPrice}
                    onChange={(e) => setAlertTargetPrice(e.target.value)}
                    placeholder={`Current price: ₹${currentPrice}`}
                    className="input w-full text-xs"
                  />
                </div>
              )}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Email Address</label>
                <input
                  type="email"
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  placeholder="yourname@gmail.com"
                  className="input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">WhatsApp / Mobile Number</label>
                <input
                  type="tel"
                  value={alertPhone}
                  onChange={(e) => setAlertPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="input w-full text-xs"
                />
              </div>

              {alertMsg && (
                <div className="text-xs p-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {alertMsg}
                </div>
              )}

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAlertModalOpen(false)}
                  className="btn-secondary flex-1 text-xs py-2"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={alertSubmitting || (!alertEmail && !alertPhone)}
                  className="btn-primary flex-1 text-xs py-2 disabled:opacity-50"
                >
                  {alertSubmitting ? "Subscribing…" : alertType === "price_drop" ? "Set Price Alert" : "Notify Me"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Write a Review Modal */}
      {reviewModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-fade-in">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-lg text-navy-900">Write a Review</h3>
              <button
                type="button"
                onClick={() => setReviewModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleReviewSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Overall Rating</label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setNewRating(star)}
                      className={`text-2xl transition-transform hover:scale-125 ${
                        star <= newRating ? "text-amber-500" : "text-slate-300"
                      }`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="text-xs font-bold text-slate-600 ml-2">{newRating} Stars</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Your Name</label>
                <input
                  type="text"
                  required
                  value={newReviewAuthor}
                  onChange={(e) => setNewReviewAuthor(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="input w-full text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Headline / Title</label>
                <input
                  type="text"
                  value={newReviewTitle}
                  onChange={(e) => setNewReviewTitle(e.target.value)}
                  placeholder="e.g. Excellent battery backup and durable build"
                  className="input w-full text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Detailed Review</label>
                <textarea
                  rows={4}
                  required
                  value={newReviewComment}
                  onChange={(e) => setNewReviewComment(e.target.value)}
                  placeholder="What did you like or dislike about this product?"
                  className="input w-full text-xs"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(false)}
                  className="btn-secondary flex-1 text-xs py-2"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewSubmitting || !newReviewComment}
                  className="btn-primary flex-1 text-xs py-2 disabled:opacity-50"
                >
                  {reviewSubmitting ? "Submitting…" : "Post Review"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
