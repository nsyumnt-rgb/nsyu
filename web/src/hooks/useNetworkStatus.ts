import { useEffect, useState, useCallback, useRef } from "react";
import { getApiBaseUrl } from "../api/client";
import { getOfflineQueue } from "../utils/offlineBillingQueue";

export type NetworkQuality = "online" | "weak" | "offline";

export interface NetworkStatus {
  isOnline: boolean;
  isWeak: boolean;
  quality: NetworkQuality;
  wasOffline: boolean;
  rttMs: number | null;
  effectiveType: string | null;
  offlineQueueCount: number;
  checkConnection: () => Promise<boolean>;
}

export function useNetworkStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [isWeak, setIsWeak] = useState<boolean>(false);
  const [wasOffline, setWasOffline] = useState<boolean>(false);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [effectiveType, setEffectiveType] = useState<string | null>(null);
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(() => {
    try {
      return getOfflineQueue().length;
    } catch {
      return 0;
    }
  });

  const restoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Check connection health by pinging the backend
  const checkConnection = useCallback(async (): Promise<boolean> => {
    if (typeof window === "undefined") return true;
    if (!navigator.onLine) {
      setIsOnline(false);
      return false;
    }

    const start = Date.now();
    try {
      const baseUrl = getApiBaseUrl().replace(/\/api\/?$/, "");
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const res = await fetch(`${baseUrl}/health?t=${start}`, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const latency = Date.now() - start;
      setRttMs(latency);

      const reachable = res.ok || res.status === 200 || res.status === 304;
      if (reachable) {
        setIsOnline(true);
        // If latency is greater than 1800ms, mark connection as weak
        setIsWeak(latency > 1800);
        return true;
      }
      setIsOnline(false);
      return false;
    } catch {
      const latency = Date.now() - start;
      setRttMs(latency);
      // Aborted by timeout (> 4000ms) or network error
      if (latency >= 4000) {
        setIsWeak(true);
      } else {
        setIsOnline(false);
      }
      return false;
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Monitor Network Information API (Chrome / Edge / Android)
    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    const updateConnectionInfo = () => {
      if (conn) {
        setEffectiveType(conn.effectiveType || null);
        const slowType = conn.effectiveType === "slow-2g" || conn.effectiveType === "2g";
        const highRtt = typeof conn.rtt === "number" && conn.rtt > 1500;
        setIsWeak(Boolean(slowType || highRtt || conn.saveData));
      }
    };

    updateConnectionInfo();
    if (conn) {
      conn.addEventListener("change", updateConnectionInfo);
    }

    const handleOnline = () => {
      setIsOnline(true);
      setWasOffline(true);
      // Auto-clear "wasOffline" restored indicator after 4 seconds
      if (restoreTimerRef.current) clearTimeout(restoreTimerRef.current);
      restoreTimerRef.current = setTimeout(() => {
        setWasOffline(false);
      }, 4000);
      // Confirm with quick ping
      checkConnection();
    };

    const handleOffline = () => {
      setIsOnline(false);
      setIsWeak(false);
      if (restoreTimerRef.current) clearTimeout(restoreTimerRef.current);
    };

    const handleQueueChange = () => {
      try {
        setOfflineQueueCount(getOfflineQueue().length);
      } catch {
        setOfflineQueueCount(0);
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("nsyu-offline-queue-changed", handleQueueChange);

    // Initial queue count check
    handleQueueChange();

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("nsyu-offline-queue-changed", handleQueueChange);
      if (conn) {
        conn.removeEventListener("change", updateConnectionInfo);
      }
      if (restoreTimerRef.current) {
        clearTimeout(restoreTimerRef.current);
      }
    };
  }, [checkConnection]);

  const quality: NetworkQuality = !isOnline ? "offline" : isWeak ? "weak" : "online";

  return {
    isOnline,
    isWeak,
    quality,
    wasOffline,
    rttMs,
    effectiveType,
    offlineQueueCount,
    checkConnection,
  };
}
