import { useEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";

/**
 * The site keeps the address bar at just "nsyu.in". Pages are tracked in
 * memory (MemoryRouter) and each browser history entry stores the page it
 * belongs to, so Back / Forward and Refresh still land on the right page.
 *
 * Old links like nsyu.in/#/market/shop/ABC (shared on WhatsApp, emails)
 * still open that page; the "#/..." part is removed from the address bar.
 */

const CLEAN_URL = "/";

type EntryState = { nsyuPath?: string } | null;

function hashPath(): string | null {
  const h = window.location.hash;
  return h.startsWith("#/") ? h.slice(1) : null;
}

/** Which page to open when the site loads. */
export function getStartPath(): string {
  const fromHash = hashPath();
  if (fromHash) return fromHash;

  // Refresh or Back/Forward into the site: reopen the page of this entry.
  const saved = (window.history.state as EntryState)?.nsyuPath;
  if (saved && saved.startsWith("/")) return saved;

  // Dev server serves the app for any path (e.g. /market/search).
  const { pathname, search } = window.location;
  if (pathname !== "/" && pathname !== "/index.html") return pathname + search;

  return "/";
}

export default function AddressBarBridge() {
  const location = useLocation();
  const navType = useNavigationType();
  const navigate = useNavigate();
  const s = useRef({ first: true, fromBrowser: false, adoptPush: false });

  const path = location.pathname + location.search + location.hash;

  // Mirror in-app navigation into the browser history, keeping the URL clean.
  useEffect(() => {
    const st = s.current;
    const state = { nsyuPath: path };
    if (st.first || st.fromBrowser || st.adoptPush || navType !== "PUSH") {
      st.first = false;
      st.fromBrowser = false;
      st.adoptPush = false;
      window.history.replaceState(state, "", CLEAN_URL);
    } else {
      window.history.pushState(state, "", CLEAN_URL);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  useEffect(() => {
    // A "#/page" link or script changed the hash: open that page.
    const openHash = () => {
      const p = hashPath();
      if (!p) return false;
      window.history.replaceState({ nsyuPath: p }, "", CLEAN_URL);
      s.current.adoptPush = true;
      navigate(p);
      return true;
    };

    const onPop = (e: PopStateEvent) => {
      if (openHash()) return;
      const target = (e.state as EntryState)?.nsyuPath;
      if (!target) return;
      s.current.fromBrowser = true;
      navigate(target, { replace: true });
    };

    const onHashChange = () => {
      openHash();
    };

    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [navigate]);

  return null;
}
