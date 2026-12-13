import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { resolveAssetUrl } from "../api/client";
import { sortProductImages } from "../utils/productImages";

export interface ViewableProduct {
  id: number;
  name: string;
  sku?: string;
  brand?: string | null;
  unit?: string | null;
  description?: string | null;
  category?: { id?: number; name: string; imageUrl?: string | null } | null;
  selling_price?: number;
  mrp?: number;
  pricing?: {
    sellingPriceInclTax?: number;
    unitPrice?: number;
    mrp?: number;
    gstPercent?: number;
  };
  inventory?: {
    availableStock?: number | null;
    isAvailable?: boolean;
    availability?: string;
    showStockQty?: boolean;
  };
  images?: Array<{ id?: number; url: string; is_primary?: boolean }>;
  /** Marketplace: the shop selling it. */
  shopName?: string | null;
}

interface ViewProductItemModalProps {
  product: ViewableProduct | null;
  onClose: () => void;
  onEdit?: (product: any) => void;
  onAddToCart?: (product: any) => void;
  viewPageHref?: string;
  /** POS billing sells even at 0 stock: hide "Out of stock" and keep Add enabled. */
  ignoreStock?: boolean;
  /** How many of this product are already in the cart (shown on the button). */
  cartQty?: number;
}

const inr = (n: number) => {
  const v = Number(n || 0);
  const whole = Math.abs(v % 1) < 0.005;
  return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
};

/** Same price rules as the product cards: live price first, then selling price. */
function priceOf(p: any) {
  const live = Number(p?.live_price ?? p?.livePrice ?? 0);
  const price =
    live > 0
      ? live
      : Number(p?.pricing?.sellingPriceInclTax ?? p?.selling_price ?? p?.pricing?.unitPrice ?? p?.price ?? 0);
  const mrp = Number(p?.pricing?.mrp ?? p?.mrp ?? 0);
  const off = mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0;
  return { price, mrp, off };
}

/** Stock label from whatever stock info the product carries (null when unknown). */
function stockOf(p: any): { label: string; tone: "ok" | "low" | "out" } | null {
  const inv = p?.inventory;
  if (inv) {
    const qty = inv.availableStock;
    const showQty = inv.showStockQty && typeof qty === "number";
    if (inv.availability === "out_of_stock" || inv.isAvailable === false) return { label: "Out of stock", tone: "out" };
    if (inv.availability === "low_stock") return { label: showQty ? `Only ${qty} left` : "Low stock", tone: "low" };
    if (inv.availability === "in_stock" || inv.isAvailable) return { label: showQty ? `${qty} in stock` : "In stock", tone: "ok" };
    return null;
  }
  const raw = p?.stock ?? p?.quantity ?? p?.current_stock;
  if (raw === undefined || raw === null || raw === "") return null;
  const qty = Number(raw);
  if (!Number.isFinite(qty)) return null;
  if (qty <= 0) return { label: "Out of stock", tone: "out" };
  return { label: `${qty} in stock`, tone: qty <= 5 ? "low" : "ok" };
}

