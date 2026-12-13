import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listProducts } from "../api/products";
import { useProductAutoRefresh } from "../hooks/useProductAutoRefresh";
import LastRefreshed from "../components/LastRefreshed";
import { isPosVisible } from "../utils/productVisibility";
import { listSales, downloadInvoicePdf, sendSaleEmail } from "../api/sales";
import { apiErrorMessage, resolveAssetUrl } from "../api/client";
import { usePosStore } from "../store/posStore";
import { EmptyState, Icon, IconButton, SearchInput, Segmented } from "../components/ui";
import { useAuthStore } from "../store/authStore";
import RequireModule from "../components/RequireModule";
import ProductItemIcon from "../components/ProductItemIcon";
import ViewProductItemModal from "../components/ViewProductItemModal";
import type { Product, Sale } from "../types";
import Cart from "./Cart";
import ReceivePaymentModal from "../components/ReceivePaymentModal";
import CashRegisterModal from "../components/CashRegisterModal";
import { ToastNotification, type ToastProps } from "../components/AnimatedFeedback";
import { getOfflineQueue, syncOfflineSalesQueue, type OfflineSaleItem } from "../utils/offlineBillingQueue";

/**
 * The POS Cart & Checkout, shown in place of the billing screen inside the
 * normal app layout, so the top bar, sidebar and mobile menu stay available.
 */
