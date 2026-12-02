import { Link } from "react-router-dom";
import { useCompareStore } from "../store/compareStore";
import { listingHref, rupees } from "./MarketCard";
import { resolveAssetUrl } from "../api/client";
import { ProductPlaceholder } from "./ProductArt";

export default function CompareDrawer() {
  const { items, isOpen, setIsOpen, removeItem, clearCompare } = useCompareStore();

  if (items.length === 0) return null;

  return (
    <>
      {/* Floating Bottom Dock */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-navy-900/95 backdrop-blur-md text-white px-4 py-2.5 rounded-full shadow-2xl border border-white/10 flex items-center gap-3 animate-fade-in max-w-[95vw]">
        <div className="flex -space-x-2 overflow-hidden items-center">
          {items.map((item) => (
            <div
              key={item.productId}
              className="w-8 h-8 rounded-full bg-white ring-2 ring-navy-900 overflow-hidden flex items-center justify-center relative group"
              title={item.name}
            >
              {item.imageUrl ? (
                <img loading="lazy" decoding="async" src={resolveAssetUrl(item.imageUrl) || ""} alt="" className="w-full h-full object-contain p-0.5" />
              ) : (
                <span className="text-[9px] font-bold text-navy-900">{item.name.slice(0, 2)}</span>
              )}
            </div>
          ))}
        </div>

        <span className="text-[13px] font-medium hidden sm:inline">
          {items.length} {items.length === 1 ? "product" : "products"} selected
        </span>

        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="bg-brand-500 hover:bg-brand-400 text-slate-900 text-[12.5px] font-bold px-3 py-1.5 rounded-full transition-colors flex items-center gap-1.5"
        >
          Compare Side-by-Side
        </button>

        <button
          type="button"
          onClick={clearCompare}
          className="text-slate-400 hover:text-white text-[12px] px-2 py-1 rounded-full transition-colors"
          title="Clear all comparison items"
        >
          Clear
        </button>
      </div>

      {/* Comparison Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-[18px] font-bold text-navy-900">Product Comparison</h3>
                <p className="text-[12px] text-slate-500">Compare pricing, specifications, and availability across shops</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearCompare}
                  className="text-[12px] text-slate-500 hover:text-rose-600 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-rose-200 transition-colors"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="w-8 h-8 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold flex items-center justify-center transition-colors"
                  aria-label="Close comparison"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Comparison Table */}
            <div className="overflow-x-auto p-6 flex-1">
              <table className="w-full border-collapse">
                <tbody>
                  {/* Images & Remove */}
                  <tr className="border-b border-slate-100">
                    <td className="w-32 py-4 text-[13px] font-semibold text-slate-500 align-top">Product</td>
                    {items.map((item) => (
                      <td key={item.productId} className="min-w-[200px] p-4 text-center align-top relative">
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          className="absolute top-2 right-2 text-slate-400 hover:text-rose-600 text-xs font-bold"
                          title="Remove item"
                        >
                          ✕
                        </button>
                        <div className="relative overflow-hidden aspect-square w-28 h-28 mx-auto rounded-2xl bg-[#F3F4F2] p-2 flex items-center justify-center mb-3">
                          {item.imageUrl ? (
                            <img loading="lazy" decoding="async" src={resolveAssetUrl(item.imageUrl) || ""} alt="" className="w-full h-full object-contain mix-blend-multiply" />
                          ) : (
                            <ProductPlaceholder name={item.name} category={item.category} brand={item.brand} />
                          )}
                        </div>
                        <div className="font-bold text-[14px] text-navy-900 line-clamp-2 leading-snug">{item.name}</div>
                        <div className="text-[11.5px] text-slate-500 mt-0.5">Sold by {item.shop.name}</div>
                      </td>
                    ))}
                  </tr>

                  {/* Price */}
                  <tr className="border-b border-slate-100 bg-slate-50/50">
                    <td className="py-3 px-2 text-[13px] font-semibold text-slate-500">Price</td>
                    {items.map((item) => (
                      <td key={item.productId} className="p-3 text-center">
                        <span className="text-[18px] font-extrabold text-navy-900 tabular">{rupees(item.price)}</span>
                        {item.mrp > item.price && (
                          <div className="text-[11.5px] text-slate-400">
                            MRP <s>{rupees(item.mrp)}</s>
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>

                  {/* Savings / Discount */}
                  <tr className="border-b border-slate-100">
                    <td className="py-3 px-2 text-[13px] font-semibold text-slate-500">Discount</td>
                    {items.map((item) => (
                      <td key={item.productId} className="p-3 text-center">
                        {item.discountPercent > 0 ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                            {item.discountPercent}% OFF
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[12px]">—</span>
                        )}
                      </td>
                    ))}
                  </tr>

                  {/* Stock Status */}
                  <tr className="border-b border-slate-100 bg-slate-50/50">
                    <td className="py-3 px-2 text-[13px] font-semibold text-slate-500">Availability</td>
                    {items.map((item) => (
                      <td key={item.productId} className="p-3 text-center">
                        {item.inStock ? (
                          <span className="text-emerald-700 font-semibold text-[12.5px]">✓ In Stock</span>
                        ) : (
                          <span className="text-rose-600 font-semibold text-[12.5px]">Out of Stock</span>
                        )}
                      </td>
                    ))}
                  </tr>

                  {/* Brand */}
                  <tr className="border-b border-slate-100">
                    <td className="py-3 px-2 text-[13px] font-semibold text-slate-500">Brand</td>
                    {items.map((item) => (
                      <td key={item.productId} className="p-3 text-center text-[13px] text-slate-700">
                        {item.brand || "—"}
                      </td>
                    ))}
                  </tr>

                  {/* Category */}
                  <tr className="border-b border-slate-100 bg-slate-50/50">
                    <td className="py-3 px-2 text-[13px] font-semibold text-slate-500">Category</td>
                    {items.map((item) => (
                      <td key={item.productId} className="p-3 text-center text-[13px] text-slate-700">
                        {item.category || "General"}
                      </td>
                    ))}
                  </tr>

                  {/* SKU */}
                  <tr className="border-b border-slate-100">
                    <td className="py-3 px-2 text-[13px] font-semibold text-slate-500">SKU</td>
                    {items.map((item) => (
                      <td key={item.productId} className="p-3 text-center font-mono text-[11.5px] text-slate-500">
                        {item.sku}
                      </td>
                    ))}
                  </tr>

                  {/* Action */}
                  <tr>
                    <td className="py-4 px-2 text-[13px] font-semibold text-slate-500">Action</td>
                    {items.map((item) => (
                      <td key={item.productId} className="p-4 text-center">
                        <Link
                          to={listingHref(item)}
                          onClick={() => setIsOpen(false)}
                          className="btn-primary text-xs px-4 py-2 block w-full text-center"
                        >
                          View Details
                        </Link>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