export default function ViewProductItemModal({
  product,
  onClose,
  onEdit,
  onAddToCart,
  viewPageHref,
  ignoreStock = false,
  cartQty = 0,
}: ViewProductItemModalProps) {
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);

  useEffect(() => {
    setSelectedPhotoIndex(0);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [product, onClose]);

  if (!product) return null;

  const p: any = product;
  const images = sortProductImages(product.images);
  const primaryIdx = Math.max(0, images.findIndex((i) => i.is_primary));
  const active = images[selectedPhotoIndex] || images[primaryIdx] || null;
  const activeUrl = active ? resolveAssetUrl(active.url) : null;

  const { price, mrp, off } = priceOf(p);
  const rawStock = stockOf(p);
  const stock = ignoreStock && rawStock?.tone === "out" ? null : rawStock;
  const outOfStock = stock?.tone === "out";
  const gst = Number(p?.pricing?.gstPercent ?? p?.gst_percent ?? p?.gstPercent ?? 0);
  const description = (p.description || "").trim();

  const boxVal = String(p.box_number || p.category_attributes?.box || p.category_attributes?.box_number || p.stocks?.[0]?.box_number || p.boxStocks?.[0]?.box_number || "").trim();
  const rackVal = String(p.rack_number || p.category_attributes?.rack || p.category_attributes?.rack_number || p.stocks?.[0]?.rack_number || p.boxStocks?.[0]?.rack_number || "").trim();
  const details: Array<[string, string]> = [];
  if (product.sku) details.push(["SKU", product.sku]);
  if (product.brand) details.push(["Brand", product.brand]);
  if (product.category?.name) details.push(["Category", product.category.name]);
  if (boxVal) details.push(["Box", boxVal]);
  if (rackVal) details.push(["Rack", rackVal]);
  if (p.unit) details.push(["Unit", String(p.unit)]);
  if (product.shopName) details.push(["Sold by", product.shopName]);

  const stockCls =
    stock?.tone === "out"
      ? "bg-rose-50 text-rose-700 border-rose-200"
      : stock?.tone === "low"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-emerald-50 text-emerald-700 border-emerald-200";

  // Drawn at page level so cards, headers and bottom menus can't cover it.
  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
      onClick={(e) => {
        // Portal events still bubble to the product card in React; stop them here.
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="view-product-title"
        className="relative bg-white rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/90 hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition shadow-sm"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div className="grid grid-cols-1 md:grid-cols-2">
          {/* LEFT: product photos */}
          <div className="p-4 sm:p-6 md:border-r border-slate-100">
            <div className="relative aspect-square w-full bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-center overflow-hidden">
              {activeUrl ? (
                <img decoding="async" src={activeUrl} alt={product.name} className="max-h-full max-w-full object-contain p-4" />
              ) : (
                <div className="flex flex-col items-center text-slate-400 text-center px-6">
                  <svg className="w-12 h-12 mb-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <circle cx="9" cy="10" r="1.6" />
                    <path d="M21 16l-5-5-8 8" />
                  </svg>
                  <span className="text-sm font-semibold text-slate-500">No photo yet</span>
                </div>
              )}
              {off > 0 && (
                <span className="absolute top-3 left-3 px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold shadow-sm">
                  {off}% OFF
                </span>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex items-center gap-2 mt-3 overflow-x-auto pb-1">
                {images.map((img, idx) => {
                  const isActive = (images[selectedPhotoIndex] || images[primaryIdx]) === img;
                  return (
                    <button
                      key={img.id || idx}
                      type="button"
                      onClick={() => setSelectedPhotoIndex(idx)}
                      aria-label={`Photo ${idx + 1}`}
                      className={`w-14 h-14 rounded-xl border bg-white overflow-hidden p-1 shrink-0 transition ${
                        isActive
                          ? "border-emerald-600 ring-2 ring-emerald-500/20"
                          : "border-slate-200 hover:border-slate-300 opacity-70 hover:opacity-100"
                      }`}
                    >
                      <img decoding="async" src={resolveAssetUrl(img.url) || undefined} alt="" className="w-full h-full object-contain" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: product details */}
          <div className="p-5 sm:p-7 flex flex-col">
            {product.category?.name && (
              <span className="self-start px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-800 uppercase tracking-wider">
                {product.category.name}
              </span>
            )}
            <h2 id="view-product-title" className="mt-2 pr-8 text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
              {product.name}
            </h2>
            {product.brand && <p className="mt-1 text-sm text-slate-500">by {product.brand}</p>}

            {/* Price */}
            <div className="mt-4 flex items-end gap-2.5 flex-wrap">
              <span className="text-3xl font-extrabold text-slate-900 tracking-tight">{inr(price)}</span>
              {mrp > price && <span className="text-base text-slate-400 line-through mb-0.5">{inr(mrp)}</span>}
              {off > 0 && <span className="text-sm font-bold text-rose-600 mb-0.5">{off}% off</span>}
            </div>
            <p className="mt-1 text-[12px] text-slate-500">
              {gst > 0 ? `Inclusive of ${gst}% GST` : "Inclusive of all taxes"}
              {mrp > price ? ` · You save ${inr(mrp - price)}` : ""}
            </p>

            {stock && (
              <span className={`mt-3 self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[12px] font-semibold ${stockCls}`}>
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                {stock.label}
              </span>
            )}

            {/* Details */}
            {details.length > 0 && (
              <dl className="mt-5 rounded-2xl border border-slate-100 divide-y divide-slate-100 text-sm">
                {details.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="font-semibold text-slate-800 text-right break-all">{v}</dd>
                  </div>
                ))}
              </dl>
            )}

            {description && (
              <div className="mt-5">
                <h3 className="text-[12px] font-bold uppercase tracking-wider text-slate-500">About this product</h3>
                <p className="mt-1.5 text-sm text-slate-700 leading-relaxed whitespace-pre-line max-h-40 overflow-y-auto">
                  {description}
                </p>
              </div>
            )}

            {/* Actions */}
            <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center gap-2 md:mt-auto">
              {onAddToCart && (
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    onAddToCart(product);
                    onClose();
                  }}
                  className="flex-1 min-w-[140px] h-11 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold transition shadow-sm flex items-center justify-center gap-2"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="9" cy="20" r="1.5" />
                    <circle cx="18" cy="20" r="1.5" />
                    <path d="M3 4h2l2.5 11h11L21 7H6.2" />
                  </svg>
                  {outOfStock ? "Out of stock" : cartQty > 0 ? `✓ ${cartQty} in cart · Add 1 more` : "Add to Cart"}
                </button>
              )}
              {viewPageHref && (
                <Link
                  to={viewPageHref.replace(/^#/, "")}
                  onClick={onClose}
                  className="h-11 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-sm font-bold transition inline-flex items-center gap-1"
                >
                  Full details →
                </Link>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(product);
                  }}
                  className="h-11 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-sm font-bold transition"
                >
                  Edit Product
                </button>
              )}
              {!onAddToCart && !onEdit && !viewPageHref && (
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 px-5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-bold transition"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
