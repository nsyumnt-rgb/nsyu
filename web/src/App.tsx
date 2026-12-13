import { lazy, Suspense } from "react";
import { MemoryRouter, Navigate, Route, Routes } from "react-router-dom";
import AddressBarBridge, { getStartPath } from "./components/AddressBarBridge";
import RequireAuth from "./components/RequireAuth";
import RequireCustomerAuth from "./components/RequireCustomerAuth";
import RequireSuperAdmin from "./components/RequireSuperAdmin";
import DashboardLayout from "./layouts/DashboardLayout";
import CustomerPortalLayout from "./layouts/CustomerPortalLayout";
import MarketLayout from "./layouts/MarketLayout";
import AdminLayout from "./layouts/AdminLayout";
import { RedirectWithQuery } from "./components/PageTabs";
import ErrorBoundary from "./components/ErrorBoundary";
import NetworkStatusBanner from "./components/NetworkStatusBanner";

/* Lazy-loaded Pages */
// Market Pages (Customer B2C Ordering)
const Reports = lazy(() => import("./pages/Reports"));
const MarketHome = lazy(() => import("./pages/market/MarketHome"));
const MarketSearch = lazy(() => import("./pages/market/MarketSearch"));
const MarketShops = lazy(() => import("./pages/market/MarketShops"));
const MarketShop = lazy(() => import("./pages/market/MarketShop"));
const MarketProduct = lazy(() => import("./pages/market/MarketProduct"));
const MarketCart = lazy(() => import("./pages/market/MarketCart"));
const MarketCheckout = lazy(() => import("./pages/market/MarketCheckout"));
const MarketWishlist = lazy(() => import("./pages/market/MarketWishlist"));
const MarketOrderTrack = lazy(() => import("./pages/market/MarketOrderTrack"));
const SellOnNsyu = lazy(() => import("./pages/market/SellOnNsyu"));

// Auth Pages (3 Roles: Super Admin, Owner, Customer)
const Login = lazy(() => import("./pages/Login"));
const SelectShop = lazy(() => import("./pages/SelectShop"));

