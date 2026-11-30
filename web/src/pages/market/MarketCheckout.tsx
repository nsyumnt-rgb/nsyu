import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  getCheckoutOptions,
  getMarketCart,
  placeMarketCheckout,
  getAvailableCoupons,
  applyCouponApi,
  type CheckoutResult,
  type CheckoutShopChoice,
  type MarketCart,
  type PayMethod,
  type AvailableCoupon,
  type AppliedCouponResult,
} from "../../api/marketplace";
import { apiErrorMessage } from "../../api/client";
import { usePortalStore } from "../../store/portalStore";
import { rupees } from "../../components/MarketCard";
import { getCustomerWalletApi, redeemLoyaltyPointsApi, type CustomerWalletData } from "../../api/portal";
import { validateGiftCardApi, type ValidatedGiftCard } from "../../api/giftCards";

const PAY_LABEL: Record<PayMethod, { title: string; hint: string }> = {
  cod: { title: "Cash on delivery / at pickup", hint: "Pay the shop when you receive the order" },
  upi: { title: "UPI", hint: "Pay the shop by UPI on delivery or pickup" },
  khata: { title: "Pay later on shop khata", hint: "Added to your account with this shop" },
};

const newId = () => (crypto?.randomUUID ? crypto.randomUUID() : `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

export default function MarketCheckout() {
  const customer = usePortalStore((s) => s.customer);
  const [cart, setCart] = useState<MarketCart | null>(null);
  const [payOptions, setPayOptions] = useState<Record<number, PayMethod[]>>({});
  const [choices, setChoices] = useState<Record<number, CheckoutShopChoice>>({});
  const [address, setAddress] = useState({ name: "", phone: "", line: "", landmark: "", city: "", pincode: "" });
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<CheckoutResult[] | null>(null);
  const [checkoutId, setCheckoutId] = useState(newId);

  // Coupon Engine States
  const [availableCoupons, setAvailableCoupons] = useState<AvailableCoupon[]>([]);
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCouponResult | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Loyalty & Wallet States (Feature 104, 105)
  const [wallet, setWallet] = useState<CustomerWalletData | null>(null);
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false);

  // Digital Gift Card & Store Credit States (Feature 62, 103, 242)
  const [giftCardCode, setGiftCardCode] = useState("");
  const [appliedGiftCard, setAppliedGiftCard] = useState<ValidatedGiftCard | null>(null);
  const [giftCardLoading, setGiftCardLoading] = useState(false);
  const [giftCardMsg, setGiftCardMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!customer) return setLoading(false);
    Promise.all([getMarketCart(), getCheckoutOptions(), getAvailableCoupons(), getCustomerWalletApi().catch(() => null)])
      .then(([c, o, coupons, w]) => {
        setCart(c);
        setAvailableCoupons(coupons);
        setWallet(w);
        const map: Record<number, PayMethod[]> = {};
        for (const s of o.shops) map[s.shopId] = s.paymentMethods;
        setPayOptions(map);
        setAddress((a) => ({ ...a, name: o.address.name, phone: o.address.phone, line: o.address.line }));
        const init: Record<number, CheckoutShopChoice> = {};
        for (const g of c.groups) {
          if (g.status === "active" && g.cart) {
            init[g.shop.id] = {
              shopId: g.shop.id,
              deliveryType: "delivery",
              paymentMethod: "cod",
              deliverySlot: "morning_09_13",
              preferredDeliveryDate: "today",
              note: "",
            };
          }
        }
        setChoices(init);
      })
      .catch((e) => setError(apiErrorMessage(e, "Could not load checkout")))
      .finally(() => setLoading(false));
  }, [customer]);

  const groups = useMemo(() => (cart?.groups || []).filter((g) => g.status === "active" && g.cart && g.cart.items.length), [cart]);
  const needsAddress = groups.some((g) => choices[g.shop.id]?.deliveryType !== "pickup");
  const subtotal = groups.reduce((a, g) => a + Number(g.cart!.estimatedTotal), 0);
  const discountAmount = appliedCoupon?.discountAmount || 0;

  const availablePoints = wallet?.loyaltyPoints || 0;
  const maxRedeemablePoints = Math.min(availablePoints, Math.floor(subtotal * 0.25));
  const loyaltyDiscount = useLoyaltyPoints && maxRedeemablePoints >= 10 ? maxRedeemablePoints : 0;
  const afterCouponAndLoyalty = Math.max(0, subtotal - discountAmount - loyaltyDiscount);
  const giftCardDeduction = appliedGiftCard
    ? Math.min(appliedGiftCard.currentBalance, afterCouponAndLoyalty)
    : 0;
  const finalTotal = Math.max(0, afterCouponAndLoyalty - giftCardDeduction);
  const hasStockIssue = groups.some((g) => g.cart!.items.some((i) => Boolean(i.warning)));

  async function handleApplyCoupon(codeToTry?: string) {
    const code = (codeToTry || couponCode).trim().toUpperCase();
    if (!code) return;
    setCouponLoading(true);
    setCouponMsg(null);
    try {
      const res = await applyCouponApi(code, subtotal);
      setAppliedCoupon(res.data);
      setCouponCode(code);
      setCouponMsg({ ok: true, text: res.message });
    } catch (err: any) {
      setCouponMsg({ ok: false, text: apiErrorMessage(err, "Failed to apply coupon") });
    } finally {
      setCouponLoading(false);
    }
  }

  function handleRemoveCoupon() {
    setAppliedCoupon(null);
    setCouponCode("");
    setCouponMsg(null);
  }

  async function handleApplyGiftCard() {
    const code = giftCardCode.trim().toUpperCase();
    if (!code) return;
    setGiftCardLoading(true);
    setGiftCardMsg(null);
    try {
      const res = await validateGiftCardApi({ code });
      if (res.success && res.data) {
        setAppliedGiftCard(res.data);
        setGiftCardMsg({ ok: true, text: res.message || "Gift card applied!" });
      } else {
        setGiftCardMsg({ ok: false, text: res.message || "Invalid card" });
      }
    } catch (err: any) {
      setGiftCardMsg({ ok: false, text: apiErrorMessage(err, "Failed to apply gift card") });
    } finally {
      setGiftCardLoading(false);
    }
  }

  function handleRemoveGiftCard() {
    setAppliedGiftCard(null);
    setGiftCardCode("");
    setGiftCardMsg(null);
  }

  function setChoice(shopId: number, patch: Partial<CheckoutShopChoice>) {
    setChoices((c) => ({ ...c, [shopId]: { ...(c[shopId] || { shopId, deliveryType: "delivery", paymentMethod: "cod" }), ...patch } }));
  }

  async function place(e: React.FormEvent) {
    e.preventDefault();
    if (!groups.length) return;
    setPlacing(true);
    setError(null);
    try {
      const shopsPayload = groups.map((g) => {
        const choice = choices[g.shop.id] || { shopId: g.shop.id, deliveryType: "delivery", paymentMethod: "cod" };
        const promoNote = appliedCoupon ? `[Promo: ${appliedCoupon.code} -₹${appliedCoupon.discountAmount}]` : "";
        const loyaltyNote = loyaltyDiscount > 0 ? `[Loyalty Points: -₹${loyaltyDiscount}]` : "";
        const giftCardNote = appliedGiftCard ? `[Gift Card: ${appliedGiftCard.code} -₹${giftCardDeduction}]` : "";
        const slotNote = choice.deliverySlot ? `[Slot: ${choice.deliverySlot}]` : "";
        const combinedNote = [choice.note, promoNote, loyaltyNote, giftCardNote, slotNote].filter(Boolean).join(" ");
        return {
          ...choice,
          note: combinedNote || undefined,
          deliverySlot: choice.deliverySlot,
          preferredDeliveryDate: choice.preferredDeliveryDate,
        };
      });

      if (loyaltyDiscount > 0) {
        await redeemLoyaltyPointsApi(loyaltyDiscount, subtotal).catch(() => {});
      }

      const res = await placeMarketCheckout({
        checkoutId,
        address: { ...address, landmark: address.landmark || undefined, city: address.city || undefined },
        shops: shopsPayload,
      });

      setResults(res.data.results);
      setCart(res.data.cart);
      window.dispatchEvent(new Event("market-cart-changed"));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not place order"));
      setCheckoutId(newId());
    } finally {
      setPlacing(false);
    }
  }

  if (!customer) {
    return (
      <div className="card p-12 text-center max-w-lg mx-auto">
        <h1 className="text-[20px] font-bold">Log in to check out</h1>
        <p className="text-[13px] text-slate-500 mt-1">Review your address, delivery options and place your orders.</p>
        <button
          type="button"
          onClick={() => {
            sessionStorage.setItem("post_login_redirect", "/market/checkout");
            window.dispatchEvent(new CustomEvent("open-login-modal", { detail: { tab: "customer" } }));
          }}
          className="btn-primary mt-5"
        >
          Sign in or register
        </button>
      </div>
    );
  }

  if (loading) return <div className="card p-12 text-center text-slate-500 text-[13px]">Loading checkout…</div>;

  if (results) {
    const okList = results.filter((r) => r.ok);
    const failList = results.filter((r) => !r.ok);
    return (
      <div className="card p-6 sm:p-10 max-w-2xl mx-auto space-y-6">
        <div className="text-center">
          <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-700 mx-auto flex items-center justify-center text-[28px]">✓</div>
          <h1 className="text-[22px] font-bold mt-3">Orders placed</h1>
          <p className="text-[13px] text-slate-500 mt-1">Each shop was notified and is preparing your order.</p>
        </div>
        <div className="space-y-3">
          {okList.map((r) => (
            <div key={r.shopId} className="flex items-center justify-between p-4 rounded-xl border border-emerald-200 bg-emerald-50/50">
              <div>
                <div className="font-semibold text-navy-900">{r.shopName}</div>
                <div className="text-[12px] text-slate-500">Order {r.orderNumber} · {r.paymentMethod}</div>
              </div>
              <div className="text-right">
                <div className="font-bold tabular">{rupees(r.total || 0)}</div>
                <Link to={`/market/orders/${r.orderId}`} className="text-[12px] font-semibold text-brand-700 hover:underline">Track order →</Link>
              </div>
            </div>
          ))}
          {failList.map((r) => (
            <div key={r.shopId} className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-[13px] text-rose-800">
              <b>{r.shopName}:</b> {r.message || "Failed to place order. The items are still in your cart."}
            </div>
          ))}
        </div>
        <div className="flex gap-3 justify-center pt-2">
          <Link to="/portal/orders" className="btn-secondary">View all orders</Link>
          <Link to="/" className="btn-primary">Continue shopping</Link>
        </div>
      </div>
    );
  }

  if (!groups.length) {
    return (
      <div className="card p-12 text-center max-w-lg mx-auto">
        <h1 className="text-[18px] font-bold">Your cart is empty</h1>
        <p className="text-[13px] text-slate-500 mt-1">Add items from the marketplace to check out.</p>
        <Link to="/" className="btn-primary mt-5">Explore products</Link>
      </div>
    );
  }

  return (
    <form onSubmit={place} className="space-y-6">
      <nav className="text-[13px] text-slate-500">
        <Link to="/" className="hover:text-brand-700">Home</Link> / <Link to="/market/cart" className="hover:text-brand-700">Cart</Link> / <span className="text-navy-900 font-medium">Checkout</span>
      </nav>
      <h1 className="page-title">Checkout</h1>
      {error && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[13px] text-rose-700" role="alert">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* 1 Address */}
          <section className="card p-5">
            <h2 className="card-title mb-4"><span className="text-brand-700">1</span> · Delivery address</h2>
            {!needsAddress && <p className="text-[12.5px] text-slate-500 mb-3">All orders are pickups — the shop only needs your name and phone.</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Full name" value={address.name} onChange={(v) => setAddress({ ...address, name: v })} autoComplete="name" />
              <Field label="Phone" value={address.phone} onChange={(v) => setAddress({ ...address, phone: v })} autoComplete="tel" inputMode="tel" />
              {needsAddress && (
                <>
                  <div className="sm:col-span-2"><Field label="Address line" value={address.line} onChange={(v) => setAddress({ ...address, line: v })} autoComplete="street-address" /></div>
                  <Field label="Landmark (optional)" value={address.landmark} onChange={(v) => setAddress({ ...address, landmark: v })} />
                  <Field label="City" value={address.city} onChange={(v) => setAddress({ ...address, city: v })} autoComplete="address-level2" />
                  <Field label="Pincode" value={address.pincode} onChange={(v) => setAddress({ ...address, pincode: v.replace(/\D/g, "").slice(0, 6) })} autoComplete="postal-code" inputMode="numeric" />
                </>
              )}
            </div>
          </section>

          {/* 2 + 3 per shop */}
          {groups.map((g) => {
            const ch = choices[g.shop.id];
            const opts = payOptions[g.shop.id] || ["cod", "upi"];
            return (
              <section key={g.shop.id} className="card overflow-hidden">
                <header className="card-header">
                  <div>
                    <div className="section-label">Order from</div>
                    <div className="text-[15px] font-semibold text-navy-900">{g.shop.name}</div>
                  </div>
                  <span className="text-[14px] font-bold tabular">{rupees(g.cart!.estimatedTotal)}</span>
                </header>
                <div className="p-5 space-y-5">
                  <ul className="text-[13px] text-slate-600 space-y-1">
                    {g.cart!.items.map((i) => (
                      <li key={i.productId} className="flex justify-between gap-3">
                        <span className="truncate">
                          {i.name} × {i.quantity}
                          {i.warning && <span className="text-amber-700 text-[11px] block sm:inline sm:ml-2 font-medium">⚠️ {i.warning}</span>}
                        </span>
                        <span className="tabular">{rupees(i.lineTotal)}</span>
                      </li>
                    ))}
                  </ul>
                  <fieldset>
                    <legend className="label"><span className="text-brand-700">2</span> · Delivery method</legend>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(["delivery", "pickup"] as const).map((d) => (
                        <Option
                          key={d}
                          name={`d-${g.shop.id}`}
                          checked={ch?.deliveryType === d}
                          onChange={() => setChoice(g.shop.id, { deliveryType: d })}
                          title={d === "delivery" ? "Home delivery" : "Pickup from shop"}
                          hint={d === "delivery" ? "To the address above" : "Collect when it's ready"}
                        />
                      ))}
                    </div>

                    {ch?.deliveryType === "delivery" && (
                      <div className="mt-3 p-3 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <span>⏱️</span>
                            <span>Preferred Delivery Slot</span>
                          </span>
                          <div className="flex bg-slate-200/80 p-0.5 rounded-lg text-[11px] font-bold text-slate-600">
                            <button
                              type="button"
                              onClick={() => setChoice(g.shop.id, { preferredDeliveryDate: "today" })}
                              className={`px-2.5 py-0.5 rounded-md transition ${
                                ch?.preferredDeliveryDate !== "tomorrow"
                                  ? "bg-white text-navy-950 shadow-2xs font-black"
                                  : "hover:text-slate-900"
                              }`}
                            >
                              Today
                            </button>
                            <button
                              type="button"
                              onClick={() => setChoice(g.shop.id, { preferredDeliveryDate: "tomorrow" })}
                              className={`px-2.5 py-0.5 rounded-md transition ${
                                ch?.preferredDeliveryDate === "tomorrow"
                                  ? "bg-white text-navy-950 shadow-2xs font-black"
                                  : "hover:text-slate-900"
                              }`}
                            >
                              Tomorrow
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {[
                            { id: "morning_09_13", label: "🌅 Morning", time: "9 AM - 1 PM" },
                            { id: "afternoon_13_17", label: "☀️ Afternoon", time: "1 PM - 5 PM" },
                            { id: "evening_17_21", label: "🌆 Evening", time: "5 PM - 9 PM" },
                            { id: "express_2hr", label: "⚡ Express", time: "Within 2 Hours" },
                          ].map((slot) => {
                            const isSelected = (ch?.deliverySlot || "morning_09_13") === slot.id;
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                onClick={() => setChoice(g.shop.id, { deliverySlot: slot.id })}
                                className={`p-2 rounded-xl border text-left transition ${
                                  isSelected
                                    ? "bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500/50"
                                    : "bg-white border-slate-200 hover:border-slate-300"
                                }`}
                              >
                                <span className="block text-xs font-bold text-slate-900">
                                  {slot.label}
                                </span>
                                <span className="block text-[10.5px] text-slate-500 font-medium">
                                  {slot.time}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </fieldset>
                  <fieldset>
                    <legend className="label"><span className="text-brand-700">3</span> · Payment</legend>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {opts.map((m) => (
                        <Option
                          key={m}
                          name={`p-${g.shop.id}`}
                          checked={ch?.paymentMethod === m}
                          onChange={() => setChoice(g.shop.id, { paymentMethod: m })}
                          title={PAY_LABEL[m].title}
                          hint={PAY_LABEL[m].hint}
                        />
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label className="label" htmlFor={`note-${g.shop.id}`}>Note for the shop (optional)</label>
                    <input
                      id={`note-${g.shop.id}`}
                      className="input"
                      maxLength={300}
                      value={ch?.note || ""}
                      onChange={(e) => setChoice(g.shop.id, { note: e.target.value })}
                      placeholder="Special instructions for delivery or packaging"
                    />
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        <aside className="lg:col-span-4 card p-5 space-y-4 lg:sticky lg:top-24">
          <h2 className="card-title">Order summary</h2>

          {/* Shop line totals */}
          {groups.map((g) => (
            <div key={g.shop.id} className="flex justify-between text-[13px] text-slate-600">
              <span className="truncate pr-2">{g.cart!.itemCount} item{g.cart!.itemCount === 1 ? "" : "s"} · {g.shop.name}</span>
              <span className="tabular">{rupees(g.cart!.estimatedTotal)}</span>
            </div>
          ))}

          {/* Promotional Coupon Box */}
          <div className="pt-2 border-t border-slate-100">
            <label className="text-xs font-bold text-navy-900 block mb-1.5 flex items-center gap-1.5">
              <span>🏷️</span> Have a Coupon Code?
            </label>

            {!appliedCoupon ? (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="Enter promo code"
                    className="input uppercase text-xs font-mono tracking-wider flex-1 py-1.5 h-9"
                  />
                  <button
                    type="button"
                    disabled={couponLoading || !couponCode.trim()}
                    onClick={() => handleApplyCoupon()}
                    className="btn-primary text-xs px-3 py-1.5 h-9 disabled:opacity-50"
                  >
                    {couponLoading ? "…" : "Apply"}
                  </button>
                </div>

                {/* Available Coupons Suggestions */}
                {availableCoupons.length > 0 && (
                  <div className="pt-1">
                    <span className="text-[11px] text-slate-400 block mb-1">Available Offers:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {availableCoupons.slice(0, 3).map((ac) => (
                        <button
                          key={ac.code}
                          type="button"
                          onClick={() => handleApplyCoupon(ac.code)}
                          className="text-[11px] font-mono font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md transition-colors"
                          title={ac.description || ""}
                        >
                          {ac.code}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-emerald-800 block font-mono">{appliedCoupon.code}</span>
                  <span className="text-[11px] text-emerald-600">Saved {rupees(appliedCoupon.discountAmount)}</span>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveCoupon}
                  className="text-xs text-rose-600 hover:text-rose-800 font-semibold underline"
                >
                  Remove
                </button>
              </div>
            )}

            {couponMsg && !appliedCoupon && (
              <div className={`mt-2 text-[11.5px] p-2 rounded-lg ${couponMsg.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                {couponMsg.text}
              </div>
            )}
          </div>

          {/* Loyalty Points Redemption (Feature 105) */}
          {availablePoints >= 10 && (
            <div className="bg-amber-50/70 border border-amber-200/90 rounded-2xl p-3 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useLoyaltyPoints}
                  onChange={(e) => setUseLoyaltyPoints(e.target.checked)}
                  className="mt-0.5 rounded text-amber-600 focus:ring-amber-500 border-slate-300 w-4 h-4"
                />
                <div className="text-xs">
                  <span className="font-bold text-amber-950 block">
                    ⭐ Redeem Loyalty Points ({availablePoints} pts available)
                  </span>
                  <span className="text-[11px] text-amber-800">
                    Save ₹{maxRedeemablePoints} instantly (1 pt = ₹1, up to 25% of order)
                  </span>
                </div>
              </label>
              {useLoyaltyPoints && (
                <div className="text-[11.5px] font-semibold text-emerald-800 bg-white/90 p-2 rounded-xl border border-amber-200">
                  ✓ ₹{loyaltyDiscount} deducted from your final payable amount!
                </div>
              )}
            </div>
          )}

          {/* Digital Gift Card & Store Credit Redemption (Feature 62, 103, 242) */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span>🎁</span>
              <span>Gift Card / Store Credit</span>
            </span>

            {!appliedGiftCard ? (
              <div className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={giftCardCode}
                    onChange={(e) => setGiftCardCode(e.target.value.toUpperCase())}
                    placeholder="Enter Card Code (e.g. GIFT-FESTIVE-500)"
                    className="input uppercase text-xs font-mono tracking-wider flex-1 py-1.5 h-9"
                  />
                  <button
                    type="button"
                    disabled={giftCardLoading || !giftCardCode.trim()}
                    onClick={handleApplyGiftCard}
                    className="btn-primary text-xs px-3 py-1.5 h-9 disabled:opacity-50"
                  >
                    {giftCardLoading ? "…" : "Apply"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-emerald-800 block font-mono">
                    {appliedGiftCard.code} ({appliedGiftCard.cardType === "store_credit" ? "Store Credit" : "Gift Card"})
                  </span>
                  <span className="text-[11px] text-emerald-600">
                    Applied {rupees(giftCardDeduction)} (Remaining: {rupees(Math.max(0, appliedGiftCard.currentBalance - giftCardDeduction))})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveGiftCard}
                  className="text-xs text-rose-600 hover:text-rose-800 font-semibold underline"
                >
                  Remove
                </button>
              </div>
            )}

            {giftCardMsg && !appliedGiftCard && (
              <div className={`mt-2 text-[11.5px] p-2 rounded-lg ${giftCardMsg.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                {giftCardMsg.text}
              </div>
            )}
          </div>

          <div className="flex justify-between text-[13px] text-slate-500 pt-1">
            <span>Subtotal</span>
            <span className="tabular">{rupees(subtotal)}</span>
          </div>

          {appliedCoupon && (
            <div className="flex justify-between text-[13px] text-emerald-700 font-medium">
              <span>Coupon Discount ({appliedCoupon.code})</span>
              <span className="tabular">- {rupees(discountAmount)}</span>
            </div>
          )}

          {loyaltyDiscount > 0 && (
            <div className="flex justify-between text-[13px] text-amber-700 font-medium">
              <span>Loyalty Points ({loyaltyDiscount} pts)</span>
              <span className="tabular">- {rupees(loyaltyDiscount)}</span>
            </div>
          )}

          {giftCardDeduction > 0 && appliedGiftCard && (
            <div className="flex justify-between text-[13px] text-indigo-700 font-medium">
              <span>Gift Card ({appliedGiftCard.code})</span>
              <span className="tabular">- {rupees(giftCardDeduction)}</span>
            </div>
          )}

          <div className="flex justify-between text-[13px] text-slate-500">
            <span>Delivery charges</span>
            <span className="text-slate-400">Calculated at pickup/dispatch</span>
          </div>

          <div className="pt-3 border-t border-dashed border-slate-200 flex justify-between items-baseline">
            <span className="font-semibold text-navy-900">Final Total</span>
            <span className="text-[22px] font-bold tabular text-navy-900">{rupees(finalTotal)}</span>
          </div>

          {hasStockIssue && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[12px] text-amber-800 flex items-start gap-2">
              <span className="text-sm shrink-0">ℹ️</span>
              <span>Some items exceed the shop's immediate counter stock; the shop will fulfill them on demand.</span>
            </div>
          )}

          <button type="submit" disabled={placing} className="btn-primary btn-lg w-full">
            {placing ? "Placing orders…" : `Place ${groups.length > 1 ? `${groups.length} orders` : "order"}`}
          </button>
          <p className="text-[11.5px] text-slate-400 text-center">No payment is taken online. Each shop confirms its order.</p>
        </aside>
      </div>
    </form>
  );
}

function Field({ label, value, onChange, ...rest }: { label: string; value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  const id = `f-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <input id={id} className="input min-h-[44px]" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </div>
  );
}

function Option({ name, checked, onChange, title, hint }: { name: string; checked: boolean; onChange: () => void; title: string; hint: string }) {
  return (
    <label className={`flex items-start gap-2.5 rounded-xl p-3 cursor-pointer ring-1 transition min-h-[44px] ${checked ? "ring-2 ring-brand-500 bg-brand-50/60" : "ring-border hover:ring-slate-300"}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 text-brand-600" />
      <span>
        <span className="block text-[13px] font-semibold text-navy-900">{title}</span>
        <span className="block text-[11.5px] text-slate-500">{hint}</span>
      </span>
    </label>
  );
}
