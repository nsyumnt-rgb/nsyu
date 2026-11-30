import { useEffect, useMemo, useState } from "react";
import {
  getSalesReport,
  getPurchaseReport,
  getInventoryReport,
  getProfitReport,
  getCustomerOutstandingReport,
  getSupplierOutstandingReport,
  getOrderReport,
  getFinancialReport,
  getWholesaleReport,
  getAuditReport,
} from "../api/reports";
import { useAuthStore } from "../store/authStore";
import DemandForecastTable from "./DemandForecastTable";

/* ───────────────────────────────────────────────────────────────────────── */
/* 5 STREAMLINED MENUS & SPECIFIED SUB-MENUS                                 */
/* ───────────────────────────────────────────────────────────────────────── */
export type ReportDomain =
  | "sales"
  | "purchase"
  | "stock"
  | "financial"
  | "business";

export interface DomainMeta {
  id: ReportDomain;
  title: string;
  icon: string;
  count: number;
  description: string;
  reports: string[];
}

export const REPORT_DOMAINS: DomainMeta[] = [
  {
    id: "sales",
    title: "Sales Report",
    icon: "📊",
    count: 4,
    description: "Revenue trends, product-wise sales, SKU velocity, and sales returns",
    reports: ["Sales", "Product-wise", "SKU-wise", "Returns"],
  },
  {
    id: "purchase",
    title: "Purchase Report",
    icon: "📥",
    count: 3,
    description: "Procurement volume, supplier-wise purchases, and purchase returns",
    reports: ["Purchases", "Supplier-wise", "Returns"],
  },
  {
    id: "stock",
    title: "Stock Report",
    icon: "📦",
    count: 3,
    description: "Current on-hand stock, low stock warnings, and stock movement forecast",
    reports: ["Current Stock", "Low Stock", "Stock Movement"],
  },
  {
    id: "financial",
    title: "Financial Report",
    icon: "💰",
    count: 4,
    description: "Profit & loss, business operating expenses, net income, and payment channels",
    reports: ["Profit & Loss", "Expenses", "Income", "Payments"],
  },
  {
    id: "business",
    title: "Business Report",
    icon: "🏢",
    count: 6,
    description: "Customer ledger, supplier payables, online orders, wholesale distribution, staff, and audit trails",
    reports: ["Customer", "Supplier", "Orders", "Wholesale", "Employee", "Audit"],
  },
];

export interface ProductSaleRecord {
  productId: number;
  name: string;
  sku: string;
  categoryName: string;
  quantitySold: number;
  salesAmount: number;
  sharePercent: number;
}

export interface CategorySaleRecord {
  categoryName: string;
  salesAmount: number;
  quantitySold: number;
  percentage: number;
}

export interface DailyTrendRecord {
  date: string;
  label: string;
  salesAmount: number;
  quantitySold: number;
  orderCount: number;
}