// 6 Core Modules for Shop Owner: Bill, Ledger, Inventory, Customer, Product, Order
const Dashboard = lazy(() => import("./pages/Dashboard"));
const ProductsHub = lazy(() => import("./pages/ProductsHub"));
const ProductDetail = lazy(() => import("./pages/details/ProductDetail"));
const Inventory = lazy(() => import("./pages/Inventory"));
const InventoryOverview = lazy(() => import("./pages/InventoryOverview"));
const Billing = lazy(() => import("./pages/Billing"));
const BillsOrdersHub = lazy(() => import("./pages/BillsOrdersHub"));
const SaleDetail = lazy(() => import("./pages/details/SaleDetail"));
const CustomersHub = lazy(() => import("./pages/CustomersHub"));
const CustomerDetail = lazy(() => import("./pages/details/CustomerDetail"));
const Settings = lazy(() => import("./pages/Settings"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Messaging = lazy(() => import("./pages/messaging/Messaging"));
const MessagePreferences = lazy(() => import("./pages/MessagePreferences"));

// Customer Portal Pages
const PortalHome = lazy(() => import("./pages/portal/PortalHome"));
const PortalStore = lazy(() => import("./pages/portal/PortalStore"));
const PortalCatalog = lazy(() => import("./pages/portal/PortalCatalog"));
const PortalProduct = lazy(() => import("./pages/portal/PortalProduct"));
const PortalCart = lazy(() => import("./pages/portal/PortalCart"));
const PortalOrders = lazy(() => import("./pages/portal/PortalOrders"));
const PortalOrderDetail = lazy(() => import("./pages/portal/PortalOrderDetail"));
const PortalBills = lazy(() => import("./pages/portal/PortalBills"));
const PortalBillDetail = lazy(() => import("./pages/portal/PortalBillDetail"));
const PortalLedger = lazy(() => import("./pages/portal/PortalLedger"));
const PortalProfile = lazy(() => import("./pages/portal/PortalProfile"));
const PortalWallet = lazy(() => import("./pages/portal/PortalWallet"));
const PortalTickets = lazy(() => import("./pages/portal/PortalTickets"));

// Super Admin Pages (Role 1: Manage all shops)
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminShops = lazy(() => import("./pages/admin/AdminShops"));
const AdminCategories = lazy(() => import("./pages/admin/AdminCategories"));
const AdminAuditLogs = lazy(() => import("./pages/admin/AdminAuditLogs"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminProducts = lazy(() => import("./pages/admin/AdminProducts"));
const AdminTransactions = lazy(() => import("./pages/admin/AdminTransactions"));
const AdminMenus = lazy(() => import("./pages/admin/AdminMenus"));
const AdminSupport = lazy(() => import("./pages/admin/AdminSupport"));
const AdminReports = lazy(() => import("./pages/admin/AdminReports"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminSubscriptions = lazy(() => import("./pages/admin/AdminSubscriptions"));

function PageLoader() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] p-8">
      <div className="relative w-10 h-10">
        <div className="w-10 h-10 rounded-full border-2 border-emerald-500/20 animate-ping absolute inset-0" />
        <div className="w-10 h-10 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
      </div>
      <p className="mt-4 text-xs font-medium text-slate-500 tracking-wide">Loading view...</p>
    </div>
  );
}

export default function App() {
  return (
    <MemoryRouter initialEntries={[getStartPath()]}>
      <AddressBarBridge />
      <ErrorBoundary>
        <NetworkStatusBanner />
        <Suspense fallback={<PageLoader />}>
          <Routes>
          {/* ───────────────────────────────────────────────────────────── */}
          {/* ROLE 3: CUSTOMER — Public Marketplace & Ordering             */}
          {/* ───────────────────────────────────────────────────────────── */}
          <Route element={<MarketLayout />}>
            <Route path="/" element={<MarketHome />} />
            <Route path="/categories" element={<Navigate to="/market/search" replace />} />
            <Route path="/shops-section" element={<Navigate to="/market/shops" replace />} />
            <Route path="/shops" element={<Navigate to="/market/shops" replace />} />
            <Route path="/market/search" element={<MarketSearch />} />
            <Route path="/market/shops" element={<MarketShops />} />
            <Route path="/market/shop/:code" element={<MarketShop />} />
            <Route path="/market/p/:shopId/:productId" element={<MarketProduct />} />
            <Route path="/market/cart" element={<MarketCart />} />
            <Route path="/market/checkout" element={<MarketCheckout />} />
            <Route path="/market/wishlist" element={<MarketWishlist />} />
            <Route path="/market/orders/:orderId" element={<MarketOrderTrack />} />
            <Route path="/sell" element={<SellOnNsyu />} />
          </Route>

          {/* Single Unified Login & Registration */}
          <Route path="/login" element={<Login />} />
          <Route path="/portal/login" element={<Navigate to="/login?tab=customer" replace />} />
          {/* Seller registration lives at /sell ("Sell on NSYU"). */}
          <Route path="/register" element={<Navigate to="/sell" replace />} />
          <Route path="/preferences/:token" element={<MessagePreferences />} />

          {/* Customer Authenticated Portal */}
          <Route element={<RequireCustomerAuth />}>
            <Route path="/portal" element={<CustomerPortalLayout />}>
              <Route index element={<Navigate to="/portal/home" replace />} />
              <Route path="home" element={<PortalStore />} />
              <Route path="account" element={<PortalHome />} />
              <Route path="catalog" element={<PortalCatalog />} />
              <Route path="product/:id" element={<PortalProduct />} />
              <Route path="cart" element={<PortalCart />} />
              <Route path="orders" element={<PortalOrders />} />
              <Route path="orders/:id" element={<PortalOrderDetail />} />
              <Route path="bills" element={<PortalBills />} />
              <Route path="bills/:id" element={<PortalBillDetail />} />
              <Route path="ledger" element={<PortalLedger />} />
              <Route path="profile" element={<PortalProfile />} />
              <Route path="wallet" element={<PortalWallet />} />
              <Route path="tickets" element={<PortalTickets />} />
              <Route path="support" element={<Navigate to="/portal/tickets" replace />} />
            </Route>
          </Route>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* ROLE 1: SUPER ADMIN — Manage All Shops                        */}
          {/* ───────────────────────────────────────────────────────────── */}
          <Route element={<RequireSuperAdmin />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
              <Route path="shops" element={<AdminShops />} />
              <Route path="categories" element={<AdminCategories />} />
              <Route path="menus" element={<AdminMenus />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="audit-logs" element={<AdminAuditLogs />} />
              <Route path="products" element={<AdminProducts />} />
              <Route path="transactions" element={<AdminTransactions />} />
              <Route path="subscriptions" element={<AdminSubscriptions />} />
              <Route path="reports" element={<AdminReports />} />
              <Route path="support" element={<AdminSupport />} />
              <Route path="settings" element={<AdminSettings />} />
              {/* Older addresses */}
              <Route path="owners" element={<Navigate to="/admin/users?tab=owners" replace />} />
              <Route path="notifications" element={<Navigate to="/admin/settings?tab=notifications" replace />} />
            </Route>
          </Route>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* ROLE 2: OWNER — Manage Own Shop (6 Modules: Bill, Ledger,     */}
          {/* Inventory, Customer, Product, Order)                          */}
          {/* ───────────────────────────────────────────────────────────── */}
          <Route element={<RequireAuth />}>
            <Route path="/select-shop" element={<SelectShop />} />

            <Route path="/app" element={<DashboardLayout />}>
              {/* ── Main menu ─────────────────────────────────────────── */}
              <Route index element={<Dashboard />} />
              <Route path="billing" element={<Billing />} />
              <Route path="bills-orders" element={<BillsOrdersHub />} />
              <Route path="sales" element={<BillsOrdersHub defaultMode="bills" />} />
              <Route path="sales/:id" element={<SaleDetail />} />
              {/* Products page: Products | Categories tabs */}
              <Route path="products" element={<ProductsHub />} />
              <Route path="products/:id" element={<ProductDetail />} />
              {/* Customers page: Details | Ledger tabs */}
              <Route path="customers" element={<CustomersHub />} />
              <Route path="customers/:id" element={<CustomerDetail />} />
              <Route path="messaging" element={<Messaging />} />
              <Route path="messaging/:tab" element={<Messaging />} />
              {/* Settings: shop profile, inventory, preferences, … */}
              <Route path="settings" element={<Settings />} />
              <Route path="settings/:section" element={<Settings />} />

              {/* Orders routes directly into unified Bill / Order hub with Orders filter active */}
              <Route path="orders" element={<BillsOrdersHub defaultMode="orders" />} />
              <Route path="inventory/overview" element={<InventoryOverview />} />
              <Route path="tickets" element={<RedirectWithQuery to="/app/customers" params={{ tab: "tickets" }} />} />
              <Route path="support" element={<RedirectWithQuery to="/app/customers" params={{ tab: "tickets" }} />} />

              {/* ── Old links → their new home (query string kept) ─────── */}
              <Route path="categories" element={<RedirectWithQuery to="/app/products" params={{ tab: "categories" }} />} />
              <Route path="catalog" element={<Navigate to="/app/products" replace />} />
              <Route path="ledger" element={<RedirectWithQuery to="/app/customers" params={{ tab: "ledger" }} />} />
              <Route path="khata" element={<RedirectWithQuery to="/app/customers" params={{ tab: "ledger" }} />} />
              <Route path="payments" element={<RedirectWithQuery to="/app/customers" params={{ tab: "ledger" }} />} />
              <Route path="payments/:id" element={<Navigate to="/app/customers?tab=ledger" replace />} />
              <Route path="expenses" element={<Navigate to="/app/customers?tab=ledger" replace />} />
              <Route path="cart" element={<Navigate to="/app/billing?cart=1" replace />} />
              <Route path="inventory" element={<Inventory />} />
              <Route path="inventory/manage" element={<Navigate to="/app/inventory" replace />} />
              <Route path="low-stock" element={<Navigate to="/app/inventory" replace />} />
              <Route path="purchase" element={<Navigate to="/app/inventory" replace />} />
              <Route path="purchase/:id" element={<Navigate to="/app/settings/inventory" replace />} />
              <Route path="suppliers" element={<Navigate to="/app/settings/inventory" replace />} />
              <Route path="suppliers/:id" element={<Navigate to="/app/settings/inventory" replace />} />
              <Route path="shops" element={<Navigate to="/app/settings/shop" replace />} />
              <Route path="reports" element={<Reports />} />
              <Route path="roles" element={<Navigate to="/app/settings" replace />} />
              <Route path="staff" element={<Navigate to="/app/settings" replace />} />
            </Route>
          </Route>

          {/* 404 Catch All */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      </ErrorBoundary>
    </MemoryRouter>
  );
}
