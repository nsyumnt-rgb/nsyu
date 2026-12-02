import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import AdminFooter from "./AdminFooter";
import { markLoggedOut } from "../utils/afterLogout";

export default function AdminLayout() {
  const { owner, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [location.pathname]);

  const handleLogout = () => {
    markLoggedOut();
    logout();
    navigate("/", { replace: true });
  };

  const icon = (...d: string[]) => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      {d.map((x, i) => (
        <path key={i} d={x} />
      ))}
    </svg>
  );

  // Super admin menu, in the agreed order.
  const navItems = [
    { to: "/admin", end: true, label: "Dashboard", icon: icon("M3 3h7v7H3z", "M14 3h7v7h-7z", "M14 14h7v7h-7z", "M3 14h7v7H3z") },
    { to: "/admin/shops", end: false, label: "Shops", icon: icon("M3 9l1-5h16l1 5", "M4 9v11h16V9", "M9 20v-6h6v6") },
    { to: "/admin/categories", end: false, label: "Categories", icon: icon("M4 6h16", "M4 12h16", "M4 18h10") },
    { to: "/admin/menus", end: false, label: "Menu Management", icon: icon("M4 6h12", "M4 12h12", "M4 18h12", "M19 5v2", "M19 11v2", "M19 17v2") },
    { to: "/admin/users", end: false, label: "Users", icon: icon("M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M23 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75") },
    { to: "/admin/audit-logs", end: false, label: "Logs", icon: icon("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M8 13h8", "M8 17h5") },
    { to: "/admin/products", end: false, label: "Products", icon: icon("M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z", "M7 7h.01") },
    { to: "/admin/transactions", end: false, label: "Orders & Transactions", icon: icon("M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z", "M3 6h18", "M16 10a4 4 0 0 1-8 0") },
    { to: "/admin/subscriptions", end: false, label: "Subscriptions & Billing", icon: icon("M2 7h20v12H2z", "M2 11h20", "M6 15h4") },
    { to: "/admin/reports", end: false, label: "Reports & Analytics", icon: icon("M3 3v18h18", "M7 16v-4", "M12 16V8", "M17 16v-7") },
    { to: "/admin/support", end: false, label: "Support & Complaints", icon: icon("M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z", "M9 9h6", "M9 13h4") },
    { to: "/admin/settings", end: false, label: "Platform Settings", icon: icon("M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z") },
  ];

  const current = navItems.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)));

  const sidebar = (
    <>
      <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between shrink-0">
        <Link to="/admin" className="flex items-center gap-3 min-w-0" onClick={() => setOpen(false)}>
          <span className="w-10 h-10 rounded-xl bg-white p-1 shrink-0 shadow-lg shadow-black/20 ring-1 ring-white/20"><img decoding="async" src="/nsyu_logo.png" alt="" className="w-full h-full object-contain" /></span>
          <span className="min-w-0">
            <span className="block text-[14px] font-bold tracking-tight text-white">NSYU Platform</span>
            <span className="block text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand-300/90">Super admin</span>
          </span>
        </Link>
        <button type="button" onClick={() => setOpen(false)} className="lg:hidden w-9 h-9 rounded-lg text-slate-300 hover:bg-white/10 flex items-center justify-center" aria-label="Close menu">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        <div className="px-3 pt-2 pb-2 text-[10.5px] font-bold tracking-[0.14em] text-brand-200/50 uppercase">Platform governance</div>
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `group relative flex items-center gap-3 px-3 h-11 rounded-xl text-[13.5px] font-semibold transition-all duration-200 ${
                isActive
                  ? "bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-lg shadow-black/25 ring-1 ring-inset ring-white/15"
                  : "text-brand-50/70 hover:bg-white/[0.06] hover:text-white hover:translate-x-0.5"
              }`
            }
          >
            <span className="shrink-0 opacity-90 [&>svg]:w-[18px] [&>svg]:h-[18px]">{item.icon}</span>
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-white/10">
        <div className="flex items-center gap-3 mb-3 min-w-0">
          <span className="w-9 h-9 rounded-full bg-brand-gradient ring-1 ring-white/20 text-white text-[12px] font-bold flex items-center justify-center shrink-0">
            {(owner?.name || "SA").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block text-[12.5px] font-semibold text-white truncate">{owner?.name || "Super admin"}</span>
            {owner?.email && <span className="block text-[11px] text-slate-400 truncate">{owner.email}</span>}
          </span>
        </div>
        <Link
          to="/app"
          className="w-full h-10 mb-2 flex items-center justify-center gap-2 text-[12.5px] font-semibold text-brand-50 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 transition"
        >
          View shop app
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full h-10 flex items-center justify-center gap-2 text-[12.5px] font-semibold text-rose-200 bg-rose-500/10 hover:bg-rose-500/20 rounded-xl border border-rose-400/20 transition"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
          Log out
        </button>
      </div>
    </>
  );

  return (
    <div className="app-canvas flex min-h-[100dvh] flex-col text-navy-900">
      <div className="flex min-h-0 flex-1">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-[264px] bg-navy-950 bg-[radial-gradient(120%_60%_at_0%_0%,rgba(16,185,129,0.18),transparent_60%)] flex-col shrink-0 sticky top-0 h-[100dvh]">{sidebar}</aside>

      {/* Mobile drawer */}
      <div className={`lg:hidden fixed inset-0 z-50 transition-[visibility] duration-300 ${open ? "visible" : "invisible"}`} aria-hidden={!open}>
        <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-navy-950/50 backdrop-blur-sm transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`} />
        <aside className={`absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-navy-950 flex flex-col shadow-2xl transition-transform duration-300 ease-smooth ${open ? "translate-x-0" : "-translate-x-full"}`}>{sidebar}</aside>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sm:h-16 border-b border-border/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 bg-white/80 backdrop-blur-xl sticky top-0 z-30 shadow-[0_6px_20px_-16px_rgba(15,42,35,0.25)]">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setOpen(true)} className="lg:hidden w-10 h-10 -ml-1 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center" aria-label="Open menu">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <span className="min-w-0">
              <span className="block text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400 leading-none">Super admin</span>
              <span className="block mt-1 text-[15px] font-extrabold tracking-tight text-navy-900 truncate leading-none">{current?.label || "Platform"}</span>
            </span>
          </div>
          <span className="shrink-0 px-2.5 py-1 bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-600/15 rounded-full text-[11px] font-bold flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            <span className="hidden min-[420px]:inline">Super Admin Governance</span>
            <span className="min-[420px]:hidden">Admin</span>
          </span>
        </header>

        <main className="flex-1 px-3 py-4 sm:p-6 lg:p-8 min-w-0 overflow-x-clip">
          <div className="mx-auto w-full max-w-[1500px] page-enter">
            <Outlet />
          </div>
        </main>
        </div>
      </div>
      <AdminFooter />
    </div>
  );
}