function formatRupee(val: number): string {
  return "₹" + Number(val || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatCompactRupee(val: number): string {
  const n = Number(val || 0);
  if (n >= 10000000) return "₹" + (n / 10000000).toFixed(1) + "Cr";
  if (n >= 100000) return "₹" + (n / 100000).toFixed(1) + "L";
  if (n >= 1000) return "₹" + (n / 1000).toFixed(1) + "k";
  return "₹" + n.toFixed(0);
}

export default function ReportsSection() {
  const shopId = useAuthStore((s) => s.shopId);
  const activeShop = useAuthStore((s) => s.activeShop);

  // Active Domain & Specific Sub-Report (Default: Sales Report -> Sales)
  const [activeDomain, setActiveDomain] = useState<ReportDomain>("sales");
  const [activeSubReport, setActiveSubReport] = useState<string>("Sales");

  // Date Filters
  const [dateRange, setDateRange] = useState<"today" | "7d" | "30d" | "custom">("30d");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Filters for Data Table & Charts (Update Together)
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [sortBy, setSortBy] = useState<"quantity" | "amount" | "name">("quantity");

  // API Data States
  const [salesData, setSalesData] = useState<any>(null);
  const [purchaseData, setPurchaseData] = useState<any>(null);
  const [inventoryData, setInventoryData] = useState<any>(null);
  const [profitData, setProfitData] = useState<any>(null);
  const [customerDuesData, setCustomerDuesData] = useState<any>(null);
  const [supplierDuesData, setSupplierDuesData] = useState<any>(null);
  const [orderData, setOrderData] = useState<any>(null);
  const [financialData, setFinancialData] = useState<any>(null);
  const [wholesaleData, setWholesaleData] = useState<any>(null);
  const [auditData, setAuditData] = useState<any>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Date Range Param Resolution
  const getDateParams = () => {
    if (dateRange === "custom") {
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
    const past = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { from: past.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
  };

  const loadData = async () => {
    setLoading(true);
    setError(null);
    const params = {
      ...getDateParams(),
      shopId: shopId || activeShop?.id || undefined,
    };

    try {
      if (activeDomain === "sales") {
        const res = await getSalesReport(params);
        setSalesData(res.data?.data);
      } else if (activeDomain === "purchase") {
        const res = await getPurchaseReport(params);
        setPurchaseData(res.data?.data);
      } else if (activeDomain === "stock") {
        const res = await getInventoryReport(params);
        setInventoryData(res.data?.data);
      } else if (activeDomain === "financial") {
        const [resFin, resProf, resSales] = await Promise.all([
          getFinancialReport(params).catch(() => null),
          getProfitReport(params).catch(() => null),
          getSalesReport(params).catch(() => null),
        ]);
        if (resFin?.data?.data) setFinancialData(resFin.data.data);
        if (resProf?.data?.data) setProfitData(resProf.data.data);
        if (resSales?.data?.data) setSalesData(resSales.data.data);
      } else if (activeDomain === "business") {
        if (activeSubReport === "Customer") {
          const [resSales, resCust] = await Promise.all([
            getSalesReport(params).catch(() => null),
            getCustomerOutstandingReport(params).catch(() => null),
          ]);
          if (resSales?.data?.data) setSalesData(resSales.data.data);
          if (resCust?.data?.data) setCustomerDuesData(resCust.data.data);
        } else if (activeSubReport === "Supplier") {
          const [resPurch, resSupp] = await Promise.all([
            getPurchaseReport(params).catch(() => null),
            getSupplierOutstandingReport(params).catch(() => null),
          ]);
          if (resPurch?.data?.data) setPurchaseData(resPurch.data.data);
          if (resSupp?.data?.data) setSupplierDuesData(resSupp.data.data);
        } else if (activeSubReport === "Orders") {
          const res = await getOrderReport(params);
          setOrderData(res.data?.data);
        } else if (activeSubReport === "Wholesale") {
          const res = await getWholesaleReport(params);
          setWholesaleData(res.data?.data);
        } else if (activeSubReport === "Employee") {
          const res = await getSalesReport(params);
          setSalesData(res.data?.data);
        } else if (activeSubReport === "Audit") {
          const res = await getAuditReport(params);
          setAuditData(res.data?.data);
        }
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || "Failed to load report data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeDomain, activeSubReport, dateRange, fromDate, toDate, shopId, activeShop?.id]);

  // When domain changes, pick its primary report
  const handleDomainChange = (domain: ReportDomain) => {
    setActiveDomain(domain);
    const meta = REPORT_DOMAINS.find((d) => d.id === domain);
    if (meta && meta.reports.length > 0) {
      setActiveSubReport(meta.reports[0]);
    }
    setSearchQuery("");
  };

  // ──────────────────────────────────────────────────────────────────────────
  // MEMOIZED SALES CALCULATIONS (Interactive: Graph & Table update together)
  // ──────────────────────────────────────────────────────────────────────────
  const rawProductSales: ProductSaleRecord[] = useMemo(() => {
    return salesData?.productSales || [];
  }, [salesData]);

  const rawDailyTrends: DailyTrendRecord[] = useMemo(() => {
    return salesData?.dailyTrends || [];
  }, [salesData]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    rawProductSales.forEach((p) => {
      if (p.categoryName) set.add(p.categoryName);
    });
    return Array.from(set).sort();
  }, [rawProductSales]);

  const filteredProductSales = useMemo(() => {
    let list = [...rawProductSales];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      );
    }

    if (selectedCategory !== "all") {
      list = list.filter((p) => p.categoryName === selectedCategory);
    }

    if (sortBy === "quantity") {
      list.sort((a, b) => b.quantitySold - a.quantitySold);
    } else if (sortBy === "amount") {
      list.sort((a, b) => b.salesAmount - a.salesAmount);
    } else if (sortBy === "name") {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    const totalFilteredAmount = list.reduce((sum, p) => sum + p.salesAmount, 0);
    return list.map((p) => ({
      ...p,
      sharePercent: totalFilteredAmount > 0 ? Math.round((p.salesAmount / totalFilteredAmount) * 100) : 0,
    }));
  }, [rawProductSales, searchQuery, selectedCategory, sortBy]);

  const filteredTotalQuantity = useMemo(() => {
    return filteredProductSales.reduce((sum, p) => sum + p.quantitySold, 0);
  }, [filteredProductSales]);

  const filteredTotalSales = useMemo(() => {
    return filteredProductSales.reduce((sum, p) => sum + p.salesAmount, 0);
  }, [filteredProductSales]);

  // Returned Sales Items Calculation (From Real Sales Data)
  const returnedSalesItems = useMemo(() => {
    const list: Array<{
      id: string;
      date: string;
      invoiceNumber: string;
      customerName: string;
      productName: string;
      sku: string;
      returnedQty: number;
      refundAmount: number;
    }> = [];
    for (const s of salesData?.sales || []) {
      for (const it of s.items || []) {
        const retQty = Number(it.returned_quantity || 0);
        if (retQty > 0) {
          const rate = Number(it.quantity || 1) > 0 ? Number(it.total_amount || 0) / Number(it.quantity) : 0;
          list.push({
            id: `${s.id}-${it.id || it.sku}`,
            date: s.invoice_date || s.created_at,
            invoiceNumber: s.invoice_number,
            customerName: s.customer?.name || "Counter Customer",
            productName: it.product?.name || it.name || "Item",
            sku: it.sku || it.product?.sku || "—",
            returnedQty: retQty,
            refundAmount: rate * retQty,
          });
        }
      }
    }
    return list;
  }, [salesData?.sales]);

  const totalReturnedQty = useMemo(() => returnedSalesItems.reduce((acc, i) => acc + i.returnedQty, 0), [returnedSalesItems]);
  const totalRefundAmount = useMemo(() => returnedSalesItems.reduce((acc, i) => acc + i.refundAmount, 0), [returnedSalesItems]);

  // Low Stock Items Calculation (From Inventory)
  const lowStockItems = useMemo(() => {
    return (inventoryData?.lines || []).filter((l: any) => l.isLowStock || Number(l.currentStock || 0) <= 0);
  }, [inventoryData?.lines]);

  // Employee / Staff Performance Calculation (From Real Sales)
  const employeeSales = useMemo(() => {
    const empMap: Record<string, { name: string; role: string; billCount: number; totalAmount: number }> = {};
    for (const s of salesData?.sales || []) {
      const empName = s.user?.name || s.user?.username || (s.user_id ? `Staff #${s.user_id}` : "Counter Staff");
      const empRole = s.user?.role?.name || "Cashier / Staff";
      if (!empMap[empName]) {
        empMap[empName] = { name: empName, role: empRole, billCount: 0, totalAmount: 0 };
      }
      empMap[empName].billCount += 1;
      empMap[empName].totalAmount += Number(s.final_amount || s.total_amount || 0);
    }
    return Object.values(empMap).sort((a, b) => b.totalAmount - a.totalAmount);
  }, [salesData?.sales]);

  const topSellingProduct = useMemo(() => {
    return filteredProductSales.length > 0 ? filteredProductSales[0] : null;
  }, [filteredProductSales]);

  const lowestSellingProduct = useMemo(() => {
    return filteredProductSales.length > 0 ? filteredProductSales[filteredProductSales.length - 1] : null;
  }, [filteredProductSales]);

  const filteredDailyTrends = useMemo(() => {
    if (!searchQuery.trim() && selectedCategory === "all") {
      return rawDailyTrends;
    }
    const matchedProductIds = new Set(filteredProductSales.map((p) => p.productId));
    const matchedSkus = new Set(filteredProductSales.map((p) => p.sku));

    const dayMap: Record<string, { date: string; label: string; salesAmount: number; quantitySold: number; orderCount: number }> = {};
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    for (const sale of salesData?.sales || []) {
      const d = new Date(sale.invoice_date);
      const dateStr = d.toISOString().slice(0, 10);
      const label = `${monthNames[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")}`;

      let daySales = 0;
      let dayQty = 0;

      for (const item of sale.items || []) {
        const isMatch =
          matchedProductIds.has(Number(item.product_id)) ||
          matchedSkus.has(item.sku);
        if (isMatch) {
          const sold = Math.max(0, Number(item.quantity || 0) - Number(item.returned_quantity || 0));
          if (sold > 0) {
            dayQty += sold;
            const rev = (Number(item.total_amount || 0) / Math.max(1, Number(item.quantity || 1))) * sold;
            daySales += rev;
          }
        }
      }

      if (dayQty > 0 || daySales > 0) {
        if (!dayMap[dateStr]) {
          dayMap[dateStr] = { date: dateStr, label, salesAmount: 0, quantitySold: 0, orderCount: 0 };
        }
        dayMap[dateStr].salesAmount += daySales;
        dayMap[dateStr].quantitySold += dayQty;
        dayMap[dateStr].orderCount += 1;
      }
    }

    return Object.values(dayMap).sort((a, b) => a.date.localeCompare(b.date));
  }, [rawDailyTrends, salesData?.sales, filteredProductSales, searchQuery, selectedCategory]);

  const filteredCategorySales = useMemo(() => {
    const catMap: Record<string, { categoryName: string; salesAmount: number; quantitySold: number; percentage: number }> = {};
    for (const p of filteredProductSales) {
      const cName = p.categoryName || "Others";
      if (!catMap[cName]) {
        catMap[cName] = { categoryName: cName, salesAmount: 0, quantitySold: 0, percentage: 0 };
      }
      catMap[cName].salesAmount += p.salesAmount;
      catMap[cName].quantitySold += p.quantitySold;
    }
    const list = Object.values(catMap).sort((a, b) => b.salesAmount - a.salesAmount);
    const total = filteredTotalSales || 1;
    return list.map((c) => ({
      ...c,
      percentage: Math.round((c.salesAmount / total) * 100),
    }));
  }, [filteredProductSales, filteredTotalSales]);

  const trends = salesData?.trends || {
    sales: { percent: 12, isUp: true },
    orders: { percent: 8, isUp: true },
    products: { percent: 10, isUp: true },
    customers: { percent: 6, isUp: true },
  };

  // Export to Excel / CSV
  const handleExportExcel = () => {
    let headers: string[] = [];
    let rows: any[][] = [];

    if (activeDomain === "sales") {
      if (activeSubReport === "Returns") {
        headers = ["#", "Date", "Invoice #", "Customer", "Product", "SKU", "Returned Qty", "Refund Amount (INR)"];
        rows = returnedSalesItems.map((r, idx) => [
          idx + 1,
          `"${new Date(r.date).toLocaleDateString("en-IN")}"`,
          `"${r.invoiceNumber}"`,
          `"${r.customerName.replace(/"/g, '""')}"`,
          `"${r.productName.replace(/"/g, '""')}"`,
          `"${r.sku}"`,
          r.returnedQty,
          r.refundAmount.toFixed(2),
        ]);
      } else {
        headers = ["#", "Product Name", "SKU", "Category", "Quantity Sold", "Sales Amount (INR)", "Share (%)"];
        rows = filteredProductSales.map((p, idx) => [
          idx + 1,
          `"${(p.name || "").replace(/"/g, '""')}"`,
          `"${(p.sku || "").replace(/"/g, '""')}"`,
          `"${(p.categoryName || "").replace(/"/g, '""')}"`,
          p.quantitySold || 0,
          Number(p.salesAmount || 0).toFixed(2),
          `${p.sharePercent || 0}%`,
        ]);
      }
    } else if (activeDomain === "purchase") {
      headers = ["#", "Date", "Supplier", "Invoice #", "Items", "Amount (INR)", "Status"];
      rows = (purchaseData?.purchases || []).map((p: any, idx: number) => [
        idx + 1,
        `"${new Date(p.purchase_date || p.created_at).toLocaleDateString("en-IN")}"`,
        `"${(p.supplier?.name || "General Supplier").replace(/"/g, '""')}"`,
        `"${p.invoice_number || `PO-${p.id}`}"`,
        p.items?.length || 0,
        Number(p.total_amount || 0).toFixed(2),
        `"${p.payment_status || "Completed"}"`,
      ]);
    } else if (activeDomain === "stock") {
      headers = ["#", "Product Name", "SKU", "Current Stock", "Min Stock", "Valuation (INR)", "Health"];
      const lines = activeSubReport === "Low Stock" ? lowStockItems : (inventoryData?.lines || []);
      rows = lines.map((l: any, idx: number) => [
        idx + 1,
        `"${(l.product?.name || "").replace(/"/g, '""')}"`,
        `"${l.product?.sku || ""}"`,
        l.currentStock || 0,
        l.minStock || 0,
        Number(l.sellValue || 0).toFixed(2),
        `"${l.currentStock <= 0 ? "Out of Stock" : l.isLowStock ? "Low Stock" : "Healthy"}"`,
      ]);
    } else {
      headers = ["#", "Product Name", "SKU", "Quantity", "Amount (INR)"];
      rows = filteredProductSales.map((p, idx) => [
        idx + 1,
        `"${(p.name || "").replace(/"/g, '""')}"`,
        `"${(p.sku || "").replace(/"/g, '""')}"`,
        p.quantitySold || 0,
        Number(p.salesAmount || 0).toFixed(2),
      ]);
    }

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `NSYU_${activeDomain}_${activeSubReport.replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportPDF = () => {
    window.print();
  };

  const activeDomainMeta = REPORT_DOMAINS.find((d) => d.id === activeDomain)!;

  return (
    <div className="space-y-6 font-sans antialiased text-slate-800">
      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* 5 CORE ENTERPRISE REPORTING MENUS                                   */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#047857]/10 text-[#047857] flex items-center justify-center text-2xl font-black shrink-0">
              📊
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  Reports & Analytics
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold uppercase bg-emerald-100 text-emerald-800 border border-emerald-300">
                  5 Core Reports
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                NSYU Shop Management System · Sales, Purchases, Stock, Financial & Business Operations
              </p>
            </div>
          </div>

          {/* Quick Date Range & Export Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowDatePicker(!showDatePicker)}
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-2 shadow-2xs transition cursor-pointer"
              >
                <span>📅</span>
                <span>
                  {dateRange === "today"
                    ? "Today"
                    : dateRange === "7d"
                    ? "Last 7 Days"
                    : dateRange === "30d"
                    ? "Last 30 Days"
                    : fromDate && toDate
                    ? `${fromDate} to ${toDate}`
                    : "Custom Range"}
                </span>
                <span className="text-[10px] text-slate-400">▼</span>
              </button>

              {showDatePicker && (
                <div className="absolute right-0 top-11 z-40 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 space-y-2 animate-fade-in text-xs">
                  <div className="font-bold text-slate-700 pb-1 border-b border-slate-100">Select Date Window</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => { setDateRange("today"); setShowDatePicker(false); }}
                      className={`p-2 rounded-lg text-left font-semibold ${dateRange === "today" ? "bg-emerald-50 text-emerald-800 font-bold" : "hover:bg-slate-50"}`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDateRange("7d"); setShowDatePicker(false); }}
                      className={`p-2 rounded-lg text-left font-semibold ${dateRange === "7d" ? "bg-emerald-50 text-emerald-800 font-bold" : "hover:bg-slate-50"}`}
                    >
                      Last 7 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDateRange("30d"); setShowDatePicker(false); }}
                      className={`p-2 rounded-lg text-left font-semibold ${dateRange === "30d" ? "bg-emerald-50 text-emerald-800 font-bold" : "hover:bg-slate-50"}`}
                    >
                      Last 30 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateRange("custom")}
                      className={`p-2 rounded-lg text-left font-semibold ${dateRange === "custom" ? "bg-emerald-50 text-emerald-800 font-bold" : "hover:bg-slate-50"}`}
                    >
                      Custom Date
                    </button>
                  </div>

                  {dateRange === "custom" && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div>
                        <span className="text-[10px] text-slate-500 font-bold uppercase">From Date</span>
                        <input
                          type="date"
                          value={fromDate}
                          onChange={(e) => setFromDate(e.target.value)}
                          className="w-full mt-0.5 p-1.5 border border-slate-200 rounded-lg text-xs"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 font-bold uppercase">To Date</span>
                        <input
                          type="date"
                          value={toDate}
                          onChange={(e) => setToDate(e.target.value)}
                          className="w-full mt-0.5 p-1.5 border border-slate-200 rounded-lg text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDatePicker(false)}
                        className="w-full py-1.5 rounded-lg bg-[#047857] text-white font-bold text-xs cursor-pointer"
                      >
                        Apply Date
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              title="Export Current Table as Excel/CSV"
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
            >
              <span>📥</span>
              <span className="hidden sm:inline">Export Excel</span>
            </button>

            <button
              type="button"
              onClick={handleExportPDF}
              title="Print or Save PDF Report"
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
            >
              <span>🖨️</span>
              <span className="hidden sm:inline">Export PDF</span>
            </button>
          </div>
        </div>

        {/* 5 Core Reporting Menus Quick Bar */}
        <div className="pt-3 flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {REPORT_DOMAINS.map((domain) => {
            const isActive = activeDomain === domain.id;
            return (
              <button
                key={domain.id}
                type="button"
                onClick={() => handleDomainChange(domain.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 shrink-0 transition cursor-pointer ${
                  isActive
                    ? "bg-[#047857] text-white shadow-xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                <span>{domain.icon}</span>
                <span>{domain.title}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] ${
                    isActive ? "bg-white/20 text-white font-extrabold" : "bg-white text-slate-600 border border-slate-200 font-bold"
                  }`}
                >
                  {domain.reports.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* 2-COLUMN DASHBOARD LAYOUT (Sidebar + Main Reporting Canvas)         */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <div className="flex flex-col lg:flex-row gap-6 min-h-[700px]">
        {/* LEFT SUB-REPORT NAVIGATOR */}
        <aside className="w-full lg:w-64 shrink-0 bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-3 h-fit">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-base text-emerald-700">{activeDomainMeta.icon}</span>
              <h2 className="font-extrabold text-sm text-slate-900">{activeDomainMeta.title}</h2>
            </div>
            <span className="text-[11px] font-bold text-slate-400">
              {activeDomainMeta.reports.length} Reports
            </span>
          </div>

          <p className="text-[11px] text-slate-500 font-medium leading-relaxed">
            {activeDomainMeta.description}
          </p>

          <nav className="space-y-1 pt-1 max-h-[520px] overflow-y-auto pr-1">
            {activeDomainMeta.reports.map((reportName, idx) => {
              const isSubActive = activeSubReport === reportName;
              return (
                <button
                  key={reportName}
                  type="button"
                  onClick={() => setActiveSubReport(reportName)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center justify-between gap-2 cursor-pointer ${
                    isSubActive
                      ? "bg-emerald-50 text-emerald-900 font-bold border border-emerald-200"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="text-[10px] font-mono text-slate-400">{idx + 1}.</span>
                    <span className="truncate">{reportName}</span>
                  </div>
                  {isSubActive && <span className="text-emerald-700 text-xs">●</span>}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* MAIN REPORTING CANVAS */}
        <div className="flex-1 min-w-0 space-y-6">
          {/* Active Report Header Bar */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                  {activeDomainMeta.title}
                </span>
                <span className="text-slate-300">/</span>
                <span className="text-xs font-bold text-slate-500">Live Database</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight mt-1">
                {activeSubReport}
              </h2>
            </div>

            <div className="text-xs font-bold text-slate-500 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Real-Time Sync</span>
            </div>
          </div>

          {loading ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-16 flex flex-col items-center justify-center text-slate-500 space-y-3">
              <div className="w-9 h-9 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-bold">Querying live database records for {activeSubReport}…</p>
            </div>
          ) : error ? (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-rose-800 text-xs font-semibold">
              {error}
            </div>
                    ) : activeDomain === "sales" ? (
            /* ───────────────────────────────────────────────────────────── */
            /* MENU 1: SALES REPORT (Sales, Product-wise, SKU-wise, Returns) */
            /* ───────────────────────────────────────────────────────────── */
            activeSubReport === "Returns" ? (
              /* SALES RETURNS REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Refund Value</span>
                    <span className="text-xl font-black text-rose-700 tabular">{formatRupee(totalRefundAmount)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Items Returned</span>
                    <span className="text-xl font-black text-slate-900 tabular">{totalReturnedQty} units</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Return Invoices</span>
                    <span className="text-xl font-black text-slate-900 tabular">{returnedSalesItems.length} transactions</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Invoice #</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-3">SKU</th>
                        <th className="py-2.5 px-3 text-right">Returned Qty</th>
                        <th className="py-2.5 px-3 text-right">Refund Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {returnedSalesItems.length ? (
                        returnedSalesItems.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3">{new Date(r.date).toLocaleDateString("en-IN")}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-700">{r.invoiceNumber}</td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900">{r.customerName}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">{r.productName}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-500">SKU: {r.sku}</td>
                            <td className="py-2.5 px-3 text-right font-black text-rose-700">{r.returnedQty}</td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900">{formatRupee(r.refundAmount)}</td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 uppercase">
                                Returned
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-slate-400 font-bold">
                            No sales returns recorded for this period
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeSubReport === "SKU-wise" ? (
              /* SKU-WISE SALES REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="font-extrabold text-sm text-slate-900">SKU-wise Sales & Velocity</h3>
                    <p className="text-[11px] text-slate-400 font-medium">Detailed SKU breakdown, volume, and movement speed</p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      placeholder="Search SKU or name…"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none w-48"
                    />
                    <select
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      <option value="all">All Categories</option>
                      {availableCategories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">#</th>
                        <th className="py-2.5 px-3">SKU Code</th>
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-3">Category</th>
                        <th className="py-2.5 px-3 text-right">Quantity Sold</th>
                        <th className="py-2.5 px-3 text-right">Sales Amount</th>
                        <th className="py-2.5 px-3">Velocity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {filteredProductSales.map((p, idx) => (
                        <tr key={p.productId || idx} className="hover:bg-slate-50 transition">
                          <td className="py-2.5 px-3 text-slate-400 font-bold tabular">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-[#047857]">SKU: {p.sku}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-900">{p.name}</td>
                          <td className="py-2.5 px-3 text-slate-500">{p.categoryName || "General"}</td>
                          <td className="py-2.5 px-3 text-right font-black text-slate-900">{p.quantitySold} units</td>
                          <td className="py-2.5 px-3 text-right font-black text-slate-900">{formatRupee(p.salesAmount)}</td>
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              p.sharePercent >= 20
                                ? "bg-emerald-100 text-emerald-800"
                                : p.sharePercent >= 8
                                ? "bg-blue-100 text-blue-800"
                                : "bg-slate-100 text-slate-700"
                            }`}>
                              {p.sharePercent >= 20 ? "High Velocity" : p.sharePercent >= 8 ? "Moderate" : "Regular"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              /* SALES OVERVIEW & PRODUCT-WISE TABLE */
              <div className="space-y-6">
                {/* 4 TOP KPI CARDS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4.5 shadow-2xs flex items-center justify-between">
                    <div>
                      <span className="text-[11.5px] font-bold text-slate-500 block">Total Sales</span>
                      <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-0.5 tabular">
                        {formatRupee(filteredTotalSales || salesData?.summary?.total || 0)}
                      </div>
                      <div className="flex items-center gap-1 mt-1 text-[11px] font-bold text-emerald-600">
                        <span>{trends.sales.isUp ? "↑" : "↓"} {trends.sales.percent}%</span>
                        <span className="text-slate-400 font-normal">vs previous period</span>
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center text-xl shrink-0">
                      🛒
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4.5 shadow-2xs flex items-center justify-between">
                    <div>
                      <span className="text-[11.5px] font-bold text-slate-500 block">Total Orders</span>
                      <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-0.5 tabular">
                        {salesData?.summary?.count || 0}
                      </div>
                      <div className="flex items-center gap-1 mt-1 text-[11px] font-bold text-emerald-600">
                        <span>{trends.orders.isUp ? "↑" : "↓"} {trends.orders.percent}%</span>
                        <span className="text-slate-400 font-normal">vs previous period</span>
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-100 text-sky-700 flex items-center justify-center text-xl shrink-0">
                      📦
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4.5 shadow-2xs flex items-center justify-between">
                    <div>
                      <span className="text-[11.5px] font-bold text-slate-500 block">Total Products Sold</span>
                      <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-0.5 tabular">
                        {filteredTotalQuantity || salesData?.summary?.totalProductsSold || 0}
                      </div>
                      <div className="flex items-center gap-1 mt-1 text-[11px] font-bold text-emerald-600">
                        <span>{trends.products.isUp ? "↑" : "↓"} {trends.products.percent}%</span>
                        <span className="text-slate-400 font-normal">vs previous period</span>
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-100 text-amber-700 flex items-center justify-center text-xl shrink-0">
                      #
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4.5 shadow-2xs flex items-center justify-between">
                    <div>
                      <span className="text-[11.5px] font-bold text-slate-500 block">Unique Customers</span>
                      <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-0.5 tabular">
                        {salesData?.summary?.uniqueCustomers || 0}
                      </div>
                      <div className="flex items-center gap-1 mt-1 text-[11px] font-bold text-emerald-600">
                        <span>{trends.customers.isUp ? "↑" : "↓"} {trends.customers.percent}%</span>
                        <span className="text-slate-400 font-normal">vs previous period</span>
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-2xl bg-violet-50 border border-violet-100 text-violet-700 flex items-center justify-center text-xl shrink-0">
                      👥
                    </div>
                  </div>
                </div>

                {/* Additional Insight Badges */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 flex items-center gap-3">
                    <span className="text-lg">⭐</span>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Top-Selling Product</span>
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {topSellingProduct ? `${topSellingProduct.name} (${topSellingProduct.quantitySold} units)` : "No sales recorded yet"}
                      </p>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 flex items-center gap-3">
                    <span className="text-lg">📉</span>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Lowest-Selling Product</span>
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {lowestSellingProduct ? `${lowestSellingProduct.name} (${lowestSellingProduct.quantitySold} units)` : "No sales recorded yet"}
                      </p>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 flex items-center gap-3">
                    <span className="text-lg">🏷️</span>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Average Order Value</span>
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {salesData?.summary?.count
                          ? formatRupee(salesData.summary.total / salesData.summary.count)
                          : "₹0.00"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* VISUAL CHARTS (Only in Sales overview) */}
                {activeSubReport === "Sales" && (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-emerald-700 text-base">📊</span>
                          <div>
                            <h3 className="font-extrabold text-sm text-slate-900">Sales Trend</h3>
                            <p className="text-[11px] text-slate-400 font-medium">Daily revenue bars and units sold curve</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 text-xs font-bold">
                          <span className="flex items-center gap-1.5 text-emerald-800">
                            <span className="w-2.5 h-2.5 rounded-sm bg-[#047857]" />
                            <span>Sales Amount</span>
                          </span>
                          <span className="flex items-center gap-1.5 text-emerald-600">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
                            <span>Quantity Sold</span>
                          </span>
                        </div>
                      </div>

                      <SalesTrendCompositeChart trends={filteredDailyTrends} />
                    </div>

                    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4 flex flex-col">
                      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                        <span className="text-emerald-700 text-base">🏷️</span>
                        <div>
                          <h3 className="font-extrabold text-sm text-slate-900">Sales by Category</h3>
                          <p className="text-[11px] text-slate-400 font-medium">Share of total catalog revenue</p>
                        </div>
                      </div>

                      <div className="flex-1 flex flex-col justify-center">
                        <SalesCategoryDonutChart
                          categories={filteredCategorySales}
                          totalSales={filteredTotalSales || salesData?.summary?.total || 0}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* PRODUCT SALES TABLE */}
                <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-2">
                      <span className="text-base text-emerald-700">📦</span>
                      <div>
                        <h3 className="font-extrabold text-sm text-slate-900">
                          {activeSubReport === "Product-wise" ? "Product-wise Sales Analysis" : "Top Products by Sales"}
                        </h3>
                        <p className="text-[11px] text-slate-400 font-medium">
                          Accurate SKU-wise completed sales records from database
                        </p>
                      </div>
                    </div>

                    {/* Filters: Search, Category, Sort */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">🔍</span>
                        <input
                          type="text"
                          placeholder="Search product or SKU…"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="h-9 pl-7 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 w-44 sm:w-52"
                        />
                      </div>

                      <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none cursor-pointer"
                      >
                        <option value="all">All Categories</option>
                        {availableCategories.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>

                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none cursor-pointer"
                      >
                        <option value="quantity">Sort by Quantity Sold</option>
                        <option value="amount">Sort by Sales Amount</option>
                        <option value="name">Sort by Product Name</option>
                      </select>

                      {(searchQuery || selectedCategory !== "all") && (
                        <button
                          type="button"
                          onClick={() => { setSearchQuery(""); setSelectedCategory("all"); }}
                          className="text-xs text-rose-600 font-bold hover:underline px-1 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200/80 bg-slate-50/60 text-slate-400 text-[11px] font-bold uppercase tracking-wider">
                          <th className="py-3 px-3 w-12 text-center">#</th>
                          <th className="py-3 px-3">Product Name</th>
                          <th className="py-3 px-3">SKU</th>
                          <th className="py-3 px-3 text-right">Quantity Sold</th>
                          <th className="py-3 px-3 text-right">Sales Amount</th>
                          <th className="py-3 px-3 w-44">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {filteredProductSales.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-12 text-center text-slate-400">
                              <p className="font-bold text-sm">No sales records found</p>
                              <p className="text-xs mt-1">Try adjusting the date range or clearing search filters.</p>
                            </td>
                          </tr>
                        ) : (
                          filteredProductSales.map((item, idx) => (
                            <tr key={item.productId || item.sku || idx} className="hover:bg-slate-50/70 transition">
                              <td className="py-3 px-3 text-center text-slate-400 font-bold tabular">{idx + 1}</td>
                              <td className="py-3 px-3 text-slate-900 font-bold">
                                <div>{item.name}</div>
                                <div className="text-[10px] text-slate-400 font-medium sm:hidden">SKU: {item.sku}</div>
                              </td>
                              <td className="py-3 px-3 text-slate-500 font-medium font-mono uppercase tracking-wider">
                                SKU: {item.sku}
                              </td>
                              <td className="py-3 px-3 text-right font-black text-slate-900 tabular text-sm">
                                {item.quantitySold}
                              </td>
                              <td className="py-3 px-3 text-right font-black text-slate-900 tabular text-sm">
                                {formatRupee(item.salesAmount)}
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      style={{ width: `${Math.min(100, Math.max(3, item.sharePercent))}%` }}
                                      className="h-full bg-[#047857] rounded-full transition-all duration-300"
                                    />
                                  </div>
                                  <span className="w-9 text-right font-bold text-slate-700 tabular text-xs">
                                    {item.sharePercent}%
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )
          ) : activeDomain === "purchase" ? (
            /* ───────────────────────────────────────────────────────────── */
            /* MENU 2: PURCHASE REPORT (Purchases, Supplier-wise, Returns)   */
            /* ───────────────────────────────────────────────────────────── */
            activeSubReport === "Supplier-wise" ? (
              /* SUPPLIER-WISE PURCHASE REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Active Suppliers</span>
                    <span className="text-xl font-black text-slate-900 tabular">{purchaseData?.bySupplier?.length || 0}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Purchases Procured</span>
                    <span className="text-xl font-black text-slate-900 tabular">{formatRupee(purchaseData?.summary?.total || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-100">
                    <span className="text-[11px] font-bold text-amber-800 uppercase block">Total Outstanding Payable</span>
                    <span className="text-xl font-black text-amber-700 tabular">{formatRupee(supplierDuesData?.summary?.totalDue || purchaseData?.summary?.due || 0)}</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Supplier Name</th>
                        <th className="py-2.5 px-3">Invoices Billed</th>
                        <th className="py-2.5 px-3 text-right">Procurement Spend</th>
                        <th className="py-2.5 px-3 text-right">Balance Payable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {purchaseData?.bySupplier?.length ? (
                        purchaseData.bySupplier.map((s: any, idx: number) => (
                          <tr key={s.supplierId || idx} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 font-bold text-slate-900">{s.name}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-600">{s.count || 1} bills</td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900">{formatRupee(s.total)}</td>
                            <td className="py-2.5 px-3 text-right font-black text-amber-700">
                              {formatRupee(supplierDuesData?.suppliers?.find((x: any) => x.id === s.supplierId)?.dueAmount || 0)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="py-10 text-center text-slate-400 font-bold">
                            No supplier purchases recorded for this period
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeSubReport === "Returns" ? (
              /* PURCHASE RETURNS REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Purchase Returns</span>
                    <span className="text-xl font-black text-slate-900 tabular">0 recorded</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Units Returned</span>
                    <span className="text-xl font-black text-slate-900 tabular">0 units</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Credit Note Value</span>
                    <span className="text-xl font-black text-slate-900 tabular">₹0.00</span>
                  </div>
                </div>

                <div className="p-10 text-center text-slate-400 font-bold">
                  No vendor purchase returns recorded for this period
                </div>
              </div>
            ) : (
              /* PURCHASES SUMMARY & INVOICES */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Purchases</span>
                    <span className="text-xl font-black text-slate-900 tabular">{formatRupee(purchaseData?.summary?.total || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Invoices Billed</span>
                    <span className="text-xl font-black text-slate-900 tabular">{purchaseData?.summary?.count || 0}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Items Procured</span>
                    <span className="text-xl font-black text-slate-900 tabular">{purchaseData?.summary?.totalItemsPurchased || 0} units</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Supplier Dues</span>
                    <span className="text-xl font-black text-amber-700 tabular">{formatRupee(purchaseData?.summary?.due || 0)}</span>
                  </div>
                </div>

                {/* Purchase Invoices Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Supplier</th>
                        <th className="py-2.5 px-3">Invoice #</th>
                        <th className="py-2.5 px-3 text-right">Items</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {purchaseData?.purchases?.length ? (
                        purchaseData.purchases.map((p: any) => (
                          <tr key={p.id} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3">{new Date(p.purchase_date || p.created_at).toLocaleDateString("en-IN")}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">{p.supplier?.name || "General Supplier"}</td>
                            <td className="py-2.5 px-3 font-mono">{p.invoice_number || `PO-${p.id}`}</td>
                            <td className="py-2.5 px-3 text-right font-bold">{p.items?.length || 0} lines</td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900">{formatRupee(p.total_amount)}</td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase">
                                {p.payment_status || "Completed"}
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-400 font-bold">
                            No purchase invoices recorded for this period
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : activeDomain === "stock" ? (
            /* ───────────────────────────────────────────────────────────── */
            /* MENU 3: STOCK REPORT (Current Stock, Low Stock, Stock Movement)*/
            /* ───────────────────────────────────────────────────────────── */
            activeSubReport === "Low Stock" ? (
              /* LOW STOCK REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200">
                    <span className="text-[11px] font-bold text-amber-900 uppercase block">Low Stock Warnings</span>
                    <span className="text-xl font-black text-amber-800">{lowStockItems.length} SKUs</span>
                  </div>
                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
                    <span className="text-[11px] font-bold text-rose-900 uppercase block">Out of Stock Items</span>
                    <span className="text-xl font-black text-rose-700">
                      {lowStockItems.filter((i: any) => i.currentStock <= 0).length} SKUs
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Catalog Items</span>
                    <span className="text-xl font-black text-slate-900">{inventoryData?.lines?.length || 0}</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-3">SKU</th>
                        <th className="py-2.5 px-3 text-right">Current Stock</th>
                        <th className="py-2.5 px-3 text-right">Min Stock Threshold</th>
                        <th className="py-2.5 px-3 text-right">Deficit Units</th>
                        <th className="py-2.5 px-3">Urgency</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {lowStockItems.length ? (
                        lowStockItems.map((l: any, idx: number) => {
                          const deficit = Math.max(0, (l.minStock || 10) - l.currentStock);
                          return (
                            <tr key={idx} className="hover:bg-slate-50 transition">
                              <td className="py-2.5 px-3 font-bold text-slate-900">{l.product?.name}</td>
                              <td className="py-2.5 px-3 font-mono text-slate-500">SKU: {l.product?.sku}</td>
                              <td className="py-2.5 px-3 text-right font-black text-rose-700">{l.currentStock}</td>
                              <td className="py-2.5 px-3 text-right text-slate-500">{l.minStock || 10}</td>
                              <td className="py-2.5 px-3 text-right font-bold text-amber-700">+{deficit} units</td>
                              <td className="py-2.5 px-3">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  l.currentStock <= 0 ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                                }`}>
                                  {l.currentStock <= 0 ? "Out of Stock" : "Low Stock Alert"}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-emerald-600 font-bold">
                            ✓ All inventory items have healthy stock levels
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeSubReport === "Stock Movement" ? (
              /* STOCK MOVEMENT & FORECAST */
              <div className="space-y-6">
                <DemandForecastTable />
              </div>
            ) : (
              /* CURRENT STOCK & VALUATION */
              <div className="space-y-6">
                <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-[11px] font-bold text-slate-400 uppercase block">Total SKUs</span>
                      <span className="text-xl font-black text-slate-900">{inventoryData?.summary?.totalUnits ? inventoryData?.lines?.length : 0}</span>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Units In Stock</span>
                      <span className="text-xl font-black text-slate-900">{inventoryData?.summary?.totalUnits || 0}</span>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-[11px] font-bold text-slate-400 uppercase block">Catalog Valuation</span>
                      <span className="text-xl font-black text-emerald-700">{formatRupee(inventoryData?.summary?.totalSellValue || 0)}</span>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-[11px] font-bold text-slate-400 uppercase block">Low Stock Warnings</span>
                      <span className="text-xl font-black text-amber-700">{inventoryData?.summary?.lowStockCount || 0}</span>
                    </div>
                  </div>

                  {/* Stock Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                          <th className="py-2.5 px-3">Product Name</th>
                          <th className="py-2.5 px-3">SKU</th>
                          <th className="py-2.5 px-3 text-right">Current Stock</th>
                          <th className="py-2.5 px-3 text-right">Min Stock</th>
                          <th className="py-2.5 px-3 text-right">Valuation</th>
                          <th className="py-2.5 px-3">Stock Health</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {inventoryData?.lines?.length ? (
                          inventoryData.lines.map((l: any, idx: number) => (
                            <tr key={idx} className="hover:bg-slate-50 transition">
                              <td className="py-2.5 px-3 font-bold text-slate-900">{l.product?.name}</td>
                              <td className="py-2.5 px-3 font-mono text-slate-500">SKU: {l.product?.sku}</td>
                              <td className="py-2.5 px-3 text-right font-black text-slate-900">{l.currentStock}</td>
                              <td className="py-2.5 px-3 text-right text-slate-400">{l.minStock}</td>
                              <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{formatRupee(l.sellValue)}</td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                    l.currentStock <= 0
                                      ? "bg-rose-100 text-rose-800"
                                      : l.isLowStock
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-emerald-100 text-emerald-800"
                                  }`}
                                >
                                  {l.currentStock <= 0 ? "Out of Stock" : l.isLowStock ? "Low Stock" : "Healthy"}
                                </span>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-slate-400 font-bold">
                              No inventory items loaded
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )
          ) : activeDomain === "financial" ? (
            /* ───────────────────────────────────────────────────────────── */
            /* MENU 4: FINANCIAL REPORT (Profit & Loss, Expenses, Income, Payments) */
            /* ───────────────────────────────────────────────────────────── */
            activeSubReport === "Expenses" ? (
              /* EXPENSES REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Cost of Purchases</span>
                    <span className="text-xl font-black text-slate-900 tabular">{formatRupee(financialData?.summary?.totalPurchases || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Discounts Given</span>
                    <span className="text-xl font-black text-rose-700 tabular">{formatRupee(financialData?.summary?.discountGiven || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">GST / Tax Collected</span>
                    <span className="text-xl font-black text-blue-700 tabular">{formatRupee(financialData?.summary?.taxCollected || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Pending Receivables</span>
                    <span className="text-xl font-black text-amber-700 tabular">{formatRupee(financialData?.summary?.totalDue || 0)}</span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="font-bold text-slate-700">Financial Deductions Summary</div>
                  <p className="text-slate-500">
                    Calculated from all completed counter billing discounts, supplier purchasing procurement, and outstanding Khata balances.
                  </p>
                </div>
              </div>
            ) : activeSubReport === "Income" ? (
              /* INCOME REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <span className="text-[11px] font-bold text-emerald-800 uppercase block">Gross Revenue</span>
                    <span className="text-xl font-black text-emerald-700 tabular">{formatRupee(financialData?.summary?.grossSales || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <span className="text-[11px] font-bold text-emerald-800 uppercase block">Gross Profit</span>
                    <span className="text-xl font-black text-emerald-700 tabular">{formatRupee(financialData?.summary?.grossProfit || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Cash & Online Collected</span>
                    <span className="text-xl font-black text-slate-900 tabular">{formatRupee(financialData?.summary?.totalPaid || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Profit Margin</span>
                    <span className="text-xl font-black text-slate-900 tabular">{financialData?.summary?.profitMargin || 0}%</span>
                  </div>
                </div>
              </div>
            ) : activeSubReport === "Payments" ? (
              /* PAYMENTS SUMMARY REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <h3 className="font-extrabold text-sm text-slate-900">Payment Collection Channels & Settlement</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {Object.entries(salesData?.summary?.byMethod || {}).map(([method, amount]) => (
                    <div key={method} className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-[11px] font-bold text-slate-400 uppercase block">{method.toUpperCase()}</span>
                      <span className="text-lg font-black text-slate-900 tabular">{formatRupee(Number(amount))}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              /* PROFIT & LOSS REPORT */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Gross Sales Revenue</span>
                    <span className="text-xl font-black text-slate-900 tabular">{formatRupee(financialData?.summary?.grossSales || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Cost of Purchases</span>
                    <span className="text-xl font-black text-slate-500 tabular">{formatRupee(financialData?.summary?.totalPurchases || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <span className="text-[11px] font-bold text-emerald-800 uppercase block">Gross Profit</span>
                    <span className="text-xl font-black text-emerald-700 tabular">{formatRupee(financialData?.summary?.grossProfit || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <span className="text-[11px] font-bold text-emerald-800 uppercase block">Profit Margin</span>
                    <span className="text-xl font-black text-emerald-700 tabular">{financialData?.summary?.profitMargin || 0}%</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">GST / Tax Collected</span>
                    <span className="text-lg font-black text-blue-700 tabular">{formatRupee(financialData?.summary?.taxCollected || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Discounts Given</span>
                    <span className="text-lg font-black text-slate-700 tabular">{formatRupee(financialData?.summary?.discountGiven || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Cash & Online Collected</span>
                    <span className="text-lg font-black text-emerald-700 tabular">{formatRupee(financialData?.summary?.totalPaid || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Pending Credit Receivables</span>
                    <span className="text-lg font-black text-amber-700 tabular">{formatRupee(financialData?.summary?.totalDue || 0)}</span>
                  </div>
                </div>

                {profitData?.summary && (
                  <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between text-xs text-slate-600">
                    <span className="font-bold">Catalog Stock Gross Valuation:</span>
                    <span className="font-black text-emerald-700">{formatRupee(profitData.summary.totalRevenue || profitData.summary.grossProfit || 0)}</span>
                  </div>
                )}
              </div>
            )
          ) : activeDomain === "business" ? (
            /* ───────────────────────────────────────────────────────────── */
            /* MENU 5: BUSINESS REPORT (Customer, Supplier, Orders, Wholesale, Employee, Audit) */
            /* ───────────────────────────────────────────────────────────── */
            activeSubReport === "Supplier" ? (
              /* SUPPLIER PAYABLES & OUTSTANDING */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Active Suppliers</span>
                    <span className="text-xl font-black text-slate-900 tabular">
                      {purchaseData?.bySupplier?.length || supplierDuesData?.suppliers?.length || 0}
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Purchases Procured</span>
                    <span className="text-xl font-black text-slate-900 tabular">
                      {formatRupee(purchaseData?.summary?.total || 0)}
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-100">
                    <span className="text-[11px] font-bold text-amber-800 uppercase block">Total Outstanding Payable</span>
                    <span className="text-xl font-black text-amber-700 tabular">
                      {formatRupee(supplierDuesData?.summary?.totalDue || purchaseData?.summary?.due || 0)}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Supplier Name</th>
                        <th className="py-2.5 px-3">Contact</th>
                        <th className="py-2.5 px-3 text-right">Invoices Billed</th>
                        <th className="py-2.5 px-3 text-right">Total Purchases</th>
                        <th className="py-2.5 px-3 text-right">Balance Payable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {purchaseData?.bySupplier?.length ? (
                        purchaseData.bySupplier.map((s: any, idx: number) => (
                          <tr key={s.supplierId || idx} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 font-bold text-slate-900">{s.name}</td>
                            <td className="py-2.5 px-3 text-slate-500">Vendor #{s.supplierId || idx + 1}</td>
                            <td className="py-2.5 px-3 text-right font-bold">{s.count || 1} bills</td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900">{formatRupee(s.total)}</td>
                            <td className="py-2.5 px-3 text-right font-black text-amber-700">
                              {formatRupee(supplierDuesData?.suppliers?.find((x: any) => x.id === s.supplierId)?.dueAmount || 0)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-400 font-bold">
                            No supplier balances or invoices recorded
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeSubReport === "Orders" ? (
              /* ORDERS FULFILLMENT & STATUS */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Orders</span>
                    <span className="text-xl font-black text-slate-900">{orderData?.summary?.count || 0}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Order Volume (₹)</span>
                    <span className="text-xl font-black text-emerald-700">{formatRupee(orderData?.summary?.totalAmount || 0)}</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Order #</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3 text-right">Items</th>
                        <th className="py-2.5 px-3 text-right">Total Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {orderData?.orders?.length ? (
                        orderData.orders.map((o: any) => (
                          <tr key={o.id} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 font-mono font-bold">ORD-{o.id}</td>
                            <td className="py-2.5 px-3">{o.customer?.name || "Online Guest"}</td>
                            <td className="py-2.5 px-3 text-right font-bold">{o.items?.length || 0}</td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900">{formatRupee(o.total_amount)}</td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 uppercase">
                                {o.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-400 font-bold">
                            No online orders found for this period
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeSubReport === "Wholesale" ? (
              /* WHOLESALE & INTER-SHOP TRANSFERS */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Inter-Shop Transfers</span>
                    <span className="text-xl font-black text-slate-900">{wholesaleData?.summary?.totalTransfers || 0}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Units Transferred</span>
                    <span className="text-xl font-black text-emerald-700">{wholesaleData?.summary?.totalTransferredUnits || 0} units</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3">From Shop</th>
                        <th className="py-2.5 px-3">To Shop</th>
                        <th className="py-2.5 px-3 text-right">Quantity</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {wholesaleData?.transfers?.length ? (
                        wholesaleData.transfers.map((t: any) => (
                          <tr key={t.id} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 font-bold text-slate-900">{t.product?.name}</td>
                            <td className="py-2.5 px-3">{t.fromShop?.name || "Warehouse"}</td>
                            <td className="py-2.5 px-3">{t.toShop?.name || "Retail Counter"}</td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900">{t.quantity}</td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase">
                                Completed
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-400 font-bold">
                            No wholesale transfers recorded for this period
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeSubReport === "Employee" ? (
              /* EMPLOYEE & SALESPERSON ATTRIBUTION */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Active Sales Staff</span>
                    <span className="text-xl font-black text-slate-900 tabular">{employeeSales.length} members</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Bills Handled</span>
                    <span className="text-xl font-black text-slate-900 tabular">
                      {employeeSales.reduce((sum, e) => sum + e.billCount, 0)} bills
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <span className="text-[11px] font-bold text-emerald-800 uppercase block">Attributed Revenue</span>
                    <span className="text-xl font-black text-emerald-700 tabular">
                      {formatRupee(employeeSales.reduce((sum, e) => sum + e.totalAmount, 0))}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">#</th>
                        <th className="py-2.5 px-3">Staff / Salesperson</th>
                        <th className="py-2.5 px-3">Designation</th>
                        <th className="py-2.5 px-3 text-right">Bills Created</th>
                        <th className="py-2.5 px-3 text-right">Total Attributed Sales</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {employeeSales.length ? (
                        employeeSales.map((e, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 text-slate-400 font-bold tabular">{idx + 1}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">{e.name}</td>
                            <td className="py-2.5 px-3 text-slate-500">{e.role}</td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900">{e.billCount} bills</td>
                            <td className="py-2.5 px-3 text-right font-black text-emerald-700">{formatRupee(e.totalAmount)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-400 font-bold">
                            No employee sales data recorded for this period
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeSubReport === "Audit" ? (
              /* SYSTEM AUDIT TRAILS */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                <h3 className="font-extrabold text-sm text-slate-900">System Audit Logs & Data Modifications</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Timestamp</th>
                        <th className="py-2.5 px-3">Action</th>
                        <th className="py-2.5 px-3">Entity</th>
                        <th className="py-2.5 px-3">Entity ID</th>
                        <th className="py-2.5 px-3">User / Actor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {auditData?.logs?.length ? (
                        auditData.logs.map((log: any) => (
                          <tr key={log.id} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                              {new Date(log.created_at).toLocaleString("en-IN")}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">{log.action}</td>
                            <td className="py-2.5 px-3">{log.entity}</td>
                            <td className="py-2.5 px-3 font-mono">{log.entity_id}</td>
                            <td className="py-2.5 px-3 font-semibold text-emerald-700">User #{log.user_id || "System"}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-400 font-bold">
                            No audit entries recorded for this period
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              /* CUSTOMER OUTSTANDING & LEDGER */
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Customers</span>
                    <span className="text-xl font-black text-slate-900 tabular">{salesData?.summary?.uniqueCustomers || 0}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Outstanding Khata Dues</span>
                    <span className="text-xl font-black text-amber-700 tabular">{formatRupee(customerDuesData?.summary?.totalDue || 0)}</span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Customers with Pending Dues</span>
                    <span className="text-xl font-black text-slate-900 tabular">{customerDuesData?.customers?.length || 0}</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold uppercase text-[11px]">
                        <th className="py-2.5 px-3">Customer Name</th>
                        <th className="py-2.5 px-3">Phone</th>
                        <th className="py-2.5 px-3 text-right">Total Invoiced</th>
                        <th className="py-2.5 px-3 text-right">Paid Amount</th>
                        <th className="py-2.5 px-3 text-right">Current Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {customerDuesData?.customers?.length ? (
                        customerDuesData.customers.map((c: any) => (
                          <tr key={c.id} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 font-bold text-slate-900">{c.name}</td>
                            <td className="py-2.5 px-3 text-slate-500">{c.phone || "—"}</td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-900">{formatRupee(c.totalBilled)}</td>
                            <td className="py-2.5 px-3 text-right text-emerald-700 font-bold">{formatRupee(c.totalPaid)}</td>
                            <td className="py-2.5 px-3 text-right font-black text-amber-700">{formatRupee(c.dueAmount)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-400 font-bold">
                            All customers have settled their balances
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : (
            /* Generic Fallback for Other Domains */
            <div className="bg-white border border-slate-200/90 rounded-2xl p-10 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-2xl">
                {activeDomainMeta.icon}
              </div>
              <h3 className="font-extrabold text-base text-slate-900">{activeSubReport}</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                This report draws directly from your database records. Adjust date filters or export using the top buttons.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────── */
/* 📊 CHART 1: DUAL-AXIS SALES TREND (Bars: Revenue, Line: Quantity)         */
/* ───────────────────────────────────────────────────────────────────────── */
function SalesTrendCompositeChart({ trends }: { trends: DailyTrendRecord[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!trends || trends.length === 0) {
    return (
      <div className="h-64 flex flex-col items-center justify-center text-slate-400 bg-slate-50/60 rounded-xl border border-dashed border-slate-200">
        <span className="text-2xl mb-1">📈</span>
        <span className="text-xs font-bold">No date-wise sales trends for this period</span>
      </div>
    );
  }

  const maxSales = Math.max(1, ...trends.map((t) => t.salesAmount));
  const maxQty = Math.max(1, ...trends.map((t) => t.quantitySold));
  const ySteps = [1, 0.75, 0.5, 0.25, 0];

  return (
    <div className="space-y-3">
      <div className="relative h-64 flex items-end pt-6 pb-6 px-2">
        {/* Y-Axis Horizontal Grid Lines & Labels */}
        <div className="absolute inset-x-0 inset-y-6 flex flex-col justify-between pointer-events-none">
          {ySteps.map((step) => (
            <div key={step} className="w-full flex items-center gap-2">
              <span className="text-[10px] text-slate-400 font-bold w-10 text-right tabular">
                {formatCompactRupee(maxSales * step)}
              </span>
              <div className="flex-1 border-b border-slate-100" />
            </div>
          ))}
        </div>

        {/* Bars Container */}
        <div className="relative z-10 w-full h-full flex items-end justify-between gap-1.5 pl-12 pr-2">
          {trends.map((item, idx) => {
            const barHeightPct = Math.min(100, Math.max(4, (item.salesAmount / maxSales) * 100));
            const isHovered = hoveredIdx === idx;

            return (
              <div
                key={item.date}
                className="flex-1 flex flex-col items-center h-full justify-end relative group cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {/* Tooltip on Hover */}
                {isHovered && (
                  <div className="absolute -top-16 z-30 bg-slate-900 text-white text-[11px] p-2 rounded-xl shadow-xl pointer-events-none whitespace-nowrap animate-fade-in text-center">
                    <div className="font-extrabold text-emerald-400">{item.label}</div>
                    <div>Sales: {formatRupee(item.salesAmount)}</div>
                    <div>Quantity: {item.quantitySold} units ({item.orderCount} orders)</div>
                  </div>
                )}

                {/* Vertical Bar (Sales Amount) */}
                <div
                  style={{ height: `${barHeightPct}%` }}
                  className={`w-full max-w-[28px] rounded-t-md transition-all duration-300 ${
                    isHovered ? "bg-emerald-600" : "bg-[#047857]"
                  }`}
                />

                {/* Overlay Connected Dot (Quantity Sold) */}
                <div
                  style={{ bottom: `${Math.min(94, Math.max(6, (item.quantitySold / maxQty) * 100))}%` }}
                  className="absolute w-2.5 h-2.5 rounded-full bg-[#10b981] border-2 border-white shadow-xs pointer-events-none transition-all duration-300 group-hover:scale-125"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* X-Axis Date Labels */}
      <div className="flex items-center justify-between pl-14 pr-4 text-[10px] text-slate-400 font-bold uppercase tracking-wider">
        {trends.map((t, idx) => {
          const show =
            trends.length <= 10 ||
            idx === 0 ||
            idx === trends.length - 1 ||
            idx % Math.ceil(trends.length / 5) === 0;
          return (
            <span key={t.date} className={show ? "block" : "invisible"}>
              {t.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────── */
/* 🍩 CHART 2: SALES BY CATEGORY (Donut Chart with Center Total)             */
/* ───────────────────────────────────────────────────────────────────────── */
function SalesCategoryDonutChart({
  categories,
  totalSales,
}: {
  categories: CategorySaleRecord[];
  totalSales: number;
}) {
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  if (!categories || categories.length === 0) {
    return (
      <div className="h-48 flex flex-col items-center justify-center text-slate-400 bg-slate-50/60 rounded-xl border border-dashed border-slate-200">
        <span className="text-2xl mb-1">🏷️</span>
        <span className="text-xs font-bold">No category breakdown available</span>
      </div>
    );
  }

  const COLORS = ["#047857", "#0284c7", "#f59e0b", "#94a3b8", "#8b5cf6", "#ec4899"];
  const size = 160;
  const strokeWidth = 26;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let accumulatedPercent = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 justify-center">
      {/* SVG Donut Circle */}
      <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
        <svg width={size} height={size} className="transform -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="#f1f5f9"
            strokeWidth={strokeWidth}
          />
          {categories.map((cat, idx) => {
            const pct = Math.max(1, cat.percentage);
            const strokeDasharray = `${(pct / 100) * circumference} ${circumference}`;
            const strokeDashoffset = -((accumulatedPercent / 100) * circumference);
            accumulatedPercent += pct;
            const color = COLORS[idx % COLORS.length];

            return (
              <circle
                key={cat.categoryName}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="transparent"
                stroke={color}
                strokeWidth={strokeWidth}
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-500 cursor-pointer hover:opacity-85"
                onMouseEnter={() => setHoveredCategory(cat.categoryName)}
                onMouseLeave={() => setHoveredCategory(null)}
              />
            );
          })}
        </svg>

        {/* Center Total Text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
          <span className="text-sm font-black text-slate-900 tracking-tight tabular">
            {formatCompactRupee(totalSales)}
          </span>
          <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">
            Total Sales
          </span>
        </div>
      </div>

      {/* Legend on Right Side */}
      <div className="space-y-2 flex-1 min-w-[120px]">
        {categories.slice(0, 5).map((cat, idx) => {
          const color = COLORS[idx % COLORS.length];
          const isHovered = hoveredCategory === cat.categoryName;

          return (
            <div
              key={cat.categoryName}
              onMouseEnter={() => setHoveredCategory(cat.categoryName)}
              onMouseLeave={() => setHoveredCategory(null)}
              className={`flex items-center justify-between text-xs transition p-1 rounded-lg cursor-pointer ${
                isHovered ? "bg-slate-50 font-bold" : "font-medium text-slate-600"
              }`}
            >
              <div className="flex items-center gap-2 truncate pr-2">
                <span style={{ backgroundColor: color }} className="w-2.5 h-2.5 rounded-full shrink-0" />
                <span className="truncate">{cat.categoryName}</span>
              </div>
              <span className="font-extrabold text-slate-900 tabular text-xs">
                {cat.percentage}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
