import { useState } from "react";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { syncOfflineSalesQueue } from "../utils/offlineBillingQueue";

export default function NetworkStatusBanner() {
  const {
    isOnline,
    isWeak,
    wasOffline,
    effectiveType,
    rttMs,
    offlineQueueCount,
    checkConnection,
  } = useNetworkStatus();

  const [checking, setChecking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [dismissedWeak, setDismissedWeak] = useState(false);

  // If online, not weak, and not freshly reconnected, show nothing
  const showOffline = !isOnline;
  const showWeak = isOnline && isWeak && !dismissedWeak;
  const showRestored = isOnline && wasOffline;

  if (!showOffline && !showWeak && !showRestored && offlineQueueCount === 0) {
    return null;
  }

  const handleRetry = async () => {
    setChecking(true);
    setSyncMsg(null);
    try {
      const ok = await checkConnection();
      if (ok && offlineQueueCount > 0) {
        handleSync();
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await syncOfflineSalesQueue();
      if (res.synced > 0) {
        setSyncMsg(`✓ Synced ${res.synced} offline bill(s) successfully!`);
        setTimeout(() => setSyncMsg(null), 4000);
      } else if (res.failed > 0) {
        setSyncMsg(`⚠️ Sync failed: ${res.errors[0] || "Server unreachable"}`);
      }
    } catch (err: any) {
      setSyncMsg(`Sync failed: ${err?.message || "Check connection"}`);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <aside
      aria-label="Network Connection Status"
      className="sticky top-0 z-50 w-full transition-all duration-300 shadow-md font-sans text-xs"
    >
      {/* 1. OFFLINE BANNER */}
      {showOffline && (
        <div className="bg-gradient-to-r from-rose-700 via-rose-600 to-red-700 text-white px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-2.5 h-2.5 rounded-full bg-white animate-ping shrink-0" />
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <strong className="font-extrabold uppercase tracking-wider text-[11px] bg-rose-900/80 px-2 py-0.5 rounded text-rose-100 shrink-0">
                Offline Mode
              </strong>
              <span className="text-rose-100 text-[12px] truncate">
                No internet connection. Counter billing & cached data continue operating smoothly.
              </span>
              {offlineQueueCount > 0 && (
                <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 font-black text-[10.5px] shrink-0">
                  {offlineQueueCount} Bill{offlineQueueCount > 1 ? "s" : ""} Saved Locally
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={checking}
              onClick={handleRetry}
              className="px-3 py-1 bg-white/20 hover:bg-white/30 active:scale-95 text-white font-bold rounded-lg transition text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <span>{checking ? "Checking…" : "Retry Connection ↻"}</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. WEAK / SLOW NETWORK BANNER */}
      {showWeak && !showOffline && (
        <div className="bg-amber-500 text-amber-950 px-3.5 py-2 flex items-center justify-between gap-3 border-b border-amber-600/30">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-base shrink-0">📶</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <strong className="font-bold text-[11px] uppercase tracking-wider bg-amber-600/30 px-1.5 py-0.2 rounded text-amber-900">
                Weak Network
              </strong>
              <span className="text-[12px] text-amber-950 font-medium">
                Slow connection detected{effectiveType ? ` (${effectiveType.toUpperCase()})` : ""}{rttMs ? ` ~${rttMs}ms` : ""}. Pages and submissions may take longer.
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDismissedWeak(true)}
              className="px-2 py-0.5 text-amber-900 hover:text-amber-950 hover:bg-amber-400/50 rounded font-bold transition text-xs"
              title="Dismiss warning"
            >
              ✕ Dismiss
            </button>
          </div>
        </div>
      )}

      {/* 3. CONNECTION RESTORED BANNER */}
      {showRestored && !showOffline && (
        <div className="bg-emerald-600 text-white px-3.5 py-2 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-sm">✓</span>
            <span className="text-[12px] font-bold">
              Back Online! Network connection restored.
            </span>
            {offlineQueueCount > 0 && (
              <span className="text-[11.5px] text-emerald-100 font-medium">
                {offlineQueueCount} local bill(s) ready to sync.
              </span>
            )}
            {syncMsg && (
              <span className="text-[11.5px] font-bold text-amber-200">
                {syncMsg}
              </span>
            )}
          </div>
          {offlineQueueCount > 0 && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="px-3 py-1 bg-white text-emerald-800 font-extrabold rounded-lg hover:bg-emerald-50 active:scale-95 transition text-[11px] cursor-pointer disabled:opacity-60 shadow-2xs"
            >
              {syncing ? "Syncing…" : `Sync ${offlineQueueCount} Bill${offlineQueueCount > 1 ? "s" : ""} Now 🔄`}
            </button>
          )}
        </div>
      )}

      {/* 4. SYNC MESSAGE FEEDBACK IF PERSISTING */}
      {syncMsg && !showRestored && !showOffline && (
        <div className="bg-slate-900 text-white px-3.5 py-1.5 text-[11.5px] text-center font-bold">
          {syncMsg}
        </div>
      )}
    </aside>
  );
}
