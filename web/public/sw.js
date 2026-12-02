// NSYU PWA Service Worker
//
// Cache rules:
// - Pages (index.html): always asked from the network first ("no-cache"), so a
//   new deploy shows up right away. The saved copy is only used offline.
// - /assets/*: file names contain a content hash and never change, so they are
//   served from the cache once saved (safe to keep "forever").
// - version.json, /api/, Supabase, Render, APK downloads: never cached.
// - Other same-site files (icons, images): served from cache and refreshed
//   in the background.
// Bumping VERSION deletes every older NSYU cache on the next visit.
const VERSION = 'v4';
const STATIC_CACHE = `nsyu-static-${VERSION}`;
const RUNTIME_CACHE = `nsyu-runtime-${VERSION}`;
const MAX_RUNTIME_ENTRIES = 150;

const STATIC_ASSETS = [
  './index.html',
  './manifest.webmanifest',
  './favicon.png',
  './icon-192.png',
  './icon-512.png',
  './logo.png',
  './nsyu_logo.png',
  './offline.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      // 'reload' skips the browser's HTTP cache so we save the newest files
      .then((cache) => cache.addAll(STATIC_ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([STATIC_CACHE, RUNTIME_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trimRuntimeCache() {
  const cache = await caches.open(RUNTIME_CACHE);
  const keys = await cache.keys();
  // oldest first: drop the extras
  for (let i = 0; i < keys.length - MAX_RUNTIME_ENTRIES; i++) await cache.delete(keys[i]);
}

function saveCopy(request, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return;
  const copy = response.clone();
  caches.open(RUNTIME_CACHE)
    .then((cache) => cache.put(request, copy))
    .then(trimRuntimeCache)
    .catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Private / live data: never cached. Offline answer for API calls.
  if (url.pathname.includes('/api/') || url.hostname.includes('onrender.com') || url.hostname.includes('render.com') || url.hostname.includes('supabase.co')) {
    event.respondWith(
      fetch(req).catch(() => new Response(
        JSON.stringify({ success: false, message: 'You are currently offline. Please check connection.' }),
        { headers: { 'Content-Type': 'application/json' }, status: 503 }
      ))
    );
    return;
  }

  // Other sites (fonts, maps, etc.): let the browser handle them.
  if (url.origin !== self.location.origin) return;

  // Deploy marker and big downloads: straight to the network, never stored.
  if (url.pathname.endsWith('/version.json') || url.pathname.includes('/downloads/')) return;

  // Pages: network first, skipping the HTTP cache; offline → saved copy.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(STATIC_CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./index.html').then((m) => m || caches.match('./offline.html')))
    );
    return;
  }

  // Hashed build files never change: cache first.
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req).then((res) => {
        saveCopy(req, res);
        return res;
      }))
    );
    return;
  }

  // Everything else on this site: stale-while-revalidate.
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          saveCopy(req, res);
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
