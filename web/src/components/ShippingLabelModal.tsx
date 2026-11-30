import { useEffect, useState, useRef } from "react";
import { getShippingLabelApi, type ShippingLabelData } from "../api/orders";

interface ShippingLabelModalProps {
  orderId: number | string | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function ShippingLabelModal({ orderId, isOpen, onClose }: ShippingLabelModalProps) {
  const [data, setData] = useState<ShippingLabelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<"thermal" | "a4">("thermal");
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !orderId) return;
    setLoading(true);
    setError(null);
    getShippingLabelApi(orderId)
      .then((res) => {
        if (res.data?.data) {
          setData(res.data.data);
        } else {
          setError("Shipping label data not available");
        }
      })
      .catch((err) => setError(err.message || "Failed to load shipping label"))
      .finally(() => setLoading(false));
  }, [isOpen, orderId]);

  const handlePrint = () => {
    window.print();
  };

  if (!isOpen) return null;

  const isCod =
    data?.paymentMethod?.toLowerCase().includes("cash") ||
    data?.paymentMethod?.toLowerCase().includes("cod");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-navy-950/60 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-white rounded-3xl shadow-pop border border-slate-200 w-full max-w-2xl overflow-hidden animate-scale-in my-8 print:shadow-none print:border-none print:max-w-none print:m-0 print:rounded-none">
        {/* Modal Controls - Hidden when Printing */}
        <div className="p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <span className="text-xl">🏷️</span>
            <div>
              <h3 className="font-bold text-sm text-slate-900">
                Shipping Label & Packing Slip
              </h3>
              <p className="text-[11px] text-slate-500">
                {data ? `Order #${data.orderNumber}` : "Loading details..."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Format toggle: 4x6 Thermal vs Standard A4 */}
            <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs font-bold text-slate-600">
              <button
                type="button"
                onClick={() => setFormat("thermal")}
                className={`px-2.5 py-1 rounded-md transition ${
                  format === "thermal" ? "bg-white text-navy-900 shadow-2xs" : "hover:text-slate-900"
                }`}
              >
                4"×6" Thermal
              </button>
              <button
                type="button"
                onClick={() => setFormat("a4")}
                className={`px-2.5 py-1 rounded-md transition ${
                  format === "a4" ? "bg-white text-navy-900 shadow-2xs" : "hover:text-slate-900"
                }`}
              >
                Standard A4
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              disabled={loading || !data}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 disabled:opacity-50"
            >
              <span>🖨️</span>
              <span>Print Label</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 text-sm font-bold"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="p-5 sm:p-8 max-h-[80vh] overflow-y-auto print:max-h-none print:overflow-visible print:p-0">
          {loading ? (
            <div className="py-16 text-center text-xs text-slate-500 font-medium space-y-2">
              <div className="w-7 h-7 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p>Preparing printable shipping label...</p>
            </div>
          ) : error || !data ? (
            <div className="py-12 text-center text-xs text-rose-600 font-bold">
              {error || "Could not generate label."}
            </div>
          ) : (
            <div
              ref={printRef}
              className={`mx-auto bg-white border-2 border-black p-5 text-black font-sans leading-tight print:border-2 ${
                format === "thermal" ? "max-w-[420px]" : "max-w-[620px]"
              }`}
            >
              {/* TOP HEADER & BARCODE */}
              <div className="border-b-2 border-black pb-3 text-center space-y-2">
                <div className="flex items-center justify-between font-black text-xs uppercase tracking-wider">
                  <span>NSYU LOGISTICS</span>
                  <span className="px-2 py-0.5 bg-black text-white rounded-xs text-[10px]">
                    {data.deliverySlot.includes("express") ? "⚡ EXPRESS 2-HOUR" : "STANDARD DISPATCH"}
                  </span>
                </div>

                {/* Simulated Thermal Barcode */}
                <div className="py-1">
                  <div className="flex items-center justify-center gap-[2.5px] h-10 overflow-hidden px-4">
                    {Array.from({ length: 48 }, (_, i) => {
                      const widths = [1, 2, 3, 1.5, 2.5, 4];
                      const w = widths[i % widths.length];
                      return (
                        <span
                          key={i}
                          className="bg-black inline-block h-full"
                          style={{ width: `${w}px` }}
                        />
                      );
                    })}
                  </div>
                  <span className="text-xs font-mono font-black tracking-widest block mt-0.5">
                    *{data.orderNumber}*
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] font-semibold border-t border-black pt-1">
                  <span>Date: {new Date(data.orderDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                  <span>Slot: <strong className="uppercase">{data.deliverySlot.replace(/_/g, " ")}</strong></span>
                </div>
              </div>

              {/* PAYMENT & ROUTING BOX */}
              <div className="grid grid-cols-2 border-b-2 border-black divide-x-2 divide-black text-center font-bold">
                <div className={`p-2.5 ${isCod ? "bg-black text-white" : "bg-slate-100 text-black"}`}>
                  <span className="text-[10px] block uppercase tracking-wider">Payment Mode</span>
                  <span className="text-sm font-black uppercase">
                    {isCod ? `COD: COLLECT ₹${data.totalAmount}` : "PREPAID - NO CASH"}
                  </span>
                </div>
                <div className="p-2.5 bg-white text-black flex flex-col justify-center">
                  <span className="text-[10px] block uppercase tracking-wider text-slate-700">Delivery Security</span>
                  <span className="text-xs font-black text-black">
                    {data.deliveryOtpRequired ? "🔒 OTP VERIFICATION REQUIRED" : "STANDARD HANDOVER"}
                  </span>
                </div>
              </div>

              {/* SHIP TO & SHIP FROM ADDRESSES */}
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y-2 sm:divide-y-0 sm:divide-x-2 divide-black border-b-2 border-black text-xs">
                {/* DELIVER TO (RECIPIENT) */}
                <div className="p-3 space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider block text-slate-600">
                    SHIP TO (CUSTOMER):
                  </span>
                  <p className="font-black text-sm uppercase text-black">{data.toCustomer.name}</p>
                  <p className="font-mono font-bold text-xs">📞 {data.toCustomer.phone}</p>
                  <p className="text-[11px] font-medium leading-normal whitespace-pre-wrap">
                    {data.toCustomer.shippingAddress}
                  </p>
                </div>

                {/* SHIP FROM (ORIGIN SHOP) */}
                <div className="p-3 space-y-1 bg-slate-50/50">
                  <span className="text-[10px] font-black uppercase tracking-wider block text-slate-600">
                    RETURN ADDRESS (DISPATCHED BY):
                  </span>
                  <p className="font-bold text-xs text-black">{data.fromShop.name}</p>
                  {data.fromShop.gstin && (
                    <p className="font-mono text-[10px] font-bold">GSTIN: {data.fromShop.gstin}</p>
                  )}
                  <p className="text-[11px] leading-normal">{data.fromShop.address}</p>
                  <p className="font-mono text-[11px]">Ph: {data.fromShop.phone || "—"}</p>
                </div>
              </div>

              {/* PACKING LIST / ITEMS CHECKLIST */}
              <div className="pt-2">
                <span className="text-[10px] font-black uppercase tracking-wider block mb-1">
                  PACKAGE CONTENTS & CHECKLIST ({data.totalPieces} pcs):
                </span>
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-black font-bold uppercase text-[9.5px]">
                      <th className="py-1">Item Description</th>
                      <th className="py-1 text-center">SKU</th>
                      <th className="py-1 text-right">Qty</th>
                      <th className="py-1 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300">
                    {data.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-1 pr-1 font-medium">{item.name}</td>
                        <td className="py-1 text-center font-mono text-[10px]">{item.sku}</td>
                        <td className="py-1 text-right font-bold">{item.quantity}</td>
                        <td className="py-1 text-right font-mono">₹{item.amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* FOOTER NOTICE */}
              <div className="border-t-2 border-black mt-3 pt-2 text-[9.5px] text-center text-slate-800 space-y-0.5">
                <p className="font-bold">
                  Inspect package before delivery. If seal is broken or tampered, do not accept.
                </p>
                <p className="font-mono text-[9px] text-slate-600">
                  Generated by NSYU Store System · Order Ref #{data.orderNumber}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
