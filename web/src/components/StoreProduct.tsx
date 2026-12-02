import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { resolveAssetUrl } from "../api/client";
import { ProductPlaceholder } from "./ProductArt";
import { flyToCart, useStorefront } from "../store/storefrontStore";
import ViewProductItemModal from "./ViewProductItemModal";

/* Shared storefront building blocks (customer portal): product types,
   price helpers and the product card used by Shop, Product and Related rails. */

export interface Category {
  id: number;
  name: string;
  imageUrl?: string | null;
}

export interface Product {
  id: number;
  name: string;
  sku: string;
  brand?: string | null;
  unit: string;
  description?: string | null;
  mrp?: number;
  category?: Category | null;
  images?: Array<{ id: number; url: string; is_primary: boolean }>;
  pricing: {
    unitPrice: number;
    gstPercent: number;
    sellingPriceInclTax: number;
    mrp?: number;
  };
  inventory: {
    availableStock: number | null;
    isAvailable: boolean;
    availability?: "in_stock" | "low_stock" | "out_of_stock" | string;
    /** Shop setting: show the exact stock number to customers. */
    showStockQty?: boolean;
  };
}

/** Indian-grouped rupees; drops ".00" for whole amounts like a retail price tag. */
export const inr = (n: number) => {
  const v = Number(n || 0);
  const whole = Math.abs(v % 1) < 0.005;
  return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
};

/** Real price/MRP comparison from the API — checks live_price first for customer online store. */
export function priceInfo(p: any) {
  const livePrice =
    p?.live_price !== undefined && p?.live_price !== null && Number(p?.live_price) > 0
      ? Number(p.live_price)
      : p?.livePrice !== undefined && p?.livePrice !== null && Number(p?.livePrice) > 0
      ? Number(p.livePrice)
      : null;
  const isLive = livePrice !== null;
  const price = isLive ? livePrice : Number(p?.pricing?.sellingPriceInclTax ?? p?.pricing?.unitPrice ?? p?.selling_price ?? p?.price ?? 0);
  const mrp = Number(p?.pricing?.mrp ?? p?.mrp ?? 0);
  const off = mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0;
  return { price, mrp, off, isLive };
}

export function primaryImage(p: Product) {
  return resolveAssetUrl(p.images?.find((img) => img.is_primary)?.url || p.images?.[0]?.url);
}

/* ───────────────────────── Product card ───────────────────────── */

