import { useState } from "react";
import ProductItemIcon from "./ProductItemIcon";
import { resolveAssetUrl } from "../api/client";
import { sortProductImages } from "../utils/productImages";

export interface ViewableProduct {
  id: number;
  name: string;
  sku?: string;
  brand?: string | null;
  category?: { id?: number; name: string; imageUrl?: string | null } | null;
  selling_price?: number;
  mrp?: number;
  pricing?: {
    sellingPriceInclTax?: number;
    unitPrice?: number;
    mrp?: number;
  };
  images?: Array<{ id?: number; url: string; is_primary?: boolean }>;
}

interface ViewProductItemModalProps {
  product: ViewableProduct | null;
  onClose: () => void;
  onEdit?: (product: any) => void;
  onAddToCart?: (product: any) => void;
  viewPageHref?: string;
}

export default function ViewProductItemModal({
  product,
  onClose,
  onEdit,
  onAddToCart,
  viewPageHref,
}: ViewProductItemModalProps) {
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);

  if (!product) return null;

  const images = sortProductImages(product.images);
  const primaryImg = images.find((i) => i.is_primary) || images[0];
  const activeImage = images[selectedPhotoIndex]?.url || primaryImg?.url || null;
  const displayPrice =
    product.selling_price ??
    product.pricing?.sellingPriceInclTax ??
    product.pricing?.unitPrice ??
    0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-7 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150 max-h-[92dvh] overflow-y-auto space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-slate-100 gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wider">
                {product.category?.name || "General Category"}
              </span>
              <span className="text-xs font-mono text-slate-400">SKU: {product.sku}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 truncate" title={product.name}>
              {product.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center font-bold text-base transition shrink-0"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Focused Showcase: Product Icon & Product Photo */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {/* 1. PRODUCT ICON SECTION */}
          <div className="flex flex-col bg-slate-50/80 rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <span>🏷️</span> Product Icon
              </span>
              <span className="text-[10px] font-semibold text-slate-400 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                Category Symbol
              </span>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center py-6">
              <ProductItemIcon
                name={product.name}
                category={product.category?.name || product.brand}
                sku={product.sku}
                size="2xl"
                iconOnly={true}
                className="shadow-md"
              />
              <span className="mt-4 text-xs font-bold text-slate-700 text-center">
                {product.category?.name || "Standard Accessory"}
              </span>
              <span className="text-[10.5px] text-slate-400 font-mono mt-0.5 text-center">
                Device Icon Mapping
              </span>
            </div>
          </div>

          {/* 2. PRODUCT PHOTO SECTION */}
          <div className="flex flex-col bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <span>📸</span> Product Photo
              </span>
              <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                {images.length > 0 ? `${images.length} Image${images.length > 1 ? "s" : ""}` : "No Photo"}
              </span>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center min-h-[180px]">
              {activeImage ? (
                <div className="w-full h-48 sm:h-52 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-center p-2 overflow-hidden group relative">
                  <img
                    src={resolveAssetUrl(activeImage) || undefined}
                    alt={product.name}
                    className="max-h-full max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
                  />
                </div>
              ) : (
                <div className="w-full h-48 sm:h-52 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                  <span className="text-3xl mb-1.5 opacity-50">📷</span>
                  <span className="text-xs font-bold text-slate-600">No Photo Uploaded</span>
                  <span className="text-[10.5px] text-slate-400 mt-1 max-w-[200px]">
                    Upload catalog photos anytime in Edit Product.
                  </span>
                </div>
              )}

              {/* Photo Thumbnails Strip (if multiple photos exist) */}
              {images.length > 1 && (
                <div className="flex items-center gap-2 mt-3 overflow-x-auto w-full pb-1">
                  {images.map((img, idx) => (
                    <button
                      key={img.id || idx}
                      type="button"
                      onClick={() => setSelectedPhotoIndex(idx)}
                      className={`w-11 h-11 rounded-lg border overflow-hidden p-0.5 shrink-0 transition ${
                        selectedPhotoIndex === idx
                          ? "border-emerald-600 ring-2 ring-emerald-500/20"
                          : "border-slate-200 hover:border-slate-300 opacity-70 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={resolveAssetUrl(img.url) || undefined}
                        alt=""
                        className="w-full h-full object-cover rounded-md"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-3">
          <div className="text-xs text-slate-400">
            Price: <strong className="text-slate-800">₹{Number(displayPrice).toFixed(2)}</strong>
          </div>
          <div className="flex items-center gap-2">
            {onAddToCart && (
              <button
                type="button"
                onClick={() => {
                  onAddToCart(product);
                  onClose();
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5"
              >
                <span>🛒</span> + Add to Cart
              </button>
            )}
            {viewPageHref && (
              <a
                href={viewPageHref}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1"
              >
                <span>Full Page →</span>
              </a>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(product);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition"
              >
                Edit Product
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
