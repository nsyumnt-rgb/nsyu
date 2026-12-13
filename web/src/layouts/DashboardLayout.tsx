import { useState } from "react";
import { Outlet } from "react-router-dom";
import Topbar from "./Topbar";
import Sidebar from "./Sidebar";
import BusinessFooter from "./BusinessFooter";
import MobileBottomNav from "../components/MobileBottomNav";
import ErrorBoundary from "../components/ErrorBoundary";
import { useAuthStore } from "../store/authStore";

export default function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const announcement = useAuthStore((s) => s.platformAnnouncement);
  const [hiddenNote, setHiddenNote] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem("nsyu.hiddenAnnouncement");
    } catch {
      return null;
    }
  });

  return (
    <div className="app-canvas min-h-screen flex w-full max-w-full overflow-x-clip bg-[#F4F7FA]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col w-full max-w-full">
        {/* Universal Top Header with Search, Shop Switcher & Profile */}
        <Topbar onMenuClick={() => setSidebarOpen((v) => !v)} />

        <main className="min-w-0 flex-1 w-full max-w-full px-3 py-3 sm:px-5 sm:py-4 lg:px-6 pb-24 md:pb-8 overflow-x-clip">
          <div className="mx-auto w-full max-w-[1560px] page-enter overflow-x-clip">
            {announcement && hiddenNote !== announcement && (
              <div className="mb-4 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900" role="status">
                <span className="font-bold shrink-0">Notice</span>
                <span className="flex-1 whitespace-pre-wrap">{announcement}</span>
                <button
                  type="button"
                  className="text-sky-700 hover:text-sky-900 text-xs font-bold shrink-0"
                  onClick={() => {
                    setHiddenNote(announcement);
                    try {
                      sessionStorage.setItem("nsyu.hiddenAnnouncement", announcement);
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  Hide
                </button>
              </div>
            )}
            <ErrorBoundary fallbackTitle="Module Error">
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>

        {/* Universal Bottom Footer (Desktop only) */}
        <div className="hidden md:block">
          <BusinessFooter />
        </div>
      </div>

      {/* Mobile-First App Navigation Bar */}
      <MobileBottomNav mode="dashboard" />
    </div>
  );
}