export function ProductCard({
  product,
  qty,
  updating,
  onQty,
}: {
  product: Product;
  qty: number;
  updating: boolean;
  onQty: (q: number) => void;
}) {
  const href = `/portal/product/${product.id}`;
  const img = primaryImage(product);
  const [imgFailed, setImgFailed] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const { price, off } = priceInfo(product);
  const hasExact = typeof product.inventory?.availableStock === "number";
  const stock = hasExact ? (product.inventory.availableStock as number) : null;
  const isAvailable = product.inventory?.isAvailable ?? (product.inventory?.availability !== "out_of_stock");
  const out = !isAvailable || (stock !== null && stock <= 0);
  const wished = useStorefront((s) => s.wishlist.includes(product.id));
  const toggleWish = useStorefront((s) => s.toggleWishlist);
  const bumpCart = useStorefront((s) => s.bumpCart);
  const imgBox = useRef<HTMLAnchorElement>(null);

  const add = () => {
    flyToCart(imgBox.current);
    bumpCart();
    onQty(1);
  };

  const action =
    qty > 0 ? (
      <div className="flex items-center justify-between rounded-xl bg-[#047857] text-white h-10.5 px-1 shadow-xs w-full">
        <button
          type="button"
          disabled={updating}
          onClick={() => onQty(qty - 1)}
          className="w-10 h-full text-[18px] font-bold disabled:opacity-50 flex items-center justify-center cursor-pointer transition active:scale-95"
          aria-label={`Remove one ${product.name}`}
        >
          −
        </button>
        <span className="text-[13px] font-bold tabular">{updating ? "…" : `${qty} in cart`}</span>
        <button
          type="button"
          disabled={updating || (stock !== null && qty >= stock)}
          onClick={() => {
            bumpCart();
            onQty(qty + 1);
          }}
          className="w-10 h-full text-[18px] font-bold disabled:opacity-40 flex items-center justify-center cursor-pointer transition active:scale-95"
          aria-label={`Add one more ${product.name}`}
        >
          +
        </button>
      </div>
    ) : (
      <button
        type="button"
        disabled={updating || out}
        onClick={add}
        aria-label={`Add ${product.name} to cart`}
        className="h-10.5 rounded-xl bg-[#047857] hover:bg-[#064E3B] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 shadow-xs transition active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none w-full cursor-pointer"
      >
        {updating ? (
          <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
        ) : (
          <CartIcon className="w-4 h-4" />
        )}
        <span>{out ? "Out of Stock" : "Add to Cart"}</span>
      </button>
    );

  return (
    <div className="group relative flex flex-col h-full bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-4.5 transition-all duration-200 hover:shadow-md hover:border-emerald-300 text-center shadow-2xs">
      {/* Wishlist icon at top-right */}
      <button
        type="button"
        onClick={() => toggleWish(product.id)}
        aria-pressed={wished}
        aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
        className={`absolute right-3.5 top-3.5 w-8 h-8 rounded-full flex items-center justify-center transition active:scale-90 z-10 cursor-pointer ${
          wished ? "text-rose-600" : "text-slate-300 hover:text-rose-500"
        }`}
      >
        <HeartIcon filled={wished} className="w-[18px] h-[18px]" />
      </button>

      {/* Product Image: top of card, larger and centered */}
      <div className="relative w-full aspect-square max-h-48 sm:max-h-52 flex items-center justify-center overflow-hidden mb-3 group/img">
        <Link ref={imgBox} to={href} className="w-full h-full flex items-center justify-center" aria-label={`View ${product.name}`}>
          {img && !imgFailed ? (
            <img decoding="async"
              src={img}
              alt={product.name}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className={`w-full h-full object-contain p-2 mix-blend-multiply transition-transform duration-300 group-hover:scale-105 ${out ? "opacity-50 grayscale" : ""}`}
            />
          ) : (
            <ProductPlaceholder name={product.name} category={product.category?.name} brand={product.brand} />
          )}
        </Link>
        {/* Subtle Hover Quick View Pill */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setShowViewModal(true);
          }}
          className="absolute inset-x-2 bottom-1 py-1 px-2.5 rounded-lg bg-white/95 hover:bg-white text-slate-800 text-[11px] font-bold shadow-xs opacity-0 group-hover:opacity-100 transition-all duration-200 flex items-center justify-center gap-1 backdrop-blur-xs z-10 cursor-pointer"
        >
          <span>👁️</span>
          <span>Quick View</span>
        </button>
      </div>

      {/* Product Name: clean, compact uppercase typography */}
      <Link
        to={href}
        title={product.name}
        className="block text-[13px] sm:text-[13.5px] font-bold text-slate-800 uppercase tracking-tight leading-snug line-clamp-1 hover:text-brand-700 transition"
      >
        {product.name}
      </Link>

      {/* SKU: smaller, light-grey text */}
      <div className="text-[11px] sm:text-[11.5px] text-slate-400 font-medium uppercase tracking-wider mt-0.5">
        SKU: {product.sku}
      </div>

      {/* Price & Discount: highlighted in bold, subtle red discount */}
      <div className="mt-1.5 mb-3 flex items-center justify-center gap-1.5 flex-wrap">
        <span className="text-[16px] sm:text-[17px] font-extrabold text-slate-900 tabular">
          {"₹" + Number(price).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
        {off > 0 && (
          <span className="text-[11.5px] sm:text-[12px] font-bold text-rose-600">
            {off}% off
          </span>
        )}
      </div>

      {/* Consistent green Add to Cart button at bottom */}
      <div className="mt-auto w-full">
        {action}
      </div>

      {showViewModal && (
        <ViewProductItemModal
          product={product}
          onClose={() => setShowViewModal(false)}
          onAddToCart={() => {
            add();
            setShowViewModal(false);
          }}
          viewPageHref={href}
        />
      )}
    </div>
  );
}

/* ───────────────────────── Catalog card (grid / list) ───────────────────────── */

/** Stock label that respects the shop's "show stock quantity" setting. */
export function stockChip(p: Product): { text: string; cls: string } {
  const isAvailable = p.inventory?.isAvailable ?? (p.inventory?.availability !== "out_of_stock");
  const low = p.inventory?.availability === "low_stock";
  const exact = Boolean(p.inventory?.showStockQty);
  const n = typeof p.inventory?.availableStock === "number" ? p.inventory.availableStock : null;

  if (!isAvailable || p.inventory?.availability === "out_of_stock" || (n !== null && n <= 0)) {
    return { text: exact && n !== null ? `Stock: ${n}` : "Out of stock", cls: "bg-rose-50 text-rose-700" };
  }
  if (low || (n !== null && n <= 5)) {
    return { text: exact && n !== null ? `Stock: ${n}` : "Low stock", cls: "bg-amber-100 text-amber-800" };
  }
  return { text: exact && n !== null ? `Stock: ${n}` : "In stock", cls: "bg-emerald-50 text-emerald-700" };
}

