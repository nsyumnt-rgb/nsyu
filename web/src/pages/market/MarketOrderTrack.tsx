import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getPortalOrderApi, cancelPortalOrderApi, getOrderReturnRequestsApi } from "../../api/portal";
import { addListingToMarketCart } from "../../api/marketplace";
import { useCartDrawerStore } from "../../store/cartDrawerStore";
import ReturnRequestModal from "../../components/storefront/ReturnRequestModal";
import { rupees } from "../../components/MarketCard";
import { ProductPlaceholder } from "../../components/ProductArt";

export default function MarketOrderTrack() {
  const { orderId } = useParams<{ orderId: string }>();

  const [order, setOrder] = useState<any | null>(null);
  const [returnRequests, setReturnRequests] = useState<any[]>([]);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrder = async () => {
    if (!orderId) return;
    setLoading(true);
    try {
      const [orderData, returnsData] = await Promise.all([
        getPortalOrderApi(Number(orderId)),
        getOrderReturnRequestsApi(Number(orderId)).catch(() => []),
      ]);
      setOrder(orderData);
      setReturnRequests(returnsData || []);
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to load order tracking details");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
  }, [orderId]);

  const handleCancel = async () => {
    if (!window.confirm("Are you sure you want to cancel this order?")) return;
    setCancelling(true);
    try {
      await cancelPortalOrderApi(Number(orderId));
      await fetchOrder();
    } catch (err: any) {
      alert(err.response?.data?.message || "Failed to cancel order");
    } finally {
      setCancelling(false);
    }
  };

  const handleReorder = async () => {
    if (!order?.items?.length) return;
    setReordering(true);
    try {
      for (const item of order.items) {
        if (!item.product_id) continue;
        await addListingToMarketCart(
          {
            productId: item.product_id,
            name: item.product_name,
            brand: null,
            sku: item.sku || "",
            category: null,
            price: Number(item.rate || 0),
            mrp: Number(item.rate || 0),
            discountPercent: 0,
            gstPercent: 0,
            stock: 99,
            inStock: true,
            imageUrl: null,
            shop: {
              id: order.shop_id || order.shop?.id,
              name: order.shop?.name || "Shop",
              code: order.shop?.code || "",
              address: order.shop?.address || null,
            },
          },
          Number(item.quantity || 1)
        );
      }
      window.dispatchEvent(new Event("market-cart-changed"));
      useCartDrawerStore.getState().openDrawer();
    } catch (e) {
      alert("Some items could not be added to your cart.");
    } finally {
      setReordering(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="inline-block w-9 h-9 border-4 border-brand-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-500 mt-3 font-semibold">Locating order status...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="card p-10 max-w-lg mx-auto text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center text-2xl mx-auto border border-rose-200">
          ⚠️
        </div>
        <h2 className="text-lg font-bold text-navy-950">Order Not Found</h2>
        <p className="text-xs text-slate-500">{error || "Could not find tracking details for this order."}</p>
        <div className="pt-2">
          <Link to="/" className="btn-primary text-xs px-5 py-2.5">Back to Home</Link>
        </div>
      </div>
    );
  }

  const steps = [
    { key: "pending", label: "Order Placed", desc: "Received by merchant" },
    { key: "confirmed", label: "Confirmed", desc: "Merchant accepted" },
    { key: "processing", label: "Packed", desc: "Ready for handover" },
    { key: "shipped", label: order.delivery_type === "pickup" ? "Ready for Pickup" : "Out for Delivery", desc: order.delivery_type === "pickup" ? "Waiting at store" : "With courier rider" },
    { key: "delivered", label: order.delivery_type === "pickup" ? "Picked Up" : "Delivered", desc: "Handover completed" },
  ];

  const currentStepIdx = steps.findIndex((s) => s.key === order.status);
  const isCancelled = order.status === "cancelled";
  const history: any[] = order.statusHistory ?? order.status_history ?? [];

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <nav className="text-slate-500 flex items-center gap-1.5">
          <Link to="/" className="hover:text-brand-700">Home</Link>
          <span>/</span>
          <Link to="/portal/orders" className="hover:text-brand-700">Orders</Link>
          <span>/</span>
          <span className="text-navy-950 font-bold">{order.order_number}</span>
        </nav>

        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 transition shadow-2xs flex items-center gap-1.5"
          >
            <span>🖨️</span> Print Slip
          </button>
          {order.status === "delivered" && (
            <button
              type="button"
              onClick={() => setReturnModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold hover:bg-amber-100 transition shadow-2xs flex items-center gap-1.5"
            >
              <span>↩</span> Return / Replace
            </button>
          )}
          <button
            type="button"
            disabled={reordering}
            onClick={handleReorder}
            className="px-3 py-1.5 rounded-lg bg-brand-50 border border-brand-200 text-brand-800 font-bold hover:bg-brand-100 transition shadow-2xs flex items-center gap-1.5 disabled:opacity-50"
          >
            <span>🔄</span> {reordering ? "Reordering…" : "Reorder All"}
          </button>
        </div>
      </div>

      {/* Main Order Card */}
      <div className="card p-5 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl sm:text-2xl font-black text-navy-950">
                Order {order.order_number}
              </h1>
              <span
                className={`px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                  isCancelled
                    ? "bg-rose-50 text-rose-700 border border-rose-200"
                    : order.status === "delivered"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-brand-50 text-brand-800 border border-brand-200"
                }`}
              >
                {isCancelled ? "Cancelled" : steps[currentStepIdx]?.label || order.status}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Sold by <b className="text-slate-800">{order.shop?.name}</b> · Placed on{" "}
              {new Date(order.createdAt || order.order_date).toLocaleDateString("en-IN", {
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>

          {order.status === "pending" && (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancel}
              className="px-4 py-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 text-xs font-bold transition disabled:opacity-50"
            >
              {cancelling ? "Cancelling…" : "Cancel Order"}
            </button>
          )}
        </div>

        {/* Return / Replacement Status Alert */}
        {returnRequests.length > 0 && (
          <div className="space-y-3">
            {returnRequests.map((ret: any) => (
              <div key={ret.id} className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-amber-900 uppercase tracking-wide">
                      {ret.request_type === "return" ? "↩ Return & Refund Request" : "🔄 Replacement Request"}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-amber-200 text-amber-900 border border-amber-300">
                      {ret.status}
                    </span>
                  </div>
                  <div className="text-amber-800 mt-1">
                    <span className="font-medium">Reason: </span>{ret.reason}
                  </div>
                  {ret.resolution_notes && (
                    <div className="text-amber-900 font-semibold mt-1">
                      Shop Note: {ret.resolution_notes}
                    </div>
                  )}
                  {ret.status === "refunded" && Number(ret.refund_amount) > 0 && (
                    <div className="text-emerald-700 font-bold mt-1">
                      Refund Credited: ₹{Number(ret.refund_amount).toLocaleString("en-IN")}
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-amber-700/80 shrink-0 self-start sm:self-center">
                  Submitted {new Date(ret.created_at || ret.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Visual Progress Stepper (Feature 78, 79, 80) */}
        {!isCancelled ? (
          <div className="py-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-6">
              Live Delivery & Fulfillment Timeline
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 relative">
              {steps.map((st, idx) => {
                const isPassed = currentStepIdx >= idx;
                const isCurrent = currentStepIdx === idx;

                return (
                  <div key={st.key} className="flex flex-col items-center text-center p-3 rounded-2xl transition bg-slate-50/60 border border-slate-100">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-black text-xs mb-2 transition shadow-xs ${
                        isCurrent
                          ? "bg-brand-600 text-white ring-4 ring-brand-100 scale-110"
                          : isPassed
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 text-slate-500"
                      }`}
                    >
                      {isPassed ? "✓" : idx + 1}
                    </div>
                    <span className={`text-xs font-bold ${isCurrent ? "text-brand-900" : isPassed ? "text-slate-800" : "text-slate-400"}`}>
                      {st.label}
                    </span>
                    <span className="text-[10.5px] text-slate-400 mt-0.5 leading-tight">{st.desc}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            This order was cancelled. If you were charged, a refund has been initiated to your source account.
          </div>
        )}

        {/* Delivery Handover Verification OTP Banner (Feature 266) */}
        {order.status === "shipped" && (order as any).delivery_otp && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-amber-300 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black text-xl shrink-0">
                🔒
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-amber-900 block">
                  Delivery Handover Verification Code
                </span>
                <p className="text-[11.5px] text-amber-800">
                  Please share this 4-digit code with the delivery person when receiving your package.
                </p>
              </div>
            </div>
            <div className="px-4 py-2 bg-white rounded-xl border border-amber-300 text-center shadow-xs shrink-0">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Verification OTP</span>
              <span className="text-2xl font-black font-mono tracking-widest text-navy-950">
                {(order as any).delivery_otp}
              </span>
            </div>
          </div>
        )}

        {/* Delivery Slot info */}
        {(order as any).delivery_slot && (
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
            <span className="text-slate-600 font-medium">Scheduled Delivery Window:</span>
            <span className="font-bold text-slate-900 uppercase">
              {(order as any).delivery_slot.replace(/_/g, " ")} {((order as any).preferred_delivery_date ? `(${(order as any).preferred_delivery_date})` : "")}
            </span>
          </div>
        )}

        {/* If Delivered with Verified Proof */}
        {order.status === "delivered" && (order as any).delivery_proof && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <span>✓</span>
            <span>Handover Proof: {(order as any).delivery_proof}</span>
          </div>
        )}

        {/* Activity Log */}
        {history.length > 0 && (
          <div className="pt-4 border-t border-slate-100">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Detailed Status Updates</h4>
            <div className="space-y-1.5">
              {history.map((h: any) => (
                <div key={h.id} className="text-xs text-slate-600 flex items-center justify-between p-2 rounded-lg bg-slate-50">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[10.5px] bg-white px-2 py-0.5 rounded border border-slate-200 uppercase">
                      {String(h.to_status ?? h.status ?? "").replace(/_/g, " ")}
                    </span>
                    {(h.note ?? h.comment) && <span className="text-slate-500">({h.note ?? h.comment})</span>}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(h.createdAt ?? h.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Items List */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Ordered Items ({order.items?.length || 0})
          </span>
          <span className="text-xs text-slate-500 font-semibold">Payment: {order.payment_method?.toUpperCase()}</span>
        </div>

        <ul className="divide-y divide-slate-100">
          {order.items?.map((it: any, idx: number) => (
            <li key={it.id || idx} className="p-4 sm:p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center shrink-0 border border-slate-200/60 overflow-hidden">
                  <ProductPlaceholder name={it.product_name} compact />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-navy-950 truncate">{it.product_name}</h4>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">
                    SKU: {it.sku || "—"} · Qty: {it.quantity} × {rupees(it.rate || it.unit_price || 0)}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0 font-extrabold text-sm text-navy-950 tabular">
                {rupees(it.amount || it.line_total || it.quantity * (it.rate || 0))}
              </div>
            </li>
          ))}
        </ul>

        {/* Pricing Summary */}
        <div className="bg-slate-50/80 p-5 border-t border-slate-100 space-y-2 text-xs text-slate-600">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="font-bold tabular">{rupees(order.subtotal || order.total_amount)}</span>
          </div>
          {Number(order.discount_amount) > 0 && (
            <div className="flex justify-between text-emerald-700 font-semibold">
              <span>Promotional Discount</span>
              <span className="tabular">-{rupees(order.discount_amount)}</span>
            </div>
          )}
          {Number(order.tax_amount) > 0 && (
            <div className="flex justify-between">
              <span>GST Tax</span>
              <span className="font-bold tabular">+{rupees(order.tax_amount)}</span>
            </div>
          )}
          <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline text-sm font-extrabold text-navy-950">
            <span>Total Paid</span>
            <span className="text-lg text-emerald-800 tabular">{rupees(order.total_amount)}</span>
          </div>
        </div>
      </div>

      {/* Fulfillment & Address Card */}
      <div className="card p-5 space-y-3 text-xs">
        <h3 className="font-bold uppercase tracking-wider text-slate-700">Fulfillment Method</h3>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-md bg-brand-50 text-brand-800 font-bold border border-brand-200/60">
            {order.delivery_type === "pickup" ? "🏪 Store Pickup" : "🚚 Doorstep Delivery"}
          </span>
        </div>

        {order.shipping_address && (
          <div className="text-slate-600">
            <span className="font-semibold text-slate-800">Delivery Address: </span>
            {order.shipping_address}
          </div>
        )}

        {order.shop?.address && (
          <div className="text-slate-600">
            <span className="font-semibold text-slate-800">Merchant Location: </span>
            {order.shop.name} — {order.shop.address}
          </div>
        )}
      </div>

      <ReturnRequestModal
        isOpen={returnModalOpen}
        onClose={() => setReturnModalOpen(false)}
        order={order}
        onSuccess={fetchOrder}
      />
    </div>
  );
}
