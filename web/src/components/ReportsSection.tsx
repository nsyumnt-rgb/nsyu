import { useEffect, useMemo, useState } from "react";
import {
  getSalesReport,
  getInventoryReport,
  getProfitReport,
  getCustomerOutstandingReport,
} from "../api/reports";
import { useAuthStore } from "../store/authStore";
import DemandForecastTable from "./DemandForecastTable";
import SalesHeatmapCard from "./SalesHeatmapCard";

type ReportTab = "sales" | "inventory" | "profit" | "dues" | "heatmap" | "forecast";

function formatRupee(val: number): string {
  return "₹" + Number(val || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 });
}

export default function ReportsSection() {
  const shopId = useAuthStore((s) => s.shopId);
  const activeShop = useAuthStore((s) => s.activeShop);

  const [activeTab, setActiveTab] = useState<ReportTab>("sales");
  const [dateRange, setDateRange] = useState<"today" | "7d" | "30d" | "all">("30d");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");

  const [salesData, setSalesData] = useState<any>(null);
  const [inventoryData, setInventoryData] = useState<any>(null);
  const [profitData, setProfitData] = useState<any>(null);
  const [duesData, setDuesData] = useState<any>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Calculate date filters
  const getDateParams = () => {
    if (fromDate || toDate) {
      return { from: fromDate || undefined, to: toDate || undefined };
    }
    const now = new Date();
    if (dateRange === "today") {
      const todayStr = now.toISOString().slice(0, 10);
      return { from: todayStr, to: todayStr };
    }
    if (dateRange === "7d") {
      const past = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      return { from: past.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
    }
    if (dateRange === "30d") {
      const past = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      return { from: past.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
    }
    return {};
  };

  const loadReportData = async () => {
    setLoading(true);
    setError(null);
    const params = {
      ...getDateParams(),
      shopId: shopId || activeShop?.id || undefined,
    };

    try {
      if (activeTab === "sales") {
        const res = await getSalesReport(params);
        setSalesData(res.data?.data);
      } else if (activeTab === "inventory") {
        const res = await getInventoryReport(params);
        setInventoryData(res.data?.data);
      } else if (activeTab === "profit") {
        const res = await getProfitReport(params);
        setProfitData(res.data?.data);
      } else if (activeTab === "dues") {
        const res = await getCustomerOutstandingReport(params);
        setDuesData(res.data?.data);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || "Failed to load report data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab !== "heatmap" && activeTab !== "forecast") {
      loadReportData();
    }
  }, [activeTab, dateRange, fromDate, toDate, shopId, activeShop?.id]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Section */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center text-xl shrink-0">
            📊
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
              <span>Business Reports & Analytics</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 uppercase tracking-wider">
                Live Data & Charts
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Consolidated revenue trends, product profit margins, inventory valuation graphs, and customer ledger balances.
            </p>
          </div>
        </div>

        {/* Quick Date Filters & Print Button */}
        <div className="flex items-center gap-2 flex-wrap">
          {activeTab !== "heatmap" && activeTab !== "forecast" && (
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold text-slate-600">
              <button
                type="button"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                  setDateRange("today");
                }}
                className={`px-2.5 py-1 rounded-lg transition ${
                  dateRange === "today" && !fromDate && !toDate
                    ? "bg-white text-blue-700 shadow-xs"
                    : "hover:text-slate-900"
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                  setDateRange("7d");
                }}
                className={`px-2.5 py-1 rounded-lg transition ${
                  dateRange === "7d" && !fromDate && !toDate
                    ? "bg-white text-blue-700 shadow-xs"
                    : "hover:text-slate-900"
                }`}
              >
                7 Days
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                  setDateRange("30d");
                }}
                className={`px-2.5 py-1 rounded-lg transition ${
                  dateRange === "30d" && !fromDate && !toDate
                    ? "bg-white text-blue-700 shadow-xs"
                    : "hover:text-slate-900"
                }`}
              >
                30 Days
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                  setDateRange("all");
                }}
                className={`px-2.5 py-1 rounded-lg transition ${
                  dateRange === "all" && !fromDate && !toDate
                    ? "bg-white text-blue-700 shadow-xs"
                    : "hover:text-slate-900"
                }`}
              >
                All Time
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
          >
            <span>🖨️</span>
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* 2. Sub-tab Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none border-b border-slate-200">
        {[
          { id: "sales" as ReportTab, label: "Sales & Revenue", icon: "📈" },
          { id: "inventory" as ReportTab, label: "Inventory Valuation", icon: "📦" },
          { id: "profit" as ReportTab, label: "Profit & Margins", icon: "💰" },
          { id: "dues" as ReportTab, label: "Customer Dues (Khata)", icon: "👥" },
          { id: "heatmap" as ReportTab, label: "Peak Store Hours", icon: "🔥" },
          { id: "forecast" as ReportTab, label: "AI Demand Forecast", icon: "🤖" },
        ].map((t) => {
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                isActive
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80"
              }`}
            >
              <span>{t.icon}</span>
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. Error Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center justify-between">
          <span>⚠️ {error}</span>
          <button type="button" onClick={loadReportData} className="underline font-bold">
            Retry
          </button>
        </div>
      )}

      {/* 4. Tab Contents */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center text-slate-500 space-y-3">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold">Generating report analytics & graphs…</p>
        </div>
      ) : activeTab === "sales" ? (
        /* SALES & REVENUE REPORT WITH INTERACTIVE GRAPHS */
        <div className="space-y-6">
          {salesData?.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Gross Revenue
                </span>
                <p className="text-xl sm:text-2xl font-black text-slate-900 tabular">
                  {formatRupee(salesData.summary.total)}
                </p>
                <span className="text-[11px] text-slate-400 mt-0.5 block">
                  {salesData.summary.count || 0} Bills Invoiced
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 block mb-1">
                  Cash & Online Collected
                </span>
                <p className="text-xl sm:text-2xl font-black text-emerald-600 tabular">
                  {formatRupee(salesData.summary.paid)}
                </p>
                <span className="text-[11px] text-emerald-700 mt-0.5 block">
                  Received in full
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 block mb-1">
                  Pending Due / Credit
                </span>
                <p className="text-xl sm:text-2xl font-black text-amber-600 tabular">
                  {formatRupee(salesData.summary.due)}
                </p>
                <span className="text-[11px] text-amber-700 mt-0.5 block">
                  To be collected
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 block mb-1">
                  Tax Collected (GST)
                </span>
                <p className="text-xl sm:text-2xl font-black text-blue-600 tabular">
                  {formatRupee(salesData.summary.tax)}
                </p>
                <span className="text-[11px] text-blue-700 mt-0.5 block">
                  Total GST breakdown
                </span>
              </div>
            </div>
          )}

          {/* 📊 GRAPH 1: DAILY SALES REVENUE TIMELINE */}
          <SalesTrendChart sales={salesData?.sales || []} />

          {/* 📊 GRAPH 2: PAYMENT METHOD MIX & COLLECTION BREAKDOWN */}
          {salesData?.summary?.byMethod && (
            <PaymentMethodMixChart
              byMethod={salesData.summary.byMethod}
              totalRevenue={salesData.summary.total || 1}
            />
          )}

          {/* Sales List Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Recent Sales Invoices</h3>
              <span className="text-xs text-slate-400">
                {salesData?.sales?.length || 0} record(s) found
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-[11px] uppercase font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Invoice #</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Payment Method</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesData?.sales?.length ? (
                    salesData.sales.map((s: any) => (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4 font-mono font-bold text-blue-700">
                          {s.invoice_number}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {s.customer?.name || "Counter Customer"}
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          {s.invoice_date ? new Date(s.invoice_date).toLocaleDateString("en-IN") : "—"}
                        </td>
                        <td className="py-3 px-4 uppercase font-bold text-[10px] text-slate-600">
                          {s.payment_method}
                        </td>
                        <td className="py-3 px-4 font-black text-slate-900 text-right tabular">
                          ₹{Number(s.total_amount || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.status === "completed"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No sales records found for this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === "inventory" ? (
        /* INVENTORY VALUATION REPORT WITH GRAPHS */
        <div className="space-y-6">
          {inventoryData?.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Total Units in Stock
                </span>
                <p className="text-xl sm:text-2xl font-black text-slate-900 tabular">
                  {inventoryData.summary.totalUnits || 0}
                </p>
                <span className="text-[11px] text-slate-400 mt-0.5 block">
                  Across all products
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 block mb-1">
                  Retail Selling Valuation
                </span>
                <p className="text-xl sm:text-2xl font-black text-emerald-600 tabular">
                  {formatRupee(inventoryData.summary.totalSellValue)}
                </p>
                <span className="text-[11px] text-emerald-700 mt-0.5 block">
                  Expected sales value
                </span>
              </div>

              {inventoryData.summary.totalCostValue !== undefined && (
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 block mb-1">
                    Purchase Asset Cost
                  </span>
                  <p className="text-xl sm:text-2xl font-black text-blue-600 tabular">
                    {formatRupee(inventoryData.summary.totalCostValue)}
                  </p>
                  <span className="text-[11px] text-blue-700 mt-0.5 block">
                    Capital invested
                  </span>
                </div>
              )}

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600 block mb-1">
                  Low Stock Warnings
                </span>
                <p className="text-xl sm:text-2xl font-black text-rose-600 tabular">
                  {inventoryData.summary.lowStockCount || 0}
                </p>
                <span className="text-[11px] text-rose-700 mt-0.5 block">
                  Items below reorder limit
                </span>
              </div>
            </div>
          )}

          {/* 📊 GRAPH: INVENTORY STOCK DISTRIBUTION & HEALTH */}
          {inventoryData && (
            <InventoryHealthChart
              summary={inventoryData.summary}
              lines={inventoryData.lines || []}
            />
          )}

          {/* Stock Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Current Stock Levels & Valuation</h3>
              <span className="text-xs text-slate-400">
                {inventoryData?.lines?.length || 0} SKU(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-[11px] uppercase font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Product Name</th>
                    <th className="py-3 px-4">SKU</th>
                    <th className="py-3 px-4 text-center">Available Stock</th>
                    <th className="py-3 px-4 text-center">Min Stock</th>
                    <th className="py-3 px-4 text-right">Selling Price</th>
                    <th className="py-3 px-4 text-right">Total Valuation</th>
                    <th className="py-3 px-4 text-center">Health</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inventoryData?.lines?.length ? (
                    inventoryData.lines.map((l: any, idx: number) => (
                      <tr key={idx} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {l.product?.name || "Product"}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500">
                          {l.product?.sku || "—"}
                        </td>
                        <td className="py-3 px-4 text-center font-bold">
                          {l.currentStock}
                        </td>
                        <td className="py-3 px-4 text-center text-slate-400">
                          {l.minStock}
                        </td>
                        <td className="py-3 px-4 text-right font-medium">
                          ₹{Number(l.product?.selling_price || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-black text-slate-900 tabular">
                          ₹{Number(l.sellValue || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              l.currentStock <= 0
                                ? "bg-rose-100 text-rose-800"
                                : l.isLowStock
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {l.currentStock <= 0 ? "Out of Stock" : l.isLowStock ? "Low Stock" : "In Stock"}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No inventory lines found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === "profit" ? (
        /* PROFIT & MARGIN REPORT WITH COMPARATIVE GRAPHS */
        <div className="space-y-6">
          {profitData?.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Gross Sales Revenue
                </span>
                <p className="text-xl sm:text-2xl font-black text-slate-900 tabular">
                  {formatRupee(profitData.summary.revenue)}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Cost of Goods Sold (COGS)
                </span>
                <p className="text-xl sm:text-2xl font-black text-slate-600 tabular">
                  {formatRupee(profitData.summary.cogs)}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 block mb-1">
                  Gross Profit
                </span>
                <p className="text-xl sm:text-2xl font-black text-emerald-600 tabular">
                  {formatRupee(profitData.summary.grossProfit)}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 block mb-1">
                  Profit Margin
                </span>
                <p className="text-xl sm:text-2xl font-black text-blue-600 tabular">
                  {Number(profitData.summary.marginPercent || 0).toFixed(1)}%
                </p>
              </div>
            </div>
          )}

          {/* 📊 GRAPH: REVENUE VS COST VS PROFIT COMPARISON */}
          {profitData?.summary && (
            <ProfitComparisonChart summary={profitData.summary} />
          )}

          {/* Product-wise Profit Breakdown */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Profit Breakdown by Product</h3>
              <span className="text-xs text-slate-400">
                {profitData?.byProduct?.length || 0} product(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-[11px] uppercase font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Product Name</th>
                    <th className="py-3 px-4 text-right">Revenue</th>
                    <th className="py-3 px-4 text-right">Cost (COGS)</th>
                    <th className="py-3 px-4 text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {profitData?.byProduct?.length ? (
                    profitData.byProduct.map((p: any) => (
                      <tr key={p.productId} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4 font-bold text-slate-900">{p.name}</td>
                        <td className="py-3 px-4 text-right font-medium">₹{Number(p.revenue).toFixed(2)}</td>
                        <td className="py-3 px-4 text-right text-slate-500">₹{Number(p.cogs).toFixed(2)}</td>
                        <td className="py-3 px-4 text-right font-black text-emerald-700">₹{Number(p.profit).toFixed(2)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        No product profit records found for this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === "dues" ? (
        /* CUSTOMER DUES (KHATA) */
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 block">
                Total Outstanding Receivables (Khata Dues)
              </span>
              <p className="text-2xl font-black text-slate-900 tabular mt-1">
                {formatRupee(duesData?.summary?.totalReceivable)}
              </p>
            </div>
            <span className="px-3 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
              {duesData?.outstanding?.length || 0} Customers with Balances
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Customer Outstanding Balances</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-[11px] uppercase font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Customer Name</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4 text-right">Outstanding Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {duesData?.outstanding?.length ? (
                    duesData.outstanding.map((c: any) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4 font-bold text-slate-900">{c.name}</td>
                        <td className="py-3 px-4 text-slate-500 font-mono">{c.phone || "—"}</td>
                        <td className="py-3 px-4 text-right font-black text-amber-700 tabular">
                          ₹{Number(c.current_balance || 0).toFixed(2)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-400">
                        No outstanding customer balances.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === "heatmap" ? (
        /* PEAK STORE HOURS HEATMAP GRAPH */
        <SalesHeatmapCard />
      ) : (
        /* AI DEMAND FORECAST */
        <DemandForecastTable />
      )}
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────── */
/* 📊 INTERACTIVE GRAPH 1: DAILY SALES REVENUE TIMELINE BAR/TREND CHART      */
/* ───────────────────────────────────────────────────────────────────────── */
function SalesTrendChart({ sales }: { sales: any[] }) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // Group sales into date buckets
  const series = useMemo(() => {
    if (!sales.length) return [];

    const map = new Map<string, { label: string; revenue: number; count: number; paid: number; due: number }>();
    const sorted = [...sales].sort(
      (a, b) => new Date(a.invoice_date).getTime() - new Date(b.invoice_date).getTime()
    );

    sorted.forEach((s) => {
      const d = s.invoice_date ? new Date(s.invoice_date) : new Date();
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const label = `${d.getDate()}/${d.getMonth() + 1}`;
      const current = map.get(key) || { label, revenue: 0, count: 0, paid: 0, due: 0 };
      current.revenue += Number(s.total_amount || 0);
      current.paid += Number(s.paid_amount || 0);
      current.due += Number(s.due_amount || 0);
      current.count += 1;
      map.set(key, current);
    });

    return Array.from(map.values()).slice(-14); // show last 14 active days
  }, [sales]);

  const maxRevenue = Math.max(1, ...series.map((d) => d.revenue));
  const topScale = Math.ceil(maxRevenue * 1.15);
  const chartHeight = 160;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-base">📈</span>
          <div>
            <h3 className="font-bold text-sm text-slate-900">Daily Revenue Timeline Graph</h3>
            <p className="text-[11px] text-slate-400">Day-by-day sales revenue & volume trend</p>
          </div>
        </div>
        {hoverIndex !== null && series[hoverIndex] && (
          <div className="text-right">
            <span className="text-[11px] text-slate-400 block">Day {series[hoverIndex].label}</span>
            <span className="text-sm font-black text-blue-700 tabular">
              ₹{series[hoverIndex].revenue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              <span className="text-[10px] text-slate-500 font-normal ml-1">({series[hoverIndex].count} bills)</span>
            </span>
          </div>
        )}
      </div>

      {series.length === 0 ? (
        <div className="h-40 flex items-center justify-center text-xs text-slate-400 italic">
          No sales registered yet to plot revenue graph.
        </div>
      ) : (
        <div className="space-y-2 pt-2">
          <div className="relative h-44 flex items-end justify-between gap-1.5 sm:gap-3 px-2 pt-4">
            {series.map((d, idx) => {
              const barH = Math.max(6, (d.revenue / topScale) * chartHeight);
              const isHovered = hoverIndex === idx;

              return (
                <div
                  key={d.label + idx}
                  onMouseEnter={() => setHoverIndex(idx)}
                  onMouseLeave={() => setHoverIndex(null)}
                  className="group relative flex-1 min-w-0 h-full flex flex-col justify-end items-center cursor-pointer"
                >
                  {/* Tooltip on Hover */}
                  {isHovered && (
                    <div className="absolute -top-10 z-20 px-2 py-1 bg-slate-900 text-white text-[10px] rounded-lg shadow-lg whitespace-nowrap animate-in fade-in">
                      {d.label}: ₹{Math.round(d.revenue)} ({d.count} bills)
                    </div>
                  )}

                  <div
                    className={`w-full max-w-[34px] rounded-t-lg transition-all duration-200 ${
                      isHovered
                        ? "bg-blue-700 shadow-md scale-105"
                        : "bg-gradient-to-t from-blue-600 to-sky-400 hover:from-blue-700 hover:to-sky-500"
                    }`}
                    style={{ height: `${barH}px` }}
                  />
                  <span className="text-[10px] font-medium text-slate-500 mt-2 truncate w-full text-center">
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[10.5px] text-slate-400 px-2 border-t border-slate-100 pt-2">
            <span>Scale: ₹0 to ₹{topScale.toLocaleString("en-IN")}</span>
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded bg-blue-600 inline-block" /> Daily Revenue
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────── */
/* 📊 INTERACTIVE GRAPH 2: PAYMENT METHOD MIX & COLLECTION BREAKDOWN         */
/* ───────────────────────────────────────────────────────────────────────── */
function PaymentMethodMixChart({
  byMethod,
  totalRevenue,
}: {
  byMethod: Record<string, number>;
  totalRevenue: number;
}) {
  const methods = Object.entries(byMethod).filter(([_, amt]) => Number(amt) > 0);
  const total = totalRevenue > 0 ? totalRevenue : 1;

  const colorMap: Record<string, { bg: string; text: string; dot: string }> = {
    cash: { bg: "bg-emerald-500", text: "text-emerald-700", dot: "bg-emerald-500" },
    upi: { bg: "bg-indigo-500", text: "text-indigo-700", dot: "bg-indigo-500" },
    card: { bg: "bg-sky-500", text: "text-sky-700", dot: "bg-sky-500" },
    credit: { bg: "bg-amber-500", text: "text-amber-700", dot: "bg-amber-500" },
    bank: { bg: "bg-violet-500", text: "text-violet-700", dot: "bg-violet-500" },
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-base">💳</span>
          <div>
            <h3 className="font-bold text-sm text-slate-900">Payment Collection Channels</h3>
            <p className="text-[11px] text-slate-400">Distribution of Cash, UPI, Card and Credit collections</p>
          </div>
        </div>
      </div>

      {methods.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400 italic">
          No payment breakdown records available.
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Segmented Progress Bar */}
          <div className="h-5 w-full bg-slate-100 rounded-xl overflow-hidden flex shadow-inner">
            {methods.map(([method, amount]) => {
              const pct = Math.max(1, (Number(amount) / total) * 100);
              const col = colorMap[method.toLowerCase()] || { bg: "bg-slate-500" };
              return (
                <div
                  key={method}
                  style={{ width: `${pct}%` }}
                  title={`${method.toUpperCase()}: ₹${amount} (${pct.toFixed(1)}%)`}
                  className={`${col.bg} transition-all duration-300 hover:opacity-90 relative group`}
                />
              );
            })}
          </div>

          {/* Legend Items */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            {methods.map(([method, amount]) => {
              const numAmt = Number(amount);
              const pct = ((numAmt / total) * 100).toFixed(1);
              const col = colorMap[method.toLowerCase()] || {
                bg: "bg-slate-500",
                text: "text-slate-700",
                dot: "bg-slate-500",
              };

              return (
                <div key={method} className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/60">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className={`w-2 h-2 rounded-full ${col.dot}`} />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 truncate">
                      {method}
                    </span>
                    <span className="text-[10.5px] font-bold text-slate-400 ml-auto">{pct}%</span>
                  </div>
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900 tabular">
                    ₹{numAmt.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────── */
/* 📊 INTERACTIVE GRAPH 3: PROFIT VS COGS COMPARATIVE GRAPH                  */
/* ───────────────────────────────────────────────────────────────────────── */
function ProfitComparisonChart({ summary }: { summary: any }) {
  const revenue = Number(summary?.revenue || 0);
  const cogs = Number(summary?.cogs || 0);
  const grossProfit = Number(summary?.grossProfit || 0);
  const marginPercent = Number(summary?.marginPercent || 0);

  const maxVal = Math.max(revenue, cogs + grossProfit, 1);
  const revPct = Math.min(100, (revenue / maxVal) * 100);
  const cogsPct = Math.min(100, (cogs / maxVal) * 100);
  const profitPct = Math.min(100, (grossProfit / maxVal) * 100);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-base">💰</span>
          <div>
            <h3 className="font-bold text-sm text-slate-900">Profit vs Product Cost Analysis</h3>
            <p className="text-[11px] text-slate-400">Comparison of Gross Sales Revenue against Product Cost (COGS)</p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
          {marginPercent.toFixed(1)}% Gross Margin
        </span>
      </div>

      <div className="space-y-3">
        {/* Revenue Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-bold text-slate-700">
            <span>Gross Revenue</span>
            <span>₹{revenue.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (100%)</span>
          </div>
          <div className="h-4 w-full bg-slate-100 rounded-lg overflow-hidden">
            <div
              style={{ width: `${revPct}%` }}
              className="h-full bg-blue-600 rounded-lg transition-all duration-500"
            />
          </div>
        </div>

        {/* Cost of Goods Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-bold text-slate-500">
            <span>Cost of Goods Sold (Purchase Cost)</span>
            <span>₹{cogs.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
          </div>
          <div className="h-4 w-full bg-slate-100 rounded-lg overflow-hidden">
            <div
              style={{ width: `${cogsPct}%` }}
              className="h-full bg-slate-400 rounded-lg transition-all duration-500"
            />
          </div>
        </div>

        {/* Gross Profit Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-bold text-emerald-700">
            <span>Gross Profit Retained</span>
            <span>₹{grossProfit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
          </div>
          <div className="h-4 w-full bg-slate-100 rounded-lg overflow-hidden">
            <div
              style={{ width: `${profitPct}%` }}
              className="h-full bg-emerald-500 rounded-lg transition-all duration-500"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────── */
/* 📊 INTERACTIVE GRAPH 4: INVENTORY STOCK DISTRIBUTION & HEALTH             */
/* ───────────────────────────────────────────────────────────────────────── */
function InventoryHealthChart({ summary, lines }: { summary: any; lines: any[] }) {
  const totalUnits = Number(summary?.totalUnits || 0);
  const lowStockCount = Number(summary?.lowStockCount || 0);
  const outOfStockCount = lines.filter((l) => Number(l.currentStock || 0) <= 0).length;
  const healthyCount = Math.max(0, lines.length - lowStockCount - outOfStockCount);

  const totalLines = Math.max(1, lines.length);
  const healthyPct = (healthyCount / totalLines) * 100;
  const lowPct = (lowStockCount / totalLines) * 100;
  const outPct = (outOfStockCount / totalLines) * 100;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-base">📦</span>
          <div>
            <h3 className="font-bold text-sm text-slate-900">Inventory Health & Stock Ratios</h3>
            <p className="text-[11px] text-slate-400">Distribution of active catalog items by stock availability</p>
          </div>
        </div>
        <span className="text-xs font-bold text-slate-500">
          {totalUnits} Total Units Across {lines.length} SKUs
        </span>
      </div>

      {/* Segmented Stock Ratio Bar */}
      <div className="h-4 w-full bg-slate-100 rounded-xl overflow-hidden flex shadow-inner">
        <div style={{ width: `${healthyPct}%` }} className="bg-emerald-500 transition-all duration-300" title={`Healthy Stock: ${healthyCount}`} />
        <div style={{ width: `${lowPct}%` }} className="bg-amber-500 transition-all duration-300" title={`Low Stock: ${lowStockCount}`} />
        <div style={{ width: `${outPct}%` }} className="bg-rose-500 transition-all duration-300" title={`Out of Stock: ${outOfStockCount}`} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100 text-center">
          <span className="text-[11px] font-bold text-emerald-800 uppercase block">In Stock</span>
          <span className="text-lg font-black text-emerald-700">{healthyCount}</span>
          <span className="text-[10px] text-emerald-600 block">{healthyPct.toFixed(0)}% of items</span>
        </div>

        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-100 text-center">
          <span className="text-[11px] font-bold text-amber-800 uppercase block">Low Stock</span>
          <span className="text-lg font-black text-amber-700">{lowStockCount}</span>
          <span className="text-[10px] text-amber-600 block">{lowPct.toFixed(0)}% of items</span>
        </div>

        <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100 text-center">
          <span className="text-[11px] font-bold text-rose-800 uppercase block">Out of Stock</span>
          <span className="text-lg font-black text-rose-700">{outOfStockCount}</span>
          <span className="text-[10px] text-rose-600 block">{outPct.toFixed(0)}% of items</span>
        </div>
      </div>
    </div>
  );
}
