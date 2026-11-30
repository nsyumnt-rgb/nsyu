import { useEffect, useState } from "react";
import { getCashRegisterSummary, closeCashRegisterApi, type CashRegisterSummary } from "../api/sales";
import { apiErrorMessage } from "../api/client";
import { rupees } from "./MarketCard";

interface CashRegisterModalProps {
  isOpen: boolean;
  onClose: () => void;
  shopId: number;
  shopName: string;
}

export default function CashRegisterModal({ isOpen, onClose, shopId, shopName }: CashRegisterModalProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<CashRegisterSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [openingCash, setOpeningCash] = useState<string>("0");
  const [actualCash, setActualCash] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [closing, setClosing] = useState(false);
  const [closedSummary, setClosedSummary] = useState<any | null>(null);

  useEffect(() => {
    if (!isOpen || !shopId) return;
    setLoading(true);
    setError(null);
    setClosedSummary(null);

    getCashRegisterSummary(undefined, shopId)
      .then((res) => {
        const payload = res.data?.data;
        if (payload) {
          setData(payload);
          setOpeningCash(String(payload.openingCash || 0));
          setActualCash(String(payload.actualCash || payload.expectedCash || ""));
        }
      })
      .catch((err) => setError(apiErrorMessage(err, "Failed to load cash register report")))
      .finally(() => setLoading(false));
  }, [isOpen, shopId]);

  if (!isOpen) return null;

  const numOpen = Number(openingCash) || 0;
  const numCashSales = data?.cashSales || 0;
  const numReturns = data?.returnsAmount || 0;
  const expectedTotal = Math.round((numOpen + numCashSales - numReturns) * 100) / 100;

  const numActual = Number(actualCash) || 0;
  const diff = Math.round((numActual - expectedTotal) * 100) / 100;

  async function handleCloseRegister(e: React.FormEvent) {
    e.preventDefault();
    setClosing(true);
    setError(null);
    try {
      const res = await closeCashRegisterApi({
        shopId,
        openingCash: numOpen,
        actualCash: numActual,
        notes,
      });
      setClosedSummary(res.data.data);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not close register"));
    } finally {
      setClosing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fade-in">
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-800 flex items-center justify-center text-xl shadow-xs">
              💰
            </div>
            <div>
              <h3 className="font-bold text-base text-navy-900">Daily Cash Register Closing</h3>
              <p className="text-xs text-slate-500">
                Shift Tally & Cash Drawer Reconciliation · {shopName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center text-sm font-bold transition"
          >
            ✕
          </button>
        </div>

        {loading ? (
          <div className="py-16 text-center text-xs text-slate-500">Calculating daily totals…</div>
        ) : error ? (
          <div className="py-8">
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>
            <button type="button" onClick={onClose} className="btn-secondary w-full mt-4 text-xs">Close</button>
          </div>
        ) : closedSummary ? (
          /* Closure Certificate View */
          <div className="py-6 space-y-5 flex-1 overflow-y-auto">
            <div className="text-center">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-800 mx-auto flex items-center justify-center text-2xl font-bold">
                ✓
              </div>
              <h4 className="text-lg font-bold text-navy-900 mt-2">Register Closed & Reconciled</h4>
              <p className="text-xs text-slate-500">Date: {closedSummary.session_date}</p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs space-y-2">
              <div className="flex justify-between text-slate-600">
                <span>Expected Cash:</span>
                <span className="font-bold">{rupees(closedSummary.expected_cash)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Actual Counted Cash:</span>
                <span className="font-bold">{rupees(closedSummary.actual_cash)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
                <span>Difference:</span>
                <span className={closedSummary.difference === 0 ? "text-emerald-700" : closedSummary.difference > 0 ? "text-blue-700" : "text-rose-700"}>
                  {closedSummary.difference === 0 ? "Balanced (₹0)" : `${closedSummary.difference > 0 ? "+" : ""}${rupees(closedSummary.difference)}`}
                </span>
              </div>
              <div className="flex justify-between text-slate-500 pt-1 text-[11px]">
                <span>Total Bills Processed:</span>
                <span>{closedSummary.bills_count} bills</span>
              </div>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-secondary flex-1 text-xs py-2.5 flex items-center justify-center gap-1.5"
              >
                <span>🖨️</span> Print Tally
              </button>
              <button
                type="button"
                onClick={onClose}
                className="btn-primary flex-1 text-xs py-2.5"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Shift Breakdown & Tally Form */
          <form onSubmit={handleCloseRegister} className="py-4 space-y-4 flex-1 overflow-y-auto text-xs">
            {/* Sales Breakdown by Tender */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Today's Counter Collections ({data?.billsCount || 0} bills)
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 bg-white rounded-xl border border-slate-100">
                  <span className="text-slate-400 block text-[10px]">💵 Cash Bills</span>
                  <span className="font-bold text-slate-800 text-sm tabular">{rupees(data?.cashSales || 0)}</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-slate-100">
                  <span className="text-slate-400 block text-[10px]">📱 UPI Collections</span>
                  <span className="font-bold text-slate-800 text-sm tabular">{rupees(data?.upiSales || 0)}</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-slate-100">
                  <span className="text-slate-400 block text-[10px]">💳 Card / POS Swipe</span>
                  <span className="font-bold text-slate-800 text-sm tabular">{rupees(data?.cardSales || 0)}</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-slate-100">
                  <span className="text-slate-400 block text-[10px]">📝 Khata (Credit Dues)</span>
                  <span className="font-bold text-slate-800 text-sm tabular">{rupees(data?.khataSales || 0)}</span>
                </div>
              </div>
              {numReturns > 0 && (
                <div className="flex justify-between text-rose-700 text-[11.5px] pt-1 border-t border-slate-200">
                  <span>Refunds & Returns Paid:</span>
                  <span className="font-bold">- {rupees(numReturns)}</span>
                </div>
              )}
            </div>

            {/* Reconciliation Inputs */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Opening Cash (Start of day)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={openingCash}
                    onChange={(e) => setOpeningCash(e.target.value)}
                    placeholder="0.00"
                    className="input w-full text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Physical Cash in Drawer *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={actualCash}
                    onChange={(e) => setActualCash(e.target.value)}
                    placeholder="Counted cash amount"
                    className="input w-full text-xs font-bold text-navy-900"
                  />
                </div>
              </div>

              {/* Live Reconciliation Calculation */}
              <div className="p-3.5 rounded-2xl border bg-slate-50/80 flex items-center justify-between">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Expected Cash in Drawer</span>
                  <span className="font-extrabold text-navy-900 text-sm tabular">{rupees(expectedTotal)}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Difference</span>
                  <span
                    className={`font-black text-sm tabular ${
                      diff === 0
                        ? "text-emerald-700"
                        : diff > 0
                        ? "text-blue-700"
                        : "text-rose-700"
                    }`}
                  >
                    {diff === 0 ? "✓ Balanced (₹0)" : `${diff > 0 ? "+ ₹" : "- ₹"}${Math.abs(diff).toFixed(2)}`}
                  </span>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Shift Closing Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Morning shift closed by Rahul, ₹50 petty cash spent on chai"
                  className="input w-full text-xs"
                />
              </div>
            </div>

            <div className="pt-2 flex gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary flex-1 text-xs py-2.5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={closing || !actualCash}
                className="btn-primary flex-1 text-xs py-2.5 disabled:opacity-50"
              >
                {closing ? "Reconciling…" : "Confirm & Close Register"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
