import { useEffect, useState } from "react";
import {
  messagingApi,
  type AbandonedCartItem,
} from "../../api/messaging";
import { apiErrorMessage } from "../../api/client";
import { rupees } from "../../components/MarketCard";
import type { MessagingCtx } from "./Messaging";

export default function AbandonedCartsTab({ ctx }: { ctx: MessagingCtx }) {
  const [carts, setCarts] = useState<AbandonedCartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [remindingId, setRemindingId] = useState<number | null>(null);
  const [couponCode, setCouponCode] = useState("WELCOME10");
  const [search, setSearch] = useState("");

  const loadCarts = async () => {
    setLoading(true);
    try {
      const data = await messagingApi.abandonedCarts();
      setCarts(data);
    } catch (err) {
      ctx.toast(apiErrorMessage(err, "Failed to load abandoned carts"), false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCarts();
  }, []);

  const handleRemind = async (cart: AbandonedCartItem) => {
    setRemindingId(cart.cartId);
    try {
      const res = await messagingApi.remindAbandonedCart(cart.cartId, couponCode.trim());
      ctx.toast(`Reminder generated for ${cart.customerName}!`);
      if (res?.data?.waUrl) {
        window.open(res.data.waUrl, "_blank");
      }
    } catch (err) {
      ctx.toast(apiErrorMessage(err, "Failed to send recovery reminder"), false);
    } finally {
      setRemindingId(null);
    }
  };

  const filtered = carts.filter(
    (c) =>
      c.customerName.toLowerCase().includes(search.toLowerCase()) ||
      (c.customerPhone && c.customerPhone.includes(search)) ||
      c.items.some((it) => it.name.toLowerCase().includes(search.toLowerCase()))
  );

  const totalValue = carts.reduce((acc, c) => acc + (c.totalValue || 0), 0);
  const avgValue = carts.length > 0 ? Math.round(totalValue / carts.length) : 0;

  return (
    <div className="space-y-6">
      {/* Header & KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-5 bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-soft">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-100 flex items-center justify-between">
            <span>Abandoned Carts</span>
            <span>🛒</span>
          </div>
          <div className="mt-2 text-3xl font-black">{carts.length}</div>
          <p className="text-[11.5px] text-amber-100 mt-1">
            Shoppers with items left in their cart &gt; 1 hr
          </p>
        </div>

        <div className="card p-5 bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-brand">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-100 flex items-center justify-between">
            <span>Recoverable Revenue</span>
            <span>💰</span>
          </div>
          <div className="mt-2 text-3xl font-black tabular">{rupees(totalValue)}</div>
          <p className="text-[11.5px] text-emerald-100 mt-1">
            Total value waiting to be checked out
          </p>
        </div>

        <div className="card p-5 border border-slate-200/80 bg-white">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Average Cart Size</span>
            <span>📦</span>
          </div>
          <div className="mt-2 text-3xl font-black text-navy-950 tabular">{rupees(avgValue)}</div>
          <p className="text-[11.5px] text-slate-500 mt-1">
            Across {carts.length} active abandoned sessions
          </p>
        </div>
      </div>

      {/* Action Controls & Search */}
      <div className="card p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <input
            type="text"
            placeholder="Search by customer, phone, or product..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input text-xs w-full sm:w-72"
          />
          <button
            type="button"
            onClick={loadCarts}
            className="btn-secondary text-xs px-3 py-1.5 shrink-0"
            disabled={loading}
          >
            {loading ? "Refreshing..." : "↻ Refresh"}
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end text-xs">
          <span className="text-slate-500 font-semibold shrink-0">Incentive Code:</span>
          <input
            type="text"
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
            placeholder="COUPON"
            className="input text-xs font-mono font-bold uppercase w-32 py-1"
          />
        </div>
      </div>

      {/* Carts Table */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-sm text-navy-950">Active Abandoned Carts</h3>
          <span className="text-xs text-slate-500 font-semibold">{filtered.length} found</span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs text-slate-400 font-semibold">
            Scanning abandoned customer carts...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 font-medium">
            No abandoned carts found! All customer carts are currently checked out or active.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Cart Contents</th>
                  <th className="px-4 py-3 text-right">Value</th>
                  <th className="px-4 py-3">Abandoned Since</th>
                  <th className="px-4 py-3 text-right">Recovery Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.cartId} className="hover:bg-slate-50/60 transition">
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-bold text-navy-950">{c.customerName}</div>
                      {c.customerPhone && (
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          📞 {c.customerPhone}
                        </div>
                      )}
                      {c.customerEmail && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          ✉️ {c.customerEmail}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top max-w-xs">
                      <div className="space-y-1">
                        {c.items.slice(0, 3).map((it, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 text-[11.5px]">
                            <span className="text-slate-800 truncate font-medium">
                              &bull; {it.name} {it.variantTitle ? `(${it.variantTitle})` : ""}
                            </span>
                            <span className="text-slate-500 tabular font-mono shrink-0">
                              x{it.quantity}
                            </span>
                          </div>
                        ))}
                        {c.items.length > 3 && (
                          <div className="text-[10px] text-slate-400 italic">
                            +{c.items.length - 3} more item(s)
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top text-right">
                      <div className="font-extrabold text-navy-950 tabular text-sm">
                        {rupees(c.totalValue)}
                      </div>
                      <div className="text-[10.5px] text-slate-400">{c.itemCount} items</div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="font-medium text-slate-700">
                        {c.ageHours < 24
                          ? `${c.ageHours} hour(s) ago`
                          : `${Math.floor(c.ageHours / 24)} day(s) ago`}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {new Date(c.lastActiveAt).toLocaleString("en-IN", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top text-right">
                      <button
                        type="button"
                        onClick={() => handleRemind(c)}
                        disabled={remindingId === c.cartId}
                        className="btn-primary text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 shadow-xs"
                      >
                        <span>💬</span>
                        <span>{remindingId === c.cartId ? "Opening..." : "WhatsApp Remind"}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
