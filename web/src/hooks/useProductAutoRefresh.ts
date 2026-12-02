import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "../store/authStore";

/**
 * How often product details (price, stock, new products) are fetched again
 * while a product screen is open. Set by the shop owner in Settings → Shop
 * (shop.settings.productRefreshMinutes). 0 means off.
 */
export const PRODUCT_REFRESH_OPTIONS = [0, 1, 2, 5, 10, 15, 30, 60] as const;
export const DEFAULT_PRODUCT_REFRESH_MINUTES = 5;

export function productRefreshMinutes(settings: unknown): number {
  const raw = (settings as any)?.productRefreshMinutes;
  if (raw === undefined || raw === null || raw === "") return DEFAULT_PRODUCT_REFRESH_MINUTES;
  const n = Number(raw);
  return (PRODUCT_REFRESH_OPTIONS as readonly number[]).includes(n) ? n : DEFAULT_PRODUCT_REFRESH_MINUTES;
}

/**
 * Calls `refresh` every N minutes (the shop's setting) while the tab is visible.
 * Returns when product details were last fetched; pages call `markRefreshed()`
 * after every successful product load (first load, manual or automatic).
 */
export function useProductAutoRefresh(refresh: () => unknown) {
  const minutes = useAuthStore((s) => productRefreshMinutes(s.activeShop?.settings));
  const latest = useRef(refresh);
  latest.current = refresh;
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const markRefreshed = useCallback(() => setLastRefreshed(new Date()), []);

  useEffect(() => {
    if (!minutes) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") latest.current();
    }, minutes * 60_000);
    return () => window.clearInterval(id);
  }, [minutes]);

  return { minutes, lastRefreshed, markRefreshed };
}
