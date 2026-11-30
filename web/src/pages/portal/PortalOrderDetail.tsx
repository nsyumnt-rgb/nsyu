import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { getPortalOrderApi, cancelPortalOrderApi, getOrderReturnRequestsApi } from "../../api/portal";
import { addListingToMarketCart } from "../../api/marketplace";
import { useCartDrawerStore } from "../../store/cartDrawerStore";
import ReturnRequestModal from "../../components/storefront/ReturnRequestModal";
import { OrderStatusBadge } from "./PortalHome";

export default function PortalOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [order, setOrder] = useState<any | null>(null);
  const [returnRequests, setReturnRequests] = useState<any[]>([]);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
              address: null,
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

  const fetchOrder = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [orderData, returnsData] = await Promise.all([
        getPortalOrderApi(Number(id)),
        getOrderReturnRequestsApi(Number(id)).catch(() => []),
      ]);
      setOrder(orderData);
      setReturnRequests(returnsData || []);
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to load order details");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleCancel = async () => {
    if (!window.confirm("Are you sure you want to cancel this pending order?")) return;
    setCancelling(true);
    try {
      await cancelPortalOrderApi(Number(id));
      await fetchOrder();
    } catch (err: any) {
      alert(err.response?.data?.message || "Failed to cancel order");
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center">
        <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-500 mt-2 font-medium">Loading order #{id}...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="bg-white rounded-2xl p-12 text-center border border-slate-100 max-w-lg mx-auto">
        <h2 className="text-lg font-bold text-slate-900">Order Not Found</h2>
        <p className="text-xs text-slate-500 mt-1">{error || "The requested order could not be located."}</p>
        <button
          type="button"
          onClick={() => navigate("/portal/orders")}
          className="mt-4 px-4 py-2 bg-[#047857] text-white rounded-xl text-xs font-bold"
        >
          &larr; Back to Orders
        </button>
      </div>
    );
  }

  const steps = ["pending", "confirmed", "processing", "shipped", "delivered"];
  const currentStepIdx = steps.indexOf(order.status);
  const isCancelled = order.status === "cancelled";

  // API sends `statusHistory` (to_status, note, createdAt); older payloads used `status_history`.
  const history: any[] = (order as any).statusHistory ?? (order as any).status_history ?? [];

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <Link
          to="/portal/orders"
          className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1.5"
        >
          <span>&larr; Back to All Orders</span>
        </Link>
      </div>

      {/* Main Order Card Header */}
      <div className="bg-white rounded-2xl p-5 md:p-6 border border-slate-200 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="page-title">
                Order #{order.order_number}
              </h1>
              <OrderStatusBadge status={order.status} />
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {order.shop?.name && <span className="font-semibold text-slate-700">{order.shop.name} · </span>}
              Placed on {new Date(order.createdAt || order.order_date).toLocaleDateString("en-IN", {
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 transition text-xs shadow-2xs"
            >
              Print Receipt
            </button>
            <button
              type="button"
              disabled={reordering}
              onClick={handleReorder}
              className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold hover:bg-emerald-100 transition text-xs shadow-2xs disabled:opacity-50"
            >
              {reordering ? "Reordering…" : "Reorder All"}
            </button>

            {/* Return / Replacement button */}
            {order.status === "delivered" && (
              <button
                type="button"
                onClick={() => setReturnModalOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold hover:bg-amber-100 transition text-xs shadow-2xs"
              >
                ↩ Return / Replace
              </button>
            )}

            {/* Cancel button if pending */}
            {order.status === "pending" && (
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancel}
                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-xs transition border border-rose-200"
              >
                {cancelling ? "Cancelling..." : "Cancel"}
              </button>
            )}
          </div>
        </div>

        {/* Bill conversion alert if billed */}
        {order.converted_sale_id && (
          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex items-center justify-between">
            <div className="text-xs">
              <span className="font-bold">Official Invoice Issued: </span>
              This order has been verified and converted to an official tax invoice.
            </div>
            <Link
              to={`/portal/bills/${order.converted_sale_id}`}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition whitespace-nowrap"
            >
              View Invoice &rarr;
            </Link>
          </div>
        )}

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
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-amber-200 text-amber-900 border border-amber-300">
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

        {/* Status Tracker / Timeline */}
        {!isCancelled ? (
          <div>
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">
              Fulfillment Status
            </h3>
            <div className="grid grid-cols-5 gap-2 text-center">
              {steps.map((st, idx) => {
                const isPassed = currentStepIdx >= idx;
                const isCurrent = currentStepIdx === idx;
                return (
                  <div key={st} className="flex flex-col items-center">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs mb-1.5 transition ${
                        isCurrent
                          ? "bg-emerald-600 text-white ring-4 ring-emerald-100"
                          : isPassed
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {isPassed ? "✓" : idx + 1}
                    </div>
                    <span
                      className={`text-[11px] font-semibold capitalize ${
                        isCurrent
                          ? "text-emerald-700 font-bold"
                          : isPassed
                          ? "text-slate-700"
                          : "text-slate-400"
                      }`}
                    >
                      {st}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
            This order was cancelled.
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

        {/* Order Status History Log */}
        {history.length > 0 && (
          <div className="pt-3 border-t border-slate-100">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
              Status Activity Log
            </h3>
            <div className="space-y-1.5">
              {history.map((h: any) => (
                <div key={h.id} className="text-xs text-slate-600 flex items-center justify-between bg-slate-50 p-2 rounded-lg">
                  <div className="flex items-center gap-2">
                    <span className="font-bold uppercase text-[10px] bg-white px-2 py-0.5 rounded border border-slate-200">
                      {String(h.to_status ?? h.status ?? "").replace(/_/g, " ")}
                    </span>
                    {(h.note ?? h.comment) && <span className="text-slate-500">({h.note ?? h.comment})</span>}
                  </div>
                  <span className="text-slate-400 text-[11px]">
                    {new Date(h.createdAt ?? h.created_at).toLocaleTimeString("en-IN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Items Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 font-bold text-sm text-slate-900">
          Ordered Items ({order.items?.length || 0})
        </div>

        <div className="divide-y divide-slate-100">
          {order.items?.map((item: any, idx: number) => (
            <div key={item.id} className="p-4 sm:px-5 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-slate-400 font-mono w-5 shrink-0">{idx + 1}.</span>
                <div className="min-w-0">
                  <h4 className="font-bold text-slate-900 text-sm [overflow-wrap:anywhere]">{item.product_name}</h4>
                  <div className="text-slate-400 font-mono text-[11px] mt-0.5">
                    Unit Price: ₹{Number(item.rate ?? item.unit_price ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="font-bold text-slate-700 whitespace-nowrap">Qty: {item.quantity}</div>
                <div className="text-sm font-extrabold text-navy-900 mt-0.5">
                  ₹{Number(item.amount ?? item.line_total ?? item.quantity * Number(item.rate ?? item.unit_price ?? 0)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Calculation Summary Footer */}
        <div className="bg-slate-50 p-5 border-t border-slate-200 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Subtotal</span>
            <span className="font-bold">
              ₹{Number(order.subtotal || order.total_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </span>
          </div>
          {Number(order.discount_amount) > 0 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Discount</span>
              <span className="font-bold text-emerald-600">
                -₹{Number(order.discount_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>
          )}
          {Number(order.tax_amount) > 0 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Tax (GST)</span>
              <span className="font-bold">
                +₹{Number(order.tax_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>
          )}
          <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-extrabold text-navy-900">
            <span>Grand Total</span>
            <span className="text-base text-emerald-800">
              ₹{Number(order.total_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Delivery & Notes Details */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-2 text-xs">
        <h3 className="font-bold text-slate-800 uppercase tracking-wider">Fulfillment & Notes</h3>
        <div className="text-slate-600">
          <span className="font-semibold text-slate-800">Type: </span>
          {order.delivery_type === "delivery" ? "Doorstep Delivery" : "Store Pickup"}
        </div>
        {order.shipping_address && (
          <div className="text-slate-600">
            <span className="font-semibold text-slate-800">Shipping Address: </span>
            {order.shipping_address}
          </div>
        )}
        {order.notes && (
          <div className="text-slate-600">
            <span className="font-semibold text-slate-800">Customer Note: </span>
            {order.notes}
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

