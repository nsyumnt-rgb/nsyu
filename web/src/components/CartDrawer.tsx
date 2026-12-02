import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCartDrawerStore, type SavedForLaterItem } from "../store/cartDrawerStore";
import {
  getMarketCart,
  setMarketCartItem,
  addListingToMarketCart,
  type MarketCart,
} from "../api/marketplace";
import { resolveAssetUrl, apiErrorMessage } from "../api/client";
import { rupees } from "./MarketCard";
import { ProductPlaceholder } from "./ProductArt";
import { usePortalStore } from "../store/portalStore";

export default function CartDrawer() {
  const navigate = useNavigate();
  const customer = usePortalStore((s) => s.customer);
  const { isOpen, closeDrawer, savedForLater, saveItemForLater, removeSavedItem } = useCartDrawerStore();

  const [cart, setCart] = useState<MarketCart | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);

  const fetchCart = async () => {
    try {
      const data = await getMarketCart();
      setCart(data);
    } catch (e) {
      console.error("Cart fetch error:", e);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      fetchCart().finally(() => setLoading(false));
    }
  }, [isOpen, customer]);

  useEffect(() => {
    const handleCartChanged = () => {
      fetchCart();
    };
    window.addEventListener("market-cart-changed", handleCartChanged);
    return () => window.removeEventListener("market-cart-changed", handleCartChanged);
  }, []);

  // Close on Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) closeDrawer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, closeDrawer]);

  async function handleSetQty(shopId: number, productId: number, qty: number) {
    const key = `${shopId}-${productId}`;
    setBusyItem(key);
    setErrMsg(null);
    try {
      const updated = await setMarketCartItem(shopId, productId, qty);
      setCart(updated);
      window.dispatchEvent(new Event("market-cart-changed"));
    } catch (err) {
      setErrMsg(apiErrorMessage(err, "Failed to update quantity"));
    } finally {
      setBusyItem(null);
    }
  }

  async function handleSaveForLater(shopId: number, it: any, shop: any) {
    saveItemForLater({
      productId: it.productId,
      name: it.name,
      brand: it.brand,
      sku: it.sku,
      unitPrice: it.unitPrice,
      mrp: it.mrp,
      discountPercent: it.discountPercent,
      imageUrl: it.imageUrl,
      availableStock: it.availableStock,
      shop: { id: shop.id, name: shop.name, code: shop.code },
    });
    await handleSetQty(shopId, it.productId, 0);
  }

  async function handleMoveToCart(item: SavedForLaterItem) {
    setErrMsg(null);
    try {
      await addListingToMarketCart(
        {
          productId: item.productId,
          name: item.name,
          brand: item.brand || null,
          sku: item.sku || "",
          category: item.category || null,
          price: item.unitPrice,
          mrp: item.mrp || item.unitPrice,
          discountPercent: item.discountPercent || 0,
          gstPercent: 0,
          stock: item.availableStock || 99,
          inStock: true,
          imageUrl: item.imageUrl || null,
          shop: item.shop as any,
        },
        1
      );
      removeSavedItem(item.shop.id, item.productId);
      window.dispatchEvent(new Event("market-cart-changed"));
      await fetchCart();
    } catch (err) {
      setErrMsg(apiErrorMessage(err, "Could not move item to cart"));
    }
  }

  function handleCheckout() {
    closeDrawer();
    if (!customer) {
      sessionStorage.setItem("post_login_redirect", "/market/checkout");
      window.dispatchEvent(new CustomEvent("open-login-modal", { detail: { tab: "customer" } }));
    } else {
      navigate("/market/checkout");
    }
  }

  function copyCoupon(code: string) {
    navigator.clipboard.writeText(code);
    setCopiedCoupon(code);
    setTimeout(() => setCopiedCoupon(null), 2000);
  }

  if (!isOpen) return null;

  const groups = cart?.groups || [];
  const totalItems = cart?.itemCount || 0;
  const totalPrice = cart?.total || 0;
  const freeDeliveryThreshold = 499;
  const freeDeliveryRemaining = Math.max(0, freeDeliveryThreshold - totalPrice);
  const freeDeliveryProgress = Math.min(100, Math.round((totalPrice / freeDeliveryThreshold) * 100));

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity duration-300"
        onClick={closeDrawer}
        aria-hidden="true"
      />

      {/* Drawer Panel */}
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col transform transition-transform ease-out duration-300 animate-slide-left">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-white z-10">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">🛍️</span>
              <div>
                <h2 className="text-base font-bold text-navy-950 flex items-center gap-2">
                  Shopping Cart
                  <span className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 text-xs font-bold border border-brand-200/60">
                    {totalItems} {totalItems === 1 ? "item" : "items"}
                  </span>
                </h2>
                <p className="text-[11.5px] text-slate-400">Items saved across your preferred stores</p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeDrawer}
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Close cart drawer"
            >
              ✕
            </button>
          </div>

          {/* Free Delivery Bar */}
          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 text-xs">
            {freeDeliveryRemaining > 0 ? (
              <div>
                <div className="flex justify-between font-medium text-slate-600 mb-1.5">
                  <span>
                    Add <b className="text-brand-700">{rupees(freeDeliveryRemaining)}</b> more for <b>FREE Delivery</b>!
                  </span>
                  <span className="font-bold text-slate-800">{freeDeliveryProgress}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-brand-600 transition-all duration-300"
                    style={{ width: `${freeDeliveryProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 font-bold text-emerald-700">
                <span>🎉</span> You've unlocked FREE standard delivery!
              </div>
            )}
          </div>

          {errMsg && (
            <div className="m-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex justify-between items-center">
              <span>{errMsg}</span>
              <button onClick={() => setErrMsg(null)} className="font-bold text-rose-800 ml-2">✕</button>
            </div>
          )}

          {/* Cart Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6">
            {loading ? (
              <div className="space-y-4 animate-pulse">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-20 bg-slate-100 rounded-xl" />
                ))}
              </div>
            ) : groups.length === 0 ? (
              <div className="text-center py-12 px-4">
                <div className="w-16 h-16 rounded-2xl bg-slate-50 text-slate-400 flex items-center justify-center text-3xl mx-auto mb-3 border border-slate-200/60">
                  🛒
                </div>
                <h3 className="text-base font-bold text-navy-900">Your cart is empty</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                  Looks like you haven't added anything to your cart yet.
                </p>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      navigate("/market/search");
                    }}
                    className="btn-primary text-xs px-5 py-2.5 rounded-xl shadow-xs"
                  >
                    Start Shopping →
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {groups.map((group) => {
                  const items = group.cart?.items || [];
                  if (!items.length) return null;

                  return (
                    <div key={group.shop.id} className="rounded-2xl border border-slate-200/80 overflow-hidden bg-white shadow-2xs">
                      {/* Shop Header */}
                      <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 font-bold text-navy-900">
                          <span className="text-sm">🏬</span>
                          <span>{group.shop.name}</span>
                        </div>
                        <span className="font-bold text-slate-700 tabular">
                          {rupees(group.cart?.estimatedTotal || 0)}
                        </span>
                      </div>

                      {/* Items */}
                      <ul className="divide-y divide-slate-100">
                        {items.map((it) => {
                          const key = `${group.shop.id}-${it.productId}`;
                          const isBusy = busyItem === key;

                          return (
                            <li key={key} className="p-3.5 flex gap-3 hover:bg-slate-50/50 transition-colors">
                              <Link
                                to={`/market/p/${group.shop.id}/${it.productId}`}
                                onClick={closeDrawer}
                                className="relative w-16 h-16 rounded-xl bg-slate-100 flex items-center justify-center shrink-0 overflow-hidden border border-slate-200/50"
                              >
                                {it.imageUrl ? (
                                  <img loading="lazy" decoding="async"
                                    src={resolveAssetUrl(it.imageUrl) ?? undefined}
                                    alt=""
                                    className="w-full h-full object-contain p-1.5 mix-blend-multiply"
                                  />
                                ) : (
                                  <ProductPlaceholder name={it.name} compact />
                                )}
                              </Link>

                              <div className="flex-1 min-w-0">
                                <Link
                                  to={`/market/p/${group.shop.id}/${it.productId}`}
                                  onClick={closeDrawer}
                                  className="text-xs font-semibold text-navy-900 hover:text-brand-700 line-clamp-1"
                                >
                                  {it.name}
                                </Link>

                                <div className="mt-1 flex items-baseline gap-2 text-xs">
                                  <span className="font-bold text-navy-950">{rupees(it.unitPrice)}</span>
                                  {it.mrp && it.mrp > it.unitPrice && (
                                    <span className="text-[11px] text-slate-400 line-through">{rupees(it.mrp)}</span>
                                  )}
                                </div>

                                {/* Controls: Qty + Actions */}
                                <div className="mt-2.5 flex items-center justify-between">
                                  <div className="flex items-center rounded-lg border border-slate-200 bg-white h-7">
                                    <button
                                      type="button"
                                      disabled={isBusy || it.quantity <= 1}
                                      onClick={() => handleSetQty(group.shop.id, it.productId, it.quantity - 1)}
                                      className="w-6 h-full text-slate-600 hover:text-navy-950 disabled:opacity-30 font-bold"
                                    >
                                      −
                                    </button>
                                    <span className="w-7 text-center font-bold text-xs tabular">
                                      {it.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isBusy || it.quantity >= (it.availableStock || 99)}
                                      onClick={() => handleSetQty(group.shop.id, it.productId, it.quantity + 1)}
                                      className="w-6 h-full text-slate-600 hover:text-navy-950 disabled:opacity-30 font-bold"
                                    >
                                      +
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-2 text-[11px]">
                                    <button
                                      type="button"
                                      onClick={() => handleSaveForLater(group.shop.id, it, group.shop)}
                                      className="text-slate-500 hover:text-brand-700 font-medium"
                                      title="Save for later"
                                    >
                                      Save for later
                                    </button>
                                    <span className="text-slate-300">·</span>
                                    <button
                                      type="button"
                                      onClick={() => handleSetQty(group.shop.id, it.productId, 0)}
                                      className="text-slate-400 hover:text-rose-600 font-medium"
                                      title="Remove from cart"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Saved for Later Section (Feature 60) */}
            {savedForLater.length > 0 && (
              <div className="pt-2 border-t border-slate-200/80">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <span>🔖</span> Saved for Later ({savedForLater.length})
                  </h3>
                </div>

                <div className="space-y-2.5">
                  {savedForLater.map((s) => (
                    <div
                      key={`${s.shop.id}-${s.productId}`}
                      className="p-3 rounded-xl border border-slate-200/70 bg-slate-50/50 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-800 truncate">{s.name}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {rupees(s.unitPrice)} · Sold by {s.shop.name}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveToCart(s)}
                          className="px-2.5 py-1 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-lg border border-brand-200/80 transition-colors"
                        >
                          Move to Cart
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedItem(s.shop.id, s.productId)}
                          className="text-slate-400 hover:text-rose-600 p-1"
                          title="Delete from saved"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Coupon Suggestions (Feature 61 & 241) */}
            <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/70 space-y-2">
              <span className="text-[11.5px] font-bold text-amber-900 uppercase tracking-wide flex items-center gap-1">
                <span>🎟️</span> Available Coupon Codes
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { code: "WELCOME10", desc: "10% OFF up to ₹150" },
                  { code: "FLAT50", desc: "Flat ₹50 OFF" },
                  { code: "FESTIVAL100", desc: "Flat ₹100 OFF" },
                ].map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => copyCoupon(c.code)}
                    className="px-2 py-1 bg-white hover:bg-amber-100 rounded-md border border-amber-300/80 text-[11px] font-mono font-bold text-amber-900 transition-colors flex items-center gap-1 shadow-2xs"
                    title={`Click to copy: ${c.desc}`}
                  >
                    <span>{c.code}</span>
                    <span className="text-[10px] font-sans text-amber-700">
                      {copiedCoupon === c.code ? "✓ Copied" : "📋"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Drawer Footer */}
          {groups.length > 0 && (
            <div className="p-4 sm:p-5 border-t border-slate-100 bg-white space-y-3 shadow-lg">
              <div className="flex justify-between items-baseline text-sm">
                <span className="font-semibold text-slate-600">Subtotal</span>
                <span className="text-xl font-extrabold text-navy-950 tabular">{rupees(totalPrice)}</span>
              </div>
              <p className="text-[11px] text-slate-400">Taxes & shipping charges calculated at checkout.</p>

              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  to="/market/cart"
                  onClick={closeDrawer}
                  className="btn-secondary h-11 text-xs font-bold text-center flex items-center justify-center rounded-xl"
                >
                  View Full Cart
                </Link>
                <button
                  type="button"
                  onClick={handleCheckout}
                  className="btn-primary h-11 text-xs font-bold rounded-xl shadow-brand"
                >
                  Checkout →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