export function CatalogCard({
  product,
  qty,
  updating,
  onQty,
  layout = "grid",
}: {
  product: Product;
  qty: number;
  updating: boolean;
  onQty: (q: number) => void;
  layout?: "grid" | "list";
}) {
  const href = `/portal/product/${product.id}`;
  const img = primaryImage(product);
  const [imgFailed, setImgFailed] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const { price, off } = priceInfo(product);
  const hasExact = typeof product.inventory?.availableStock === "number";
  const stock = hasExact ? (product.inventory.availableStock as number) : null;
  const isAvailable = product.inventory?.isAvailable ?? (product.inventory?.availability !== "out_of_stock");
  const out = !isAvailable || (stock !== null && stock <= 0);
  const wished = useStorefront((s) => s.wishlist.includes(product.id));
  const toggleWish = useStorefront((s) => s.toggleWishlist);
  const bumpCart = useStorefront((s) => s.bumpCart);
  const imgBox = useRef<HTMLAnchorElement>(null);
  const add = () => {
    flyToCart(imgBox.current);
    bumpCart();
    onQty(1);
  };
  const list = layout === "list";

  const action =
    qty > 0 ? (
      <div className={`flex items-center justify-between rounded-xl bg-[#047857] text-white h-10.5 px-1 shadow-xs ${list ? "w-40 shrink-0" : "w-full"}`}>
        <button
          type="button"
          disabled={updating}
          onClick={() => onQty(qty - 1)}
          className="w-10 h-full text-[18px] font-bold disabled:opacity-50 flex items-center justify-center cursor-pointer transition active:scale-95"
          aria-label={`Remove one ${product.name}`}
        >
          −
        </button>
        <span className="text-[13px] font-bold tabular">{updating ? "…" : `${qty} in cart`}</span>
        <button
          type="button"
          disabled={updating || (stock !== null && qty >= stock)}
          onClick={() => {
            bumpCart();
            onQty(qty + 1);
          }}
          className="w-10 h-full text-[18px] font-bold disabled:opacity-40 flex items-center justify-center cursor-pointer transition active:scale-95"
          aria-label={`Add one more ${product.name}`}
        >
          +
        </button>
      </div>
    ) : (
      <button
        type="button"
        disabled={updating || out}
        onClick={add}
        aria-label={`Add ${product.name} to cart`}
        className={`h-10.5 rounded-xl bg-[#047857] hover:bg-[#064E3B] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 shadow-xs transition active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none ${list ? "w-40 shrink-0" : "w-full"} cursor-pointer`}
      >
        {updating ? (
          <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
        ) : (
          <CartIcon className="w-4 h-4" />
        )}
        <span>{out ? "Out of Stock" : "Add to Cart"}</span>
      </button>
    );

  if (list) {
    return (
      <div className="group relative bg-white rounded-2xl border border-slate-200/90 p-4 transition hover:shadow-md hover:border-brand-200 flex flex-col sm:flex-row sm:items-center gap-4">
        <button
          type="button"
          onClick={() => toggleWish(product.id)}
          aria-pressed={wished}
          aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
          className={`absolute right-3.5 top-3.5 w-8 h-8 rounded-full flex items-center justify-center transition active:scale-90 z-10 cursor-pointer ${
            wished ? "text-rose-600" : "text-slate-300 hover:text-rose-500"
          }`}
        >
          <HeartIcon filled={wished} className="w-[18px] h-[18px]" />
        </button>

        <div className="relative w-24 h-24 sm:w-28 sm:h-28 shrink-0 rounded-xl bg-[#F3F4F2] overflow-hidden flex items-center justify-center group/img">
          <Link ref={imgBox} to={href} className="w-full h-full flex items-center justify-center" aria-label={`View ${product.name}`}>
            {img && !imgFailed ? (
              <img decoding="async"
                src={img}
                alt={product.name}
                loading="lazy"
                onError={() => setImgFailed(true)}
                className={`w-full h-full object-contain p-1.5 mix-blend-multiply transition-transform duration-300 group-hover:scale-105 ${out ? "opacity-50 grayscale" : ""}`}
              />
            ) : (
              <ProductPlaceholder name={product.name} category={product.category?.name} brand={product.brand} compact />
            )}
          </Link>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setShowViewModal(true);
            }}
            className="absolute inset-x-1 bottom-1 py-0.5 px-1.5 rounded-md bg-white/95 hover:bg-white text-slate-800 text-[10px] font-bold shadow-xs opacity-0 group-hover:opacity-100 transition-all duration-200 flex items-center justify-center gap-0.5 backdrop-blur-xs z-10 cursor-pointer"
          >
            <span>👁️</span>
            <span>Quick View</span>
          </button>
        </div>

        <div className="min-w-0 flex-1 pr-8">
          <Link to={href} title={product.name} className="block text-[14px] sm:text-[14.5px] font-bold text-slate-800 uppercase tracking-tight leading-snug line-clamp-1 hover:text-brand-700">
            {product.name}
          </Link>
          <div className="text-[11.5px] text-slate-400 font-medium uppercase tracking-wider mt-0.5">SKU: {product.sku}</div>
          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
            <span className="text-[17px] font-extrabold text-navy-900 tabular">
              {"₹" + Number(price).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            {off > 0 && <span className="text-[12px] font-bold text-rose-600">{off}% off</span>}
          </div>
        </div>

        {action}

        {showViewModal && (
          <ViewProductItemModal
            product={product}
            onClose={() => setShowViewModal(false)}
            onAddToCart={() => {
              add();
              setShowViewModal(false);
            }}
            viewPageHref={href}
          />
        )}
      </div>
    );
  }

  // Grid layout (matching the customer catalog screenshot precisely)
  return (
    <div className="group relative flex flex-col h-full bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-4.5 transition-all duration-200 hover:shadow-md hover:border-emerald-300 text-center shadow-2xs">
      {/* Wishlist icon at top-right */}
      <button
        type="button"
        onClick={() => toggleWish(product.id)}
        aria-pressed={wished}
        aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
        className={`absolute right-3.5 top-3.5 w-8 h-8 rounded-full flex items-center justify-center transition active:scale-90 z-10 cursor-pointer ${
          wished ? "text-rose-600" : "text-slate-300 hover:text-rose-500"
        }`}
      >
        <HeartIcon filled={wished} className="w-[18px] h-[18px]" />
      </button>

      {/* Product Image: top of card, larger and centered */}
      <div className="relative w-full aspect-square max-h-48 sm:max-h-52 flex items-center justify-center overflow-hidden mb-3 group/img">
        <Link ref={imgBox} to={href} className="w-full h-full flex items-center justify-center" aria-label={`View ${product.name}`}>
          {img && !imgFailed ? (
            <img decoding="async"
              src={img}
              alt={product.name}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className={`w-full h-full object-contain p-2 mix-blend-multiply transition-transform duration-300 group-hover:scale-105 ${out ? "opacity-50 grayscale" : ""}`}
            />
          ) : (
            <ProductPlaceholder name={product.name} category={product.category?.name} brand={product.brand} />
          )}
        </Link>
        {/* Subtle Hover Quick View Pill */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setShowViewModal(true);
          }}
          className="absolute inset-x-2 bottom-1 py-1 px-2.5 rounded-lg bg-white/95 hover:bg-white text-slate-800 text-[11px] font-bold shadow-xs opacity-0 group-hover:opacity-100 transition-all duration-200 flex items-center justify-center gap-1 backdrop-blur-xs z-10 cursor-pointer"
        >
          <span>👁️</span>
          <span>Quick View</span>
        </button>
      </div>

      {/* Product Name: clean, compact uppercase typography */}
      <Link
        to={href}
        title={product.name}
        className="block text-[13px] sm:text-[13.5px] font-bold text-slate-800 uppercase tracking-tight leading-snug line-clamp-1 hover:text-brand-700 transition"
      >
        {product.name}
      </Link>

      {/* SKU: smaller, light-grey text */}
      <div className="text-[11px] sm:text-[11.5px] text-slate-400 font-medium uppercase tracking-wider mt-0.5">
        SKU: {product.sku}
      </div>

      {/* Price & Discount: highlighted in bold, subtle red discount */}
      <div className="mt-1.5 mb-3 flex items-center justify-center gap-1.5 flex-wrap">
        <span className="text-[16px] sm:text-[17px] font-extrabold text-slate-900 tabular">
          {"₹" + Number(price).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
        {off > 0 && (
          <span className="text-[11.5px] sm:text-[12px] font-bold text-rose-600">
            {off}% off
          </span>
        )}
      </div>

      {/* Consistent green Add to Cart button at bottom */}
      <div className="mt-auto w-full">
        {action}
      </div>

      {showViewModal && (
        <ViewProductItemModal
          product={product}
          onClose={() => setShowViewModal(false)}
          onAddToCart={() => {
            add();
            setShowViewModal(false);
          }}
          viewPageHref={href}
        />
      )}
    </div>
  );
}

/** Skeleton placeholder matching ProductCard's footprint. */
export function ProductCardSkeleton() {
  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-4.5 flex flex-col items-center text-center space-y-3">
      <div className="w-full aspect-square max-h-48 rounded-xl bg-slate-100 animate-pulse" />
      <div className="h-4 w-3/4 rounded bg-slate-100 animate-pulse" />
      <div className="h-3 w-1/3 rounded bg-slate-100 animate-pulse" />
      <div className="h-5 w-1/2 rounded bg-slate-100 animate-pulse" />
      <div className="h-10 w-full rounded-xl bg-slate-100 animate-pulse mt-auto" />
    </div>
  );
}

export function HeartIcon({ className, filled }: { className?: string; filled?: boolean }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
}

export function BoxIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.4} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
    </svg>
  );
}

export function CartIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
  );
}
