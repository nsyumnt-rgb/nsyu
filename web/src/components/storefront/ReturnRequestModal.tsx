import { useState } from "react";
import { createOrderReturnRequestApi, type CreateOrderReturnPayload } from "../../api/portal";

interface ReturnRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: any;
  onSuccess: () => void;
}

const REASONS = [
  "Damaged or broken item received",
  "Defective / does not work properly",
  "Received wrong item or size",
  "Product differs from description or photos",
  "Quality not as expected",
  "Missing parts or accessories",
  "Arrived late or no longer needed",
  "Other reason",
];

export default function ReturnRequestModal({
  isOpen,
  onClose,
  order,
  onSuccess,
}: ReturnRequestModalProps) {
  const [requestType, setRequestType] = useState<"return" | "replacement">("return");
  const [reason, setReason] = useState(REASONS[0]);
  const [comments, setComments] = useState("");
  const [selectedItems, setSelectedItems] = useState<{ [id: number]: { selected: boolean; quantity: number } }>(() => {
    const initial: { [id: number]: { selected: boolean; quantity: number } } = {};
    if (order?.items) {
      order.items.forEach((it: any) => {
        initial[it.id] = { selected: true, quantity: Number(it.quantity) || 1 };
      });
    }
    return initial;
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen || !order) return null;

  const toggleItem = (itemId: number) => {
    setSelectedItems((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        selected: !prev[itemId]?.selected,
      },
    }));
  };

  const updateQuantity = (itemId: number, maxQty: number, qty: number) => {
    const safeQty = Math.max(1, Math.min(maxQty, qty));
    setSelectedItems((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        quantity: safeQty,
      },
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const itemsToReturn = (order.items || [])
      .filter((it: any) => selectedItems[it.id]?.selected)
      .map((it: any) => ({
        product_id: it.product_id || it.productId || 0,
        product_name: it.product_name || it.name || "Product",
        quantity: selectedItems[it.id]?.quantity || 1,
        amount: Number(it.rate || it.unit_price || it.price || 0) * (selectedItems[it.id]?.quantity || 1),
      }));

    if (itemsToReturn.length === 0) {
      setErrorMsg("Please select at least one item to return or replace.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: CreateOrderReturnPayload = {
        requestType,
        reason,
        itemDetails: itemsToReturn,
        customerComments: comments.trim() || undefined,
      };

      await createOrderReturnRequestApi(order.id, payload);
      alert(
        requestType === "return"
          ? "Your return request has been submitted successfully! The shop will review and arrange pickup."
          : "Your replacement request has been submitted successfully! The shop will review and dispatch a fresh piece."
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || "Failed to submit request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-navy-950/70 backdrop-blur-xs animate-fade-in" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] flex flex-col shadow-pop overflow-hidden animate-scale-in text-navy-900">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div>
            <h3 className="text-base font-bold text-navy-900">
              {requestType === "return" ? "↩ Return & Refund" : "🔄 Replacement Request"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">Order #{order.order_number}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5 text-xs text-slate-700">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-medium">
              {errorMsg}
            </div>
          )}

          {/* Type Switcher */}
          <div>
            <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-2">
              Resolution Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRequestType("return")}
                className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 ${
                  requestType === "return"
                    ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/20 text-emerald-900 font-bold"
                    : "border-slate-200 hover:bg-slate-50 text-slate-600 font-medium"
                }`}
              >
                <div className="text-sm">↩ Return & Refund</div>
                <div className="text-[11px] opacity-75 font-normal">Refund to original payment method or wallet</div>
              </button>

              <button
                type="button"
                onClick={() => setRequestType("replacement")}
                className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 ${
                  requestType === "replacement"
                    ? "border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/20 text-blue-900 font-bold"
                    : "border-slate-200 hover:bg-slate-50 text-slate-600 font-medium"
                }`}
              >
                <div className="text-sm">🔄 Free Replacement</div>
                <div className="text-[11px] opacity-75 font-normal">Exchange for a fresh unit or correct variant</div>
              </button>
            </div>
          </div>

          {/* Items to Return Checklist */}
          <div>
            <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-2">
              Select Item(s) to {requestType === "return" ? "Return" : "Replace"}
            </label>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
              {order.items?.map((it: any) => {
                const itemState = selectedItems[it.id] || { selected: false, quantity: 1 };
                const maxQty = Number(it.quantity) || 1;
                return (
                  <div
                    key={it.id}
                    className={`p-3 flex items-center justify-between gap-3 transition ${
                      itemState.selected ? "bg-emerald-50/20" : "bg-white opacity-70"
                    }`}
                  >
                    <label className="flex items-center gap-3 cursor-pointer min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={itemState.selected}
                        onChange={() => toggleItem(it.id)}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate text-xs">{it.product_name}</div>
                        <div className="text-[11px] text-slate-500">
                          ₹{Number(it.rate || it.unit_price || 0).toLocaleString("en-IN")} each
                        </div>
                      </div>
                    </label>

                    {itemState.selected && (
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-slate-500">Qty:</span>
                        <input
                          type="number"
                          min={1}
                          max={maxQty}
                          value={itemState.quantity}
                          onChange={(e) => updateQuantity(it.id, maxQty, parseInt(e.target.value) || 1)}
                          className="w-14 h-7 text-center rounded border border-slate-200 text-xs font-bold"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Reason Selection */}
          <div>
            <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-2">
              Reason for Request
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            >
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {/* Detailed Comments */}
          <div>
            <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-2">
              Additional Details & Pickup Instructions (Optional)
            </label>
            <textarea
              rows={3}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="e.g., The box was torn on arrival; unit does not turn on. Please pick up after 3 PM."
              className="w-full p-3 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            />
          </div>

          {/* Pickup Details Box */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">
              Pickup Information
            </div>
            <div className="text-[11.5px] text-slate-600">
              {order.delivery_type === "delivery"
                ? `Doorstep return pickup will be scheduled at your registered address: ${order.shipping_address || "Provided delivery address"}`
                : `Please visit ${order.shop?.name || "the store"} with your order receipt to drop off the items.`}
            </div>
          </div>

          {/* Footer Action */}
          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition shadow-xs disabled:opacity-50"
            >
              {submitting ? "Submitting..." : `Submit ${requestType === "return" ? "Return" : "Replacement"}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
