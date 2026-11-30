import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getCustomerWalletApi,
  applyReferralCodeApi,
  getCustomerMembershipApi,
  type CustomerWalletData,
  type CustomerMembershipData,
} from "../../api/portal";
import {
  listCustomerGiftCardsApi,
  validateGiftCardApi,
  type GiftCardItem,
} from "../../api/giftCards";
import { apiErrorMessage } from "../../api/client";
import { rupees } from "../../components/MarketCard";

export default function PortalWallet() {
  const [wallet, setWallet] = useState<CustomerWalletData | null>(null);
  const [membership, setMembership] = useState<CustomerMembershipData | null>(null);
  const [giftCards, setGiftCards] = useState<GiftCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [referralInput, setReferralInput] = useState("");
  const [referralBusy, setReferralBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Gift Card Checker States
  const [checkCode, setCheckCode] = useState("");
  const [checkingCard, setCheckingCard] = useState(false);
  const [cardCheckResult, setCardCheckResult] = useState<{ ok: boolean; text: string } | null>(null);

  const fetchWallet = async () => {
    setLoading(true);
    try {
      const [walletData, cardsData, memberData] = await Promise.all([
        getCustomerWalletApi(),
        listCustomerGiftCardsApi().catch(() => []),
        getCustomerMembershipApi().catch(() => null),
      ]);
      setWallet(walletData);
      setGiftCards(cardsData);
      setMembership(memberData);
    } catch (err: any) {
      console.error("Failed to load wallet:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWallet();
  }, []);

  const handleCheckCardBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkCode.trim()) return;
    setCheckingCard(true);
    setCardCheckResult(null);
    try {
      const res = await validateGiftCardApi({ code: checkCode.trim() });
      if (res.success && res.data) {
        setCardCheckResult({
          ok: true,
          text: `Valid ${res.data.cardType === "store_credit" ? "Store Credit" : "Gift Card"}! Available Balance: ₹${res.data.currentBalance} (Initial: ₹${res.data.initialBalance})`,
        });
      } else {
        setCardCheckResult({ ok: false, text: res.message || "Invalid card code" });
      }
    } catch (err: any) {
      setCardCheckResult({ ok: false, text: apiErrorMessage(err, "Could not check card balance") });
    } finally {
      setCheckingCard(false);
    }
  };

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!referralInput.trim()) return;
    setReferralBusy(true);
    setMsg(null);
    try {
      const res = await applyReferralCodeApi(referralInput.trim());
      setMsg({ ok: true, text: res.message || "Referral code applied successfully!" });
      setReferralInput("");
      await fetchWallet();
    } catch (err: any) {
      setMsg({ ok: false, text: apiErrorMessage(err, "Failed to apply referral code") });
    } finally {
      setReferralBusy(false);
    }
  };

  const handleCopy = () => {
    if (!wallet?.referralCode) return;
    navigator.clipboard.writeText(wallet.referralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleShareWhatsApp = () => {
    if (!wallet?.referralCode) return;
    const shareText = encodeURIComponent(
      `Hey! Shop on NSYU Marketplace using my referral code ${wallet.referralCode} to get ₹50 welcome cashback on your first purchase! 🛍️✨`
    );
    window.open(`https://api.whatsapp.com/send?text=${shareText}`, "_blank");
  };

  if (loading) {
    return (
      <div className="py-20 text-center">
        <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-500 mt-2 font-medium">Loading wallet & rewards...</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Breadcrumb */}
      <nav className="text-xs text-slate-500 flex items-center gap-1.5">
        <Link to="/portal/home" className="hover:text-emerald-700">Home</Link>
        <span>/</span>
        <span className="text-slate-900 font-bold">Cashback Wallet & Rewards</span>
      </nav>

      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-navy-950">Cashback Wallet & Rewards</h1>
          <p className="text-xs text-slate-500 mt-1">
            Redeem points, track cashback savings, and earn referral bonuses.
          </p>
        </div>
        <Link to="/portal/catalog" className="btn-primary text-xs px-4 py-2">
          Shop & Earn Points &rarr;
        </Link>
      </div>

      {msg && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold border flex items-center justify-between ${
            msg.ok
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="font-bold ml-2">✕</button>
        </div>
      )}

      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Cashback Wallet */}
        <div className="card p-5 bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-brand">
          <div className="flex items-center justify-between text-emerald-100 text-xs font-bold uppercase tracking-wider">
            <span>Cashback Wallet</span>
            <span>💰</span>
          </div>
          <div className="mt-3 text-3xl font-black tabular">
            {rupees(wallet?.cashbackBalance || 0)}
          </div>
          <p className="text-[11.5px] text-emerald-100 mt-1">
            Can be applied directly as credit at checkout.
          </p>
        </div>

        {/* Card 2: Loyalty Points */}
        <div className="card p-5 bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-soft">
          <div className="flex items-center justify-between text-amber-100 text-xs font-bold uppercase tracking-wider">
            <span>Loyalty Points</span>
            <span>⭐</span>
          </div>
          <div className="mt-3 text-3xl font-black tabular">
            {wallet?.loyaltyPoints || 0} <span className="text-sm font-semibold text-amber-100">pts</span>
          </div>
          <p className="text-[11.5px] text-amber-100 mt-1">
            Worth ₹{wallet?.loyaltyPoints || 0} in discounts (1 pt = ₹1).
          </p>
        </div>

        {/* Card 3: Referral Rewards */}
        <div className="card p-5 border border-slate-200/80 bg-white">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold uppercase tracking-wider">
            <span>Your Referral Code</span>
            <span>🎁</span>
          </div>
          <div className="mt-2 text-xl font-mono font-black text-navy-950 tracking-wider">
            {wallet?.referralCode}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition"
            >
              {copiedCode ? "✓ Copied" : "Copy Code"}
            </button>
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition"
            >
              WhatsApp
            </button>
          </div>
        </div>
      </div>

      {/* Tiered VIP Customer Club & Membership (Feature 106) */}
      {membership && (
        <div className="card overflow-hidden border border-slate-200/90 shadow-sm">
          <div
            className={`p-6 text-white ${
              membership.tier === "platinum"
                ? "bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900"
                : membership.tier === "gold"
                ? "bg-gradient-to-r from-amber-700 via-amber-600 to-yellow-600"
                : membership.tier === "silver"
                ? "bg-gradient-to-r from-slate-700 via-slate-800 to-zinc-900"
                : "bg-gradient-to-r from-amber-900 via-orange-950 to-stone-900"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xl">
                    {membership.tier === "platinum"
                      ? "👑"
                      : membership.tier === "gold"
                      ? "🏆"
                      : membership.tier === "silver"
                      ? "🥈"
                      : "🥉"}
                  </span>
                  <span className="text-xs font-black uppercase tracking-widest text-white/80">
                    VIP Customer Club
                  </span>
                </div>
                <h2 className="text-2xl font-black mt-1 text-white flex items-center gap-2.5">
                  {membership.tierTitle}
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-xs text-white">
                    {membership.tierMultiplier}x Points
                  </span>
                </h2>
                <p className="text-xs text-white/80 mt-1">
                  Lifetime Spend: <span className="font-bold text-white">{rupees(membership.lifetimeSpend)}</span> &bull; Current Points:{" "}
                  <span className="font-bold text-white">{membership.currentPoints} pts</span>
                </p>
              </div>

              {membership.nextTier && (
                <div className="text-right bg-black/20 backdrop-blur-xs px-4 py-3 rounded-2xl border border-white/10">
                  <div className="text-[11px] text-white/70 uppercase font-semibold">Next Milestone</div>
                  <div className="text-sm font-bold text-white capitalize">
                    {membership.nextTier} Tier
                  </div>
                  <div className="text-[11px] text-white/90 mt-0.5">
                    Spend {rupees(membership.spendNeeded)} more
                  </div>
                </div>
              )}
            </div>

            {/* Progress to next tier */}
            {membership.nextTier && (
              <div className="mt-5 space-y-1.5">
                <div className="flex justify-between text-[11px] text-white/80 font-medium">
                  <span>Progress to {membership.nextTier.toUpperCase()}</span>
                  <span>{membership.progressPercent}%</span>
                </div>
                <div className="w-full h-2.5 bg-black/30 rounded-full overflow-hidden p-0.5">
                  <div
                    className="h-full bg-gradient-to-r from-white/80 to-white rounded-full transition-all duration-500"
                    style={{ width: `${membership.progressPercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Unlocked Tier Perks */}
          <div className="p-5 bg-white space-y-2">
            <h4 className="text-xs font-bold text-navy-950 uppercase tracking-wider">
              Your Active Tier Privileges & Perks
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {membership.perks.map((perk, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>{perk}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Referral Invite Program Card */}
      <div className="card p-6 bg-slate-50/70 border border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="space-y-1.5 max-w-md">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100/70 px-2.5 py-0.5 rounded-full">
            Referral Program
          </span>
          <h3 className="text-base font-bold text-navy-950">Invite Friends, Earn ₹100 Cashback</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Share your unique referral code with friends and family. They get ₹50 instant welcome cashback, and you get ₹100 added to your wallet when they make their first purchase!
          </p>
        </div>

        {/* Apply Friend's Code Form */}
        <form onSubmit={handleApplyReferral} className="w-full sm:w-auto shrink-0 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2">
          <label className="block text-xs font-bold text-slate-700">Have a friend's referral code?</label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="e.g. NSYU..."
              value={referralInput}
              onChange={(e) => setReferralInput(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono font-bold uppercase border border-slate-300 rounded-lg w-36 outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              disabled={referralBusy || !referralInput.trim()}
              className="btn-primary text-xs px-3 py-1.5 rounded-lg disabled:opacity-50"
            >
              {referralBusy ? "Applying…" : "Claim ₹50"}
            </button>
          </div>
        </form>
      </div>

      {/* Digital Gift Cards & Store Credit Section (Feature 62, 103, 242) */}
      <div className="card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold text-lg">
              🎁
            </div>
            <div>
              <h3 className="font-bold text-sm text-navy-950">Digital Gift Cards & Store Credit</h3>
              <p className="text-[11.5px] text-slate-500">
                Redeem your gift card codes at checkout or check your card balances below.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-purple-50 text-purple-700 rounded-lg">
            {giftCards.length} {giftCards.length === 1 ? "voucher" : "vouchers"} linked
          </span>
        </div>

        {/* Gift Card Balance Quick Checker */}
        <form onSubmit={handleCheckCardBalance} className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-slate-700">Check Voucher Balance:</span>
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <input
              type="text"
              placeholder="e.g. GIFT-FESTIVE-500"
              value={checkCode}
              onChange={(e) => setCheckCode(e.target.value.toUpperCase())}
              className="px-3 py-1.5 text-xs font-mono font-bold uppercase border border-slate-300 rounded-lg flex-1 outline-none focus:border-purple-600 bg-white"
            />
            <button
              type="submit"
              disabled={checkingCard || !checkCode.trim()}
              className="px-3.5 py-1.5 bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs rounded-lg transition disabled:opacity-50"
            >
              {checkingCard ? "Checking…" : "Check"}
            </button>
          </div>
        </form>

        {cardCheckResult && (
          <div className={`p-3 rounded-xl text-xs font-semibold border ${cardCheckResult.ok ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-rose-50 text-rose-800 border-rose-200"}`}>
            {cardCheckResult.text}
          </div>
        )}

        {/* Linked Gift Cards List */}
        {giftCards.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {giftCards.map((card) => (
              <div
                key={card.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-gradient-to-br from-white to-purple-50/30 shadow-2xs space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 bg-purple-100/70 px-2 py-0.5 rounded-md">
                    {card.cardType === "store_credit" ? "Store Credit" : "Gift Card"}
                  </span>
                  <span
                    className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md uppercase ${
                      card.status === "active"
                        ? "bg-emerald-100 text-emerald-800"
                        : card.status === "redeemed"
                        ? "bg-slate-100 text-slate-600"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {card.status}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div>
                    <span className="text-xs font-mono font-black text-slate-800 tracking-wider">
                      {card.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(card.code)}
                      className="ml-2 text-[10.5px] text-purple-700 hover:underline"
                    >
                      Copy
                    </button>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-black text-navy-950">
                      ₹{card.currentBalance}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      Initial: ₹{card.initialBalance}
                    </span>
                  </div>
                </div>

                {card.expiryDate && (
                  <p className="text-[10.5px] text-slate-400 pt-1 border-t border-slate-100">
                    Expires: {new Date(card.expiryDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 bg-slate-50/70 rounded-xl text-center text-xs text-slate-500">
            No gift cards linked yet. If you received a voucher code, test it above or paste it at checkout!
          </div>
        )}
      </div>

      {/* Rewards Ledger / Transaction History */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Wallet & Rewards Activity Log
          </h3>
          <span className="text-xs text-slate-500 font-medium">Recent transactions</span>
        </div>

        {wallet?.transactions && wallet.transactions.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {wallet.transactions.map((tx) => {
              const isPoints = tx.points !== 0;
              const isPlus = tx.amount > 0 || tx.points > 0;

              return (
                <li key={tx.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-lg shrink-0">
                      {tx.type === "welcome_bonus"
                        ? "🎁"
                        : tx.type === "referral_bonus"
                        ? "🤝"
                        : tx.type === "points_earned"
                        ? "⭐"
                        : "💸"}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-navy-950 truncate">{tx.description}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(tx.createdAt).toLocaleDateString("en-IN", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-black tabular ${
                        isPlus ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {isPlus ? "+" : ""}
                      {isPoints ? `${tx.points} pts` : rupees(tx.amount)}
                    </span>
                    <p className="text-[10.5px] text-slate-400">
                      Bal: ₹{tx.balanceAfter} · {tx.pointsAfter} pts
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="p-8 text-center text-slate-400 text-xs italic">
            No wallet transactions yet. Place an order to earn your first loyalty points!
          </div>
        )}
      </div>
    </div>
  );
}
