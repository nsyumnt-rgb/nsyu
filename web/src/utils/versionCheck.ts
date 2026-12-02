/**
 * Notices when a newer version of the website has been deployed while a tab
 * is open, and offers a one-tap refresh. It never reloads by itself, so a
 * bill, form or cart being worked on is never lost (carts are saved anyway).
 *
 * The build writes version.json next to index.html (see vite.config.ts). It
 * is fetched with cache: "no-store", so neither the browser cache, GitHub
 * Pages' 10-minute cache nor the service worker can hide a new deploy.
 */
declare const __APP_VERSION__: string;

const CHECK_EVERY_MS = 10 * 60 * 1000;
const BANNER_ID = "nsyu-update-banner";

let lastCheck = 0;
let shown = false;

async function fetchDeployedVersion(): Promise<string | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.version === "string" ? data.version : null;
  } catch {
    return null; // offline or blocked: try again later
  }
}

function showBanner() {
  if (shown || document.getElementById(BANNER_ID)) return;
  shown = true;
  const bar = document.createElement("div");
  bar.id = BANNER_ID;
  bar.setAttribute("role", "status");
  // phones: sit above the bottom navigation bar
  const bottom = window.innerWidth < 768 ? "calc(84px + env(safe-area-inset-bottom))" : "16px";
  bar.style.cssText =
    `position:fixed;left:50%;bottom:${bottom};transform:translateX(-50%);z-index:2147483000;` +
    "display:flex;align-items:center;gap:12px;width:max-content;max-width:min(440px, calc(100vw - 32px));box-sizing:border-box;" +
    "padding:10px 12px 10px 16px;border-radius:14px;background:#064E3B;color:#fff;" +
    "font:600 13px/1.3 'Plus Jakarta Sans',system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25)";
  const text = document.createElement("span");
  text.textContent = "A new version of NSYU is available.";
  text.style.cssText = "flex:1 1 auto;min-width:0";
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.textContent = "Refresh";
  refresh.style.cssText =
    "flex:none;border:0;border-radius:10px;padding:7px 12px;background:#34D399;color:#064E3B;font:inherit;cursor:pointer";
  refresh.onclick = () => window.location.reload();
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Dismiss");
  close.textContent = "✕";
  close.style.cssText = "flex:none;border:0;background:transparent;color:#A7F3D0;font:inherit;cursor:pointer;padding:4px";
  close.onclick = () => bar.remove();
  bar.append(text, refresh, close);
  document.body.appendChild(bar);
}

async function check() {
  if (shown || document.visibilityState !== "visible") return;
  if (Date.now() - lastCheck < 60_000) return;
  lastCheck = Date.now();
  const deployed = await fetchDeployedVersion();
  if (deployed && deployed !== __APP_VERSION__) {
    showBanner();
    // let the service worker pick up its own new version too
    navigator.serviceWorker?.getRegistration?.().then((r) => r?.update()).catch(() => {});
  }
}

export function installVersionCheck() {
  if (import.meta.env.DEV) return;
  document.addEventListener("visibilitychange", () => void check());
  window.addEventListener("focus", () => void check());
  window.addEventListener("online", () => void check());
  setInterval(() => void check(), CHECK_EVERY_MS);
  setTimeout(() => void check(), 30_000);
}
