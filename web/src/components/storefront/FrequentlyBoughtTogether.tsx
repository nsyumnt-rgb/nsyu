import { useEffect, useState } from "react";
import {
  getFrequentlyBoughtTogetherApi,
  addListingToMarketCart,
  type FrequentlyBoughtTogetherData,
} from "../../api/marketplace";
import { useCartDrawerStore } from "../../store/cartDrawerStore";
import { rupees } from "../MarketCard";
import { resolveAssetUrl } from "../../api/client";

interface FrequentlyBoughtTogetherProps {
  shopId: number;
  productId: number;
}

export default function FrequentlyBoughtTogether({
  shopId,
  productId,
}: FrequentlyBoughtTogetherProps) {
  const [data, setData] = useState<FrequentlyBoughtTogetherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [adding, setAdding] = useState(false);
  const [addedMsg, setAddedMsg] = useState(false);
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getFrequentlyBoughtTogetherApi(shopId, productId)
      .then((res) => {
        if (!active || !res) return;
        setData(res);
        // Default: all bundle items selected
        const allIds = [res.primaryProduct.productId, ...res.bundleItems.map((b) => b.productId)];
        setSelectedIds(allIds);
      })
      .catch((err) => console.warn("Failed to load bundle recommendations:", err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shopId, productId]);

  if (loading || !data || data.bundleItems.length === 0) {
    return null;
  }

  const allItems = [data.primaryProduct, ...data.bundleItems];
  const selectedItems = allItems.filter((it) => selectedIds.includes(it.productId));

  // Compute live prices based on current user selection
  const rawTotal = selectedItems.reduce((sum, it) => sum + (Number(it.price) || 0), 0);
  const isFullBundle = selectedItems.length > 1;
  const discountPercent = isFullBundle ? 5 : 0;
  const finalBundlePrice = Math.round(rawTotal * (1 - discountPercent / 100));
  const savings = rawTotal - finalBundlePrice;

  const toggleSelect = (id: number) => {
    // Primary item cannot be deselected
    if (id === data.primaryProduct.productId) return;
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((x) => x !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleAddBundleToCart = async () => {
    if (selectedItems.length === 0) return;
    setAdding(true);
    try {
      for (const item of selectedItems) {
        await addListingToMarketCart(item, 1);
      }
      setAddedMsg(true);
      window.dispatchEvent(new Event("market-cart-changed"));
      setTimeout(() => {
        setAddedMsg(false);
        openDrawer();
      }, 700);
    } catch (err: any) {
      console.error("Failed to add bundle to cart:", err);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="card p-5 sm:p-6 space-y-4 border border-amber-200/90 bg-gradient-to-br from-white via-amber-50/20 to-orange-50/30">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-xl">✨</span>
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              Frequently Bought Together
            </h3>
            <p className="text-[11px] text-slate-500">
              Bundle items together and save an extra 5% instant discount (Feature 34).
            </p>
          </div>
        </div>

        {isFullBundle && (
          <span className="px-2.5 py-1 bg-amber-100 text-amber-900 rounded-lg text-xs font-bold font-mono">
            🎉 5% Bundle Discount Applied
          </span>
        )}
      </div>

      {/* Bundle Items Visual Connector */}
      <div className="flex flex-col lg:flex-row items-center justify-between gap-5">
        {/* Products Row with '+' signs */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-center sm:justify-start">
          {allItems.map((item, idx) => {
            const isSelected = selectedIds.includes(item.productId);
            const isPrimary = item.productId === data.primaryProduct.productId;
            const imgSrc = resolveAssetUrl(item.imageUrl);

            return (
              <div key={item.productId} className="flex items-center gap-2 sm:gap-3">
                {idx > 0 && (
                  <span className="text-slate-400 font-black text-lg select-none">+</span>
                )}
                <div
                  onClick={() => toggleSelect(item.productId)}
                  className={`w-28 sm:w-32 p-2.5 rounded-2xl border transition cursor-pointer text-center space-y-1.5 ${
                    isSelected
                      ? "bg-white border-amber-300 shadow-2xs ring-1 ring-amber-300"
                      : "bg-slate-50/60 border-slate-200 opacity-60 hover:opacity-100"
                  }`}
                >
                  <div className="relative aspect-square w-full rounded-xl bg-slate-100 overflow-hidden flex items-center justify-center">
                    {imgSrc ? (
                      <img loading="lazy" decoding="async" src={imgSrc} alt={item.name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-2xl">📦</span>
                    )}
                    {isPrimary && (
                      <span className="absolute top-1 left-1 bg-navy-950 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                        This item
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] font-bold text-slate-800 line-clamp-1 truncate" title={item.name}>
                    {item.name}
                  </p>

                  <div className="text-xs font-black text-navy-950">
                    {rupees(item.price)}
                  </div>

                  <label className="flex items-center justify-center gap-1.5 text-[10.5px] font-semibold text-slate-600 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={isPrimary}
                      onChange={() => toggleSelect(item.productId)}
                      className="rounded text-amber-600 focus:ring-amber-500 w-3.5 h-3.5"
                    />
                    <span>{isSelected ? "Included" : "Add"}</span>
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pricing Summary & Action Box */}
        <div className="w-full lg:w-72 bg-white p-4 rounded-2xl border border-amber-200 shadow-2xs space-y-3 shrink-0">
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-500">
              <span>Selected items ({selectedItems.length}):</span>
              <span className="tabular font-semibold line-through text-slate-400">
                {savings > 0 ? rupees(rawTotal) : ""}
              </span>
            </div>

            {savings > 0 && (
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>Bundle Discount (5%):</span>
                <span className="tabular">- {rupees(savings)}</span>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex justify-between items-baseline">
              <span className="font-bold text-slate-800">Total Price:</span>
              <span className="text-xl font-black text-emerald-800 tabular">
                {rupees(finalBundlePrice)}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={adding || selectedItems.length === 0}
            onClick={handleAddBundleToCart}
            className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {adding ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Adding Bundle…</span>
              </>
            ) : addedMsg ? (
              <span>✓ Bundle Added!</span>
            ) : (
              <span>🛒 Add {selectedItems.length} Items to Cart</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