function CartPanel({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    window.scrollTo({ top: 0 });
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Negative margins cancel <main>'s padding so the cart fills the content area edge to edge.
  return (
    <section
      aria-label="Cart and checkout"
      className="-mx-3 -mt-4 sm:-mx-6 sm:-mt-6 lg:-mx-8 -mb-24 md:-mb-8 min-h-[calc(100dvh-4rem)] flex flex-col bg-slate-50 animate-fade-in"
    >
      <Cart onClose={onClose} />
    </section>
  );
}

function BillingInner() {
  const [searchParams, setSearchParams] = useSearchParams();
  const cartOpen = searchParams.get("cart") === "1";
  const openCart = () => setSearchParams({ cart: "1" });
  const closeCart = useCallback(() => setSearchParams({}, { replace: true }), [setSearchParams]);
  const shopId = useAuthStore((s) => s.shopId);
  const activeShop = useAuthStore((s) => s.activeShop);

  const [products, setProducts] = useState<Product[]>([]);
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [payingSale, setPayingSale] = useState<Sale | null>(null);
  const [cashClosingOpen, setCashClosingOpen] = useState(false);
  const [viewModalProduct, setViewModalProduct] = useState<Product | null>(null);
  const [editingQtyId, setEditingQtyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // POS Store State
  const posItems = usePosStore((st) => st.items);
  const posCount = usePosStore((st) => st.count);
  const addItem = usePosStore((st) => st.addItem);
  const setItems = usePosStore((st) => st.setItems);

  const cartTotal = useMemo(
    () => posItems.reduce((sum, i) => sum + i.quantity * Number(i.unitPrice || 0), 0),
    [posItems]
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [subcategory, setSubcategory] = useState("all");
  const searchRef = useRef<HTMLInputElement>(null);

  // Price Source: Selling Price (Counter) vs Live Price (Online)
  const [priceSource, setPriceSource] = useState<"selling" | "live">(() => {
    try {
      return (localStorage.getItem("nsyu_billing_price_source") as "selling" | "live") || "selling";
    } catch {
      return "selling";
    }
  });

  // Recent bills filter & search
  const [billListTab, setBillListTab] = useState<"all" | "paid" | "pending" | "cancelled">("all");
  const [billSearch, setBillSearch] = useState("");

  // Offline Billing Queue State (Feature 184)
  const [offlineQueue, setOfflineQueue] = useState<OfflineSaleItem[]>(getOfflineQueue);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      const queue = getOfflineQueue();
      if (queue.length > 0) {
        setSyncingOffline(true);
        const res = await syncOfflineSalesQueue();
        setSyncingOffline(false);
        setOfflineQueue(getOfflineQueue());
        if (res.synced > 0) {
          loadData();
          setToast({
            type: "success",
            title: "Offline Bills Synchronized",
            subtitle: `Successfully synchronized ${res.synced} offline bill(s) with the server!`,
          });
        }
      }
    };
    const handleOffline = () => setIsOnline(false);
    const handleQueueChange = () => setOfflineQueue(getOfflineQueue());

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("nsyu-offline-queue-changed", handleQueueChange);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("nsyu-offline-queue-changed", handleQueueChange);
    };
  }, []);

  const handleManualSync = async () => {
    if (syncingOffline) return;
    setSyncingOffline(true);
    const res = await syncOfflineSalesQueue();
    setSyncingOffline(false);
    setOfflineQueue(getOfflineQueue());
    if (res.synced > 0) {
      loadData();
      setToast({
        type: "success",
        title: "Offline Bills Synchronized",
        subtitle: `Successfully synced ${res.synced} bill(s).`,
      });
    } else if (res.failed > 0) {
      setToast({
        type: "error",
        title: "Sync Failed",
        subtitle: res.errors.join("; ") || "Could not sync bills",
      });
    }
  };

  // Toast feedback
  const [toast, setToast] = useState<{
    type: ToastProps["type"];
    title: string;
    subtitle?: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  function loadData() {
    setLoading(true);
    const targetShopId = shopId || activeShop?.id;
    const cacheKey = `nsyu_pos_cached_products_${targetShopId || "default"}`;

    Promise.all([
      listProducts({ shopId: targetShopId || undefined } as any),
      listSales({ limit: 15, shopId: targetShopId || undefined }),
    ])
      .then(([p, s]) => {
        // POS billing only offers products whose SHOW is BOTH or POS.
        const visible = (p.data.data ?? []).filter(isPosVisible);
        setProducts(visible);
        productRefresh.markRefreshed();
        try {
          localStorage.setItem(cacheKey, JSON.stringify(visible));
        } catch {}
        setRecentSales(s.data.data ?? []);
      })
      .catch((err) => {
        // Offline / Weak Network Fallback: Load products from local cache
        try {
          const cached = localStorage.getItem(cacheKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setProducts(parsed);
              setToast({
                type: "info",
                title: "Offline Mode Active",
                subtitle: `Loaded ${parsed.length} cached product(s) for counter billing.`,
              });
            }
          }
        } catch {}
        console.warn("Could not fetch latest products over network; offline cache engaged", err);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadData();
  }, [shopId, activeShop?.id]);

  // Quietly fetch the latest product details on the shop's refresh timer
  // (Settings → Shop → Product Auto-Refresh). The cart is not touched.
  const productRefresh = useProductAutoRefresh(() => {
    const targetShopId = shopId || activeShop?.id;
    listProducts({ shopId: targetShopId || undefined } as any)
      .then((p) => {
        const visible = (p.data.data ?? []).filter(isPosVisible);
        setProducts(visible);
        productRefresh.markRefreshed();
        try {
          localStorage.setItem(`nsyu_pos_cached_products_${targetShopId || "default"}`, JSON.stringify(visible));
        } catch {}
      })
      .catch(() => {
        /* keep the current list */
      });
  });

  function handlePriceSourceChange(newMode: "selling" | "live") {
    setPriceSource(newMode);
    try {
      localStorage.setItem("nsyu_billing_price_source", newMode);
    } catch {}

    if (posItems.length > 0) {
      const updated = posItems.map((item) => {
        const targetRate =
          newMode === "live" && item.product.live_price && Number(item.product.live_price) > 0
            ? Number(item.product.live_price)
            : Number(item.product.selling_price || 0);
        return { ...item, unitPrice: targetRate };
      });
      setItems(updated);
      setToast({
        type: "info",
        title: `Billing Rate: ${newMode === "live" ? "Live Price (Online)" : "Selling Price (Counter)"}`,
        subtitle: `Updated cart item rates to ${newMode === "live" ? "online live prices" : "store counter selling prices"}.`,
      });
    }
  }

  function getStock(p: Product): number {
    if (!p) return 0;
    // 1. Direct current_stock from backend
    if (typeof (p as any).current_stock === "number") {
      return (p as any).current_stock;
    }
    // 2. Check stocks array matching current shop
    const stocks = p.stocks || [];
    if (stocks.length > 0) {
      const targetId = shopId || activeShop?.id;
      if (targetId) {
        const match = stocks.find((st: any) => Number(st.shop_id) === Number(targetId));
        if (match && match.current_stock !== undefined && match.current_stock !== null) {
          return Number(match.current_stock);
        }
      }
      return Number(stocks[0]?.current_stock || 0);
    }
    return 0;
  }

  /** Sets a product's cart quantity exactly (0 removes it). Respects stock. */
  function setCartQty(p: Product, qty: number) {
    const stock = getStock(p);
    if (!Number.isFinite(qty) || qty < 0 || !Number.isInteger(qty)) {
      setToast({ type: "error", title: "Enter a valid quantity", subtitle: "Use a whole number of 1 or more." });
      return false;
    }
    if (stock > 0 && qty > stock) {
      setToast({ type: "error", title: `Only ${stock} in stock`, subtitle: `${p.name} has ${stock} available.` });
      return false;
    }
    if (qty === 0) usePosStore.getState().removeItem(p.id);
    else if (qtyInCart(p.id) > 0) usePosStore.getState().updateQuantity(p.id, qty);
    else addToCart(p, qty);
    return true;
  }

  function addToCart(p: Product, qty = 1) {
    const stock = getStock(p);
    const already = qtyInCart(p.id);
    if (stock > 0 && already + qty > stock) {
      setToast({ type: "error", title: `Only ${stock} in stock`, subtitle: `${p.name}: ${already} already in the cart.` });
      return;
    }
    const rate =
      priceSource === "live" && p.live_price && Number(p.live_price) > 0
        ? Number(p.live_price)
        : Number(p.selling_price || 0);

    addItem(p, qty, rate);
    setToast({
      type: "success",
      title: `Added "${p.name}" to Cart`,
      subtitle: `Rate: ₹${rate.toFixed(2)} (${priceSource === "live" && p.live_price ? "Live Online Price" : "Selling Price"})`,
      actionLabel: "View Cart & Bill",
      onAction: openCart,
    });
  }

  async function emailPdf(id: number, customerEmail?: string | null) {
    let emailToSend = (customerEmail || "").trim();
    if (!emailToSend) {
      const prompted = window.prompt("Enter customer email address to send invoice:", "");
      if (!prompted) return;
      emailToSend = prompted.trim();
    }
    try {
      const res = await sendSaleEmail(id, emailToSend);
      setToast({
        type: "success",
        title: "Bill Emailed",
        subtitle: res.data.message || `Invoice with PDF sent to ${emailToSend}`,
      });
    } catch (err: any) {
      setToast({
        type: "error",
        title: "Email Failed",
        subtitle: apiErrorMessage(err, "Could not send email."),
      });
    }
  }

  async function downloadPdf(id: number, num: string) {
    try {
      const res = await downloadInvoicePdf(id);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `Invoice_${num}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setToast({
        type: "error",
        title: "Download Failed",
        subtitle: apiErrorMessage(err, "Could not generate invoice PDF."),
      });
    }
  }

  const categories = Array.from(
    new Set(products.map((p) => p.category?.name).filter(Boolean) as string[])
  ).sort((a, b) => a.localeCompare(b));

  const subcategories = Array.from(
    new Set(
      products
        .filter((p) => category === "all" || p.category?.name === category)
        .map((p) => p.subcategory?.name)
        .filter(Boolean) as string[]
    )
  ).sort((a, b) => a.localeCompare(b));

  const q = searchQuery.trim().toLowerCase();
  const filteredProducts = products.filter((p) => {
    if (category !== "all" && p.category?.name !== category) return false;
    if (subcategory !== "all" && p.subcategory?.name !== subcategory) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      String(p.barcode || "").toLowerCase().includes(q) ||
      String(p.brand || "").toLowerCase().includes(q) ||
      String(p.category?.name || "").toLowerCase().includes(q) ||
      String(p.subcategory?.name || "").toLowerCase().includes(q) ||
      String(p.category_attributes?.company || "").toLowerCase().includes(q) ||
      String(p.category_attributes?.model || "").toLowerCase().includes(q) ||
      String(p.category_attributes?.box || "").toLowerCase().includes(q) ||
      String(p.category_attributes?.rack || "").toLowerCase().includes(q)
    );
  });

  const qtyInCart = (id: number) => posItems.find((c) => c.product.id === id)?.quantity || 0;

  /** Barcode scanners type the code and press Enter: add the exact match straight to cart. */
  function handleSearchEnter() {
    const code = searchQuery.trim().toLowerCase();
    if (!code) return;
    const exact = products.find(
      (p) => String(p.barcode || "").toLowerCase() === code || p.sku.toLowerCase() === code
    );
    const pick = exact || (filteredProducts.length === 1 ? filteredProducts[0] : null);
    if (pick) {
      addToCart(pick);
      setSearchQuery("");
    } else {
      setToast({
        type: "warning",
        title: "No exact match",
        subtitle: `Nothing has barcode or SKU “${searchQuery.trim()}”.`,
      });
    }
  }

  // Filter recent bills by tab & search query
  /** Bills with money still owed (not cancelled, not EMI-managed). */
  const billDue = (s: Sale) =>
    s.status === "cancelled" || s.status === "paid" || (s as any).is_emi ? 0 : Math.max(0, Number(s.due_amount) || 0);

  const filteredRecentBills = recentSales.filter((s) => {
    if (billListTab === "paid" && s.status !== "paid") return false;
    if (billListTab === "pending" && s.status !== "partially_paid" && s.status !== "unpaid") return false;
    if (billListTab === "cancelled" && s.status !== "cancelled") return false;
    if (billSearch.trim()) {
      const bq = billSearch.toLowerCase();
      if (!s.invoice_number.toLowerCase().includes(bq) && !(s.customer?.name || "").toLowerCase().includes(bq)) {
        return false;
      }
    }
    return true;
  });

  if (cartOpen) return <CartPanel onClose={closeCart} />;

  return (
    <div className="space-y-6 pb-24 lg:pb-12 max-w-7xl mx-auto">
      {/* Offline POS Notification & Auto-Sync Banner (Feature 184) */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div
          className={`p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-semibold shadow-xs ${
            !isOnline
              ? "bg-rose-50 border border-rose-200 text-rose-800"
              : "bg-amber-50 border border-amber-200 text-amber-900"
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="text-xl">{!isOnline ? "⚡📶" : "🔄"}</span>
            <div>
              <div className="font-bold text-sm">
                {!isOnline
                  ? "Network Offline — Billing continues in local queue mode."
                  : "Offline Bills Pending Cloud Sync"}
              </div>
              <div className="text-[11.5px] opacity-80 mt-0.5">
                {offlineQueue.length > 0
                  ? `${offlineQueue.length} bill(s) stored locally on this terminal. Cash and counter billing operate smoothly.`
                  : "All current bills are synced."}
              </div>
            </div>
          </div>
          {isOnline && offlineQueue.length > 0 && (
            <button
              type="button"
              disabled={syncingOffline}
              onClick={handleManualSync}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold transition shadow-2xs shrink-0 self-start sm:self-auto disabled:opacity-50"
            >
              {syncingOffline ? "Synchronizing…" : `Sync ${offlineQueue.length} Bill${offlineQueue.length > 1 ? "s" : ""} Now 🔄`}
            </button>
          )}
        </div>
      )}

      {/* Top Banner: Staged Cart Notification & Quick Checkout */}
      {posCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold text-base shadow-2xs">
              <Icon name="cart" className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm sm:text-base font-extrabold text-navy-900 flex items-center gap-2">
                <span>{posCount} {posCount === 1 ? "Unit" : "Units"} in Cart</span>
                <span className="text-emerald-800 font-mono">· ₹{cartTotal.toFixed(2)}</span>
              </div>
              <p className="text-xs text-slate-500">
                Products staged and ready for bill creation, discount, payment & invoicing
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openCart}
            className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-2"
          >
            <span>Go to Cart & Create Bill</span>
            <Icon name="arrowRight" className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Toolbar & Rate Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 p-3.5 rounded-2xl shadow-2xs">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-bold text-slate-700">Billing Rate Mode:</span>
          <div className="inline-flex items-center p-0.5 rounded-xl bg-white border border-slate-200">
            <button
              type="button"
              onClick={() => handlePriceSourceChange("selling")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                priceSource === "selling"
                  ? "bg-emerald-700 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Selling Price (Counter)
            </button>
            <button
              type="button"
              onClick={() => handlePriceSourceChange("live")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                priceSource === "live"
                  ? "bg-emerald-700 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Live Price (Online)
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {priceSource === "live" ? (
            <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100/80 px-2.5 py-1 rounded-lg border border-emerald-300">
              ⚡ Active: Billing using Online Live Prices
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-slate-500">
              Standard Shop Counter Rate
            </span>
          )}
          <button
            type="button"
            onClick={() => setCashClosingOpen(true)}
            className="px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold transition shadow-2xs flex items-center gap-1.5"
            title="Reconcile daily cash register & shift summary"
          >
            <span>💰</span>
            <span>Cash Closing</span>
          </button>

          <button
            type="button"
            onClick={openCart}
            className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition shadow-2xs flex items-center gap-1.5"
          >
            <Icon name="cart" className="w-3.5 h-3.5 text-slate-500" />
            <span>View Cart ({posCount})</span>
          </button>
        </div>
      </div>

      <div className="-mb-2 flex justify-end">
        <LastRefreshed at={productRefresh.lastRefreshed} minutes={productRefresh.minutes} />
      </div>

      {/* Search, Category & Add Product Toolbar */}
      <div className="card p-3 sm:p-4 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            <Icon name="search" className="w-[18px] h-[18px]" />
          </span>
          <input
            ref={searchRef}
            type="text"
            placeholder="Search product name, SKU or barcode (Press Enter to quick add)..."
            className="input h-12 pl-11 text-[14px]"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSearchEnter();
              }
            }}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setSubcategory("all");
            }}
            className="input h-12 flex-1 lg:w-52 lg:flex-none font-semibold text-navy-900"
            aria-label="Category"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          {subcategories.length > 0 && (
            <select
              value={subcategory}
              onChange={(e) => setSubcategory(e.target.value)}
              className="input h-12 flex-1 lg:w-48 lg:flex-none font-semibold text-indigo-900"
              aria-label="Subcategory"
            >
              <option value="all">All Subcategories</option>
              {subcategories.map((sc) => (
                <option key={sc} value={sc}>{sc}</option>
              ))}
            </select>
          )}
          <Link to="/app/products?add=1" className="btn-primary h-12 px-5 text-[14px] shrink-0">
            <Icon name="plus" className="w-5 h-5" /> <span className="hidden sm:inline">Add Product</span>
          </Link>
        </div>
      </div>

      {/* Horizontal Scrollable Category Bar (Mobile-first app navigation) */}
      <div className="w-full flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
        <button
          type="button"
          onClick={() => {
            setCategory("all");
            setSubcategory("all");
          }}
          className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
            category === "all"
              ? "bg-[#064E3B] text-white shadow-xs"
              : "bg-white text-slate-700 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          All Items ({products.length})
        </button>
        {categories.map((cat) => {
          const count = products.filter((p) => p.category?.name === cat).length;
          const isActive = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setCategory(cat);
                setSubcategory("all");
              }}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                isActive
                  ? "bg-[#064E3B] text-white shadow-xs"
                  : "bg-white text-slate-700 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <span>{cat}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500 font-semibold"}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Subcategory Pills when subcategories exist */}
      {subcategories.length > 0 && (
        <div className="w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <span className="text-[11px] font-bold text-slate-400 shrink-0 mr-1">Subcategory:</span>
          <button
            type="button"
            onClick={() => setSubcategory("all")}
            className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
              subcategory === "all"
                ? "bg-indigo-700 text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            All
          </button>
          {subcategories.map((sc) => {
            const count = products.filter(
              (p) => (category === "all" || p.category?.name === category) && p.subcategory?.name === sc
            ).length;
            const isActive = subcategory === sc;
            return (
              <button
                key={sc}
                type="button"
                onClick={() => setSubcategory(sc)}
                className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold transition-all flex items-center gap-1 ${
                  isActive
                    ? "bg-indigo-700 text-white shadow-xs"
                    : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
                }`}
              >
                <span>{sc}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Product Grid (Catalog-style Cards) */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 sm:gap-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-[290px] rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="box"
            title={products.length === 0 ? "No products yet" : "No products match"}
            text={products.length === 0 ? "Add products to start billing." : "Try another name, SKU, barcode or category."}
            action={
              products.length === 0 ? (
                <Link to="/app/products?add=1" className="btn-primary btn-sm">
                  <Icon name="plus" className="w-3.5 h-3.5" /> Add Product
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setCategory("all");
                    setSubcategory("all");
                  }}
                  className="btn-secondary btn-sm"
                >
                  Clear search
                </button>
              )
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 sm:gap-4">
          {filteredProducts.map((p) => {
            const stock = getStock(p);
            const inCart = qtyInCart(p.id);
            const img = resolveAssetUrl((p.images?.find((i) => i.is_primary) || p.images?.[0])?.url);
            const price = priceSource === "live" && p.live_price && Number(p.live_price) > 0
              ? Number(p.live_price)
              : Number(p.selling_price || 0);
            const mrp = Number(p.mrp || 0);
            const off = mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0;

            return (
              <div
                key={p.id}
                className={`group relative flex flex-col h-full bg-white rounded-xl border overflow-hidden transition-all duration-200 hover:shadow-md hover:border-emerald-300 ${
                  inCart ? "border-emerald-400 ring-2 ring-emerald-500/15" : "border-slate-200/90"
                }`}
              >
                {/* Product Image: top of card, larger and centered */}
                <div className="relative w-full aspect-square flex items-center justify-center overflow-hidden bg-white border-b border-slate-200 group/img">
                  <button
                    type="button"
                    onClick={() => addToCart(p)}
                    className="w-full h-full flex items-center justify-center cursor-pointer"
                    title={`Add ${p.name} to cart`}
                  >
                    {img ? (
                      <img decoding="async"
                        src={img}
                        alt={p.name}
                        loading="lazy"
                        className="w-full h-full object-contain p-2 mix-blend-multiply transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <ProductItemIcon name={p.name} category={p.category?.name || p.brand} sku={p.sku} size="lg" />
                    )}
                  </button>
                  {/* Quick View: shows on hover with a mouse, always on touch screens */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewModalProduct(p);
                    }}
                    aria-label={`Quick view ${p.name}`}
                    className="absolute inset-x-2 bottom-1.5 py-1 px-2.5 rounded-lg bg-white/95 hover:bg-white text-slate-800 text-[11px] font-bold shadow-xs opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 transition-all duration-200 flex items-center justify-center gap-1 backdrop-blur-xs z-10 cursor-pointer"
                  >
                    <span>👁️</span>
                    <span>Quick View</span>
                  </button>
                </div>

                {/* Product Name: clean, compact uppercase typography */}
                <button
                  type="button"
                  onClick={() => addToCart(p)}
                  className="block px-2.5 pt-2 text-[13px] font-bold text-slate-900 leading-snug line-clamp-2 min-h-[42px] hover:text-[#047857] transition text-left w-full cursor-pointer"
                  title={p.name}
                >
                  {p.name}
                </button>

                {/* SKU: smaller, light-grey text */}
                <div className="px-2.5 text-[11px] text-slate-500 truncate mt-0.5">
                  {[p.sku, p.category?.name, p.subcategory?.name].filter(Boolean).join(" · ")}
                </div>

                {/* Price & Discount: highlighted in bold, subtle red discount */}
                <div className="px-2.5 mt-1.5 mb-2 flex items-center gap-1.5">
                  <span className="text-[15px] font-extrabold text-slate-900 tabular-nums">
                    {"₹" + price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  {off > 0 && (
                    <span className="text-[11px] sm:text-[11.5px] font-bold text-rose-600">
                      {off}% off
                    </span>
                  )}
                  {/* POS bills even at 0 stock, so no "Out" label here. */}
                  {stock > 0 && (
                    <span
                      className={`ml-auto shrink-0 text-[11px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                        stock <= 5 ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-800"
                      }`}
                      title={`Available stock: ${stock}`}
                    >
                      {stock <= 5 ? `Low ${stock}` : stock}
                    </span>
                  )}
                </div>

                {/* Consistent green Add to Cart button at bottom */}
                <div className="mt-auto w-full px-2.5 pb-2.5">
                  {inCart > 0 ? (
                    <div className="flex items-center justify-between rounded-lg bg-[#047857] text-white h-8 px-1 shadow-xs w-full">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const current = qtyInCart(p.id);
                          if (current <= 1) {
                            usePosStore.getState().removeItem(p.id);
                          } else {
                            usePosStore.getState().updateQuantity(p.id, current - 1);
                          }
                        }}
                        className="w-9 h-full text-[16px] font-bold flex items-center justify-center cursor-pointer transition active:scale-95 hover:bg-black/10 rounded-lg"
                        aria-label={`Remove one ${p.name}`}
                      >
                        −
                      </button>
                      {editingQtyId === p.id ? (
                        <input
                          autoFocus
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={stock > 0 ? stock : undefined}
                          defaultValue={inCart}
                          aria-label={`Quantity of ${p.name}`}
                          className="w-14 h-6 rounded-md text-center text-[13px] font-bold text-slate-900 tabular outline-none"
                          onFocus={(e) => e.currentTarget.select()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                            if (e.key === "Escape") setEditingQtyId(null);
                          }}
                          onBlur={(e) => {
                            const raw = e.currentTarget.value.trim();
                            setEditingQtyId(null);
                            const n = Number(raw);
                            if (raw === "" || n === inCart) return;
                            if (n < 1) {
                              setToast({ type: "error", title: "Enter a valid quantity", subtitle: "Use − to remove the product." });
                              return;
                            }
                            setCartQty(p, n);
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingQtyId(p.id);
                          }}
                          title="Tap to type a quantity"
                          className="min-w-10 h-6 px-2 rounded-md text-[13.5px] font-extrabold tabular hover:bg-black/10 cursor-text"
                        >
                          {inCart}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={stock > 0 && inCart >= stock}
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(p);
                        }}
                        className="w-9 h-full text-[16px] font-bold disabled:opacity-40 flex items-center justify-center cursor-pointer transition active:scale-95 hover:bg-black/10 rounded-lg"
                        aria-label={`Add one more ${p.name}`}
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addToCart(p)}
                      aria-label={`Add ${p.name} to cart`}
                      className="h-8 rounded-lg bg-[#047857] hover:bg-[#064E3B] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs transition active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none w-full cursor-pointer"
                    >
                      <Icon name="cart" className="w-4 h-4" />
                      <span>Add</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Bills (Full Width) */}
      <section className="card overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="card-title text-[14.5px]">Recent bills</h2>
            <p className="text-[12px] text-slate-500 mt-0.5">Latest bills from {activeShop?.name || "this shop"}.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              size="sm"
              value={billListTab}
              onChange={setBillListTab}
              options={[
                { key: "all", label: "All" },
                { key: "paid", label: "Paid" },
                { key: "pending", label: "Pending" },
                { key: "cancelled", label: "Cancelled" },
              ]}
            />
            <SearchInput
              className="w-full sm:w-[200px]"
              value={billSearch}
              onChange={setBillSearch}
              placeholder="Bill or customer…"
            />
            <button type="button" onClick={loadData} className="btn-secondary btn-sm">
              <Icon name="refresh" className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>
        {filteredRecentBills.length === 0 ? (
          <EmptyState
            compact
            icon="receipt"
            title="No bills here"
            text="New bills show up here right after you save them from the Cart page."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th className="!text-right">Amount</th>
                    <th>Status</th>
                    <th className="!text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecentBills.map((s) => (
                    <tr key={s.id}>
                      <td className="whitespace-nowrap">
                        <div className="font-mono text-[12.5px] font-semibold text-brand-700">{s.invoice_number}</div>
                        <div className="text-[11.5px] text-slate-400">
                          {new Date(s.invoice_date).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </td>
                      <td className="font-medium text-navy-900">{s.customer?.name || "Customer"}</td>
                      <td className="text-right font-bold text-navy-900 tabular whitespace-nowrap">
                        ₹{Number(s.total_amount).toFixed(2)}
                        {billDue(s) > 0 && (
                          <div className="text-[11px] font-semibold text-rose-600">Due ₹{billDue(s).toFixed(2)}</div>
                        )}
                      </td>
                      <td>
                        <span
                          className={
                            s.status === "paid"
                              ? "badge-active"
                              : s.status === "partially_paid"
                              ? "badge-warn"
                              : s.status === "cancelled"
                              ? "badge-inactive"
                              : "badge-danger"
                          }
                        >
                          {s.status === "paid"
                            ? "Paid"
                            : s.status === "partially_paid"
                            ? "Partial"
                            : s.status === "cancelled"
                            ? "Cancelled"
                            : "Unpaid"}
                        </span>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {billDue(s) > 0 && (
                            <button type="button" onClick={() => setPayingSale(s)} className="btn-soft btn-sm">
                              <Icon name="wallet" className="w-3.5 h-3.5" /> Receive payment
                            </button>
                          )}
                          <IconButton title="View bill" icon="eye" to={`/app/sales/${s.id}`} />
                          <IconButton
                            title="Download PDF"
                            icon="download"
                            onClick={() => downloadPdf(s.id, s.invoice_number)}
                          />
                          <IconButton
                            title="Email Bill & PDF"
                            icon="mail"
                            onClick={() => emailPdf(s.id, s.customer?.email)}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile App-like Card Feed */}
            <div className="md:hidden divide-y divide-slate-100 p-2 space-y-2">
              {filteredRecentBills.map((s) => (
                <div key={s.id} className="mobile-card p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[13px] font-bold text-brand-700">
                        {s.invoice_number}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(s.invoice_date).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-black text-navy-900 text-[15px] tabular">
                        ₹{Number(s.total_amount).toFixed(2)}
                      </div>
                      {billDue(s) > 0 && (
                        <div className="text-[11px] font-semibold text-rose-600 tabular">Due ₹{billDue(s).toFixed(2)}</div>
                      )}
                      <span
                        className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          s.status === "paid"
                            ? "bg-emerald-100 text-emerald-800"
                            : s.status === "partially_paid"
                            ? "bg-amber-100 text-amber-800"
                            : s.status === "cancelled"
                            ? "bg-slate-100 text-slate-600"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {s.status === "paid"
                          ? "Paid"
                          : s.status === "partially_paid"
                          ? "Partial"
                          : s.status === "cancelled"
                          ? "Cancelled"
                          : "Unpaid"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                    <span className="font-medium text-navy-900 truncate">
                      {s.customer?.name || "Customer"}
                    </span>
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      {billDue(s) > 0 && (
                        <button type="button" onClick={() => setPayingSale(s)} className="btn-soft btn-sm">
                          <Icon name="wallet" className="w-3.5 h-3.5" /> Receive
                        </button>
                      )}
                      <IconButton title="View bill" icon="eye" to={`/app/sales/${s.id}`} />
                      <IconButton
                        title="Download PDF"
                        icon="download"
                        onClick={() => downloadPdf(s.id, s.invoice_number)}
                      />
                      <IconButton
                        title="Email Bill & PDF"
                        icon="mail"
                        onClick={() => emailPdf(s.id, s.customer?.email)}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Mobile: Bottom Floating Bar to Go to Cart & Create Bill (elevated above bottom nav) */}
      {posCount > 0 && (
        <div className="lg:hidden fixed inset-x-3 bottom-[74px] z-30 pb-safe">
          <button
            type="button"
            onClick={openCart}
            className="w-full flex items-center justify-between gap-3 rounded-2xl bg-navy-900 text-white px-4 py-3 shadow-lift active:scale-[0.99] transition"
          >
            <span className="text-[13.5px] font-semibold">
              {posCount} item{posCount === 1 ? "" : "s"} · <span className="tabular">₹{cartTotal.toFixed(2)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[13px] font-bold">
              Go to Cart & Create Bill <Icon name="arrowRight" className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}


      {/* Toast Feedback */}
      {payingSale && (
        <ReceivePaymentModal
          sale={payingSale}
          onClose={() => setPayingSale(null)}
          onSaved={(amt) => {
            const bill = payingSale;
            setPayingSale(null);
            loadData();
            setToast({
              type: "success",
              title: amt >= billDue(bill) - 0.005 ? "Bill marked paid" : "Payment recorded",
              subtitle: `₹${amt.toLocaleString("en-IN", { minimumFractionDigits: 2 })} received for ${bill.invoice_number}${bill.customer?.name ? ` · ${bill.customer.name}` : ""}.`,
            });
          }}
        />
      )}
      {cashClosingOpen && (
        <CashRegisterModal
          isOpen={cashClosingOpen}
          onClose={() => setCashClosingOpen(false)}
          shopId={shopId || 1}
          shopName={activeShop?.name || "Counter Register"}
        />
      )}
      {viewModalProduct && (
        <ViewProductItemModal
          product={viewModalProduct}
          onClose={() => setViewModalProduct(null)}
          ignoreStock
          cartQty={viewModalProduct ? qtyInCart(viewModalProduct.id) : 0}
          onAddToCart={(prod) => {
            addToCart(prod);
            setViewModalProduct(null);
          }}
        />
      )}
      {toast && (
        <ToastNotification
          type={toast.type}
          title={toast.title}
          subtitle={toast.subtitle}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default function Billing() {
  return (
    <RequireModule module="billing">
      <BillingInner />
    </RequireModule>
  );
}
