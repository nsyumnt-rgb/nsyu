/**
 * After a new deploy the old hashed files (e.g. assets/CustomersHub-XXXX.js)
 * are removed. A tab that still runs the previous version then fails with
 * "Failed to fetch dynamically imported module". Reloading once picks up the
 * new version. A short guard stops a reload loop if the file is really gone.
 */

const KEY = "nsyu.staleBuildReloadAt";
const GUARD_MS = 30_000;

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Loading chunk [\w-]+ failed|Loading CSS chunk/i;

export function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? "");
  return CHUNK_ERROR.test(msg);
}

/** Reloads the page once to load the latest version. Returns false if it just did. */
export function reloadForNewVersion(): boolean {
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(KEY) || 0);
  } catch {
    /* storage blocked: still reload once per page load */
  }
  if (Date.now() - last < GUARD_MS) return false;
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
  window.location.reload();
  return true;
}

/** Listens for failed page-file loads anywhere in the app. */
export function installStaleBuildRecovery() {
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadForNewVersion()) event.preventDefault();
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (isChunkLoadError(event.reason) && reloadForNewVersion()) event.preventDefault();
  });
}
