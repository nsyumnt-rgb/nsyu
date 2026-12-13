import { useEffect, useRef, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useAuthStore } from "../store/authStore";
import { logout as logoutApi } from "../api/auth";
import type { ModuleName } from "../types";
import { markLoggedOut } from "../utils/afterLogout";

export interface NavItem {
  to: string;
  label: string;
  module: ModuleName;
  icon: (active: boolean) => ReactNode;
  hidden?: boolean;
}

/** Stroke icon from one or more SVG path strings. */
const ico = (...paths: string[]) => (active: boolean) => (
  <svg
    className={clsx(
      "w-[17px] h-[17px] shrink-0 transition-all duration-200",
      active ? "text-white" : "text-slate-300/80 group-hover:text-white"
    )}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {paths.map((d) => (
      <path key={d} d={d} />
    ))}
  </svg>
);

/**
 * Main menu. Everything else lives inside these pages:
 * - Products → Products | Categories tabs
 * - Customers → Details | Ledger tabs
 * - POS Billing → the cart opens as a right-side panel
 * - Settings (below the menu) → Shop profile, Inventory, Preferences, …
 */
const NAV_ITEMS: NavItem[] = [
  { to: "/app", label: "Dashboard", module: "dashboard", icon: ico("M3 3h7v7H3z", "M14 3h7v7h-7z", "M14 14h7v7h-7z", "M3 14h7v7H3z") },
  { to: "/app/billing", label: "POS Billing", module: "billing", icon: ico("M13 2L4 14h7l-1 8 9-12h-7z") },
  { to: "/app/bills-orders", label: "Bill / Order", module: "sales", icon: ico("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M16 13H8", "M16 17H8") },
  { to: "/app/products", label: "Products", module: "products", icon: ico("M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z", "M7 7h.01") },
  { to: "/app/inventory", label: "Inventory", module: "inventory", icon: ico("M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z", "M3.27 6.96 12 12.01l8.73-5.05", "M12 22.08V12") },
  { to: "/app/customers", label: "Customers", module: "customers", icon: ico("M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M23 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75") },
  { to: "/app/messaging", label: "Messages", module: "customers", icon: ico("M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z", "M8 9h8", "M8 13h5") },
  { to: "/app/reports", label: "Reports", module: "reports", icon: ico("M3 3v18h18", "M7 16v-4", "M12 16V8", "M17 16v-7") },
];

const SETTINGS_ITEM: NavItem = {
  to: "/app/settings",
  label: "Settings",
  module: "settings",
  icon: ico(
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
  ),
};

function NavItemLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end={item.to === "/app"}
      className={({ isActive }) =>
        clsx(
          "relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all duration-200 group",
          isActive
            ? "bg-gradient-to-r from-[#0E935E] to-[#14B87A] text-white shadow-[0_6px_16px_-6px_rgba(16,185,129,0.55)]"
            : "text-slate-300/90 hover:text-white hover:bg-white/10"
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className="flex h-6 w-6 shrink-0 items-center justify-center">
            {item.icon(isActive)}
          </span>
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

interface SidebarProps {
  /** Mobile drawer visibility */
  open?: boolean;
  onClose?: () => void;
}

export default function Sidebar({ open = false, onClose }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();

  // Close the mobile drawer after navigating. Only the path is a dependency:
  // the parent passes a new onClose on every render, which would otherwise
  // close the drawer the moment it opens.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    onCloseRef.current?.();
  }, [location.pathname]);

  const accountType = useAuthStore((s) => s.accountType);
  const owner = useAuthStore((s) => s.owner);
  const employee = useAuthStore((s) => s.employee);
  const roleName = useAuthStore((s) => s.roleName);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const storeLogout = useAuthStore((s) => s.logout);

  const userName = accountType === "owner" ? owner?.name || "Store Owner" : employee?.name || "Staff";
  const userRole = accountType === "owner" ? "Store Owner" : roleName || "Staff Member";

  async function handleLogout() {
    if (refreshToken) {
      try {
        await logoutApi(refreshToken);
      } catch {}
    }
    markLoggedOut();
    storeLogout();
    navigate("/", { replace: true });
  }

  const items = NAV_ITEMS.filter((i) => !i.hidden);

  const navList = (
    <nav aria-label="Main menu" className="relative flex-1 overflow-y-auto px-3 py-3.5 flex flex-col">
      <div className="space-y-1">
        {items.map((item) => (
          <NavItemLink key={item.to} item={item} />
        ))}
      </div>
      <div className="mt-auto pt-3 border-t border-white/10">
        <NavItemLink item={{ ...SETTINGS_ITEM, label: "Account" }} />
      </div>
    </nav>
  );

  const sidebarShell = (showCloseBtn: boolean) => (
    <div
      className="relative flex flex-col h-full text-white overflow-hidden"
      style={{
        background:
          "radial-gradient(120% 45% at 15% 96%, rgba(16, 185, 129, 0.24) 0%, rgba(11, 30, 54, 0) 65%), linear-gradient(180deg, #0D223D 0%, #0A1B31 55%, #071426 100%)",
      }}
    >
      {/* Top Brand Lockup */}
      <div className="px-4 h-16 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#12B76A] to-[#059669] text-white flex items-center justify-center font-black text-[15px] shadow-md shrink-0">
            N
          </span>
          <div className="min-w-0 leading-none">
            <div className="font-extrabold text-[17px] tracking-tight text-white">NSYU</div>
            <div className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-slate-400 mt-0.5 truncate">
              BUSINESS SUITE
            </div>
          </div>
        </div>
        {showCloseBtn && (
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition shrink-0"
            aria-label="Close menu"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        )}
      </div>

      {navList}

      {/* Bottom User Card */}
      <div className="relative p-3 border-t border-white/10 bg-black/15 shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-full bg-emerald-600/90 text-white font-extrabold text-xs flex items-center justify-center shrink-0 ring-2 ring-emerald-400/30">
            {userName.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">{userName}</div>
            <div className="text-[10.5px] text-emerald-400 font-semibold flex items-center gap-1 truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Online · {userRole}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            aria-label="Sign Out"
            className="p-1.5 rounded-lg text-slate-300 hover:text-rose-300 hover:bg-white/10 transition cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop static full-height dark navy sidebar */}
      <aside className="hidden lg:block w-[236px] shrink-0 sticky top-0 h-screen z-30 border-r border-slate-900/20">
        {sidebarShell(false)}
      </aside>

      {/* Mobile drawer (opened from the header's hamburger button) */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-navy-950/60 backdrop-blur-sm animate-fade-in" onClick={onClose} />
          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10 animate-slide-right">
            {sidebarShell(true)}
          </div>
        </div>
      )}
    </>
  );
}
