/**
 * Service Worker v2 for NutShop POS (Magilchi Nut) — Full Offline-First App.
 * Caches all app routes & static assets so the installed Desktop/Android app
 * opens and runs completely offline, backed by Dexie IndexedDB + auto-sync.
 */

const CACHE_VERSION = "v2";
const SHELL_CACHE = `nutshop-shell-${CACHE_VERSION}`;
const DYNAMIC_CACHE = `nutshop-dynamic-${CACHE_VERSION}`;

const APP_ROUTES = [
  "/",
  "/billing",
  "/dashboard",
  "/orders",
  "/products",
  "/inventory",
  "/analytics",
  "/settings",
  "/manifest.json",
  "/offline.html",
];

// API patterns that must NEVER be cached
const NO_CACHE_PATTERNS = [
  /\/api\/auth/,
  /\/api\/admin/,
  /\/api\/sync/,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      // Cache each route individually so one failure doesn't break install
      await Promise.allSettled(
        APP_ROUTES.map((route) =>
          cache.add(route).catch(() => {
            // Will be cached on first visit or via PRECACHE_ROUTES
          })
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== DYNAMIC_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "PRECACHE_ROUTES") {
    event.waitUntil(
      caches.open(SHELL_CACHE).then(async (cache) => {
        let cached = 0;
        for (const route of APP_ROUTES) {
          try {
            const res = await fetch(route, { cache: "no-cache" });
            if (res.ok) {
              await cache.put(route, res);
              cached++;
            }
          } catch {
            // Skip unreachable route
          }
        }
        const clients = await self.clients.matchAll();
        clients.forEach((client) =>
          client.postMessage({ type: "PRECACHE_COMPLETE", cached, total: APP_ROUTES.length })
        );
      })
    );
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (NO_CACHE_PATTERNS.some((p) => p.test(url.pathname))) return;

  // Navigation requests: network first, update cache, fall back to cached page (NOT offline.html)
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(url.pathname, clone));
          }
          return res;
        })
        .catch(async () => {
          const cachedExact = await caches.match(url.pathname);
          if (cachedExact) return cachedExact;
          const cachedBilling = await caches.match("/billing");
          if (cachedBilling) return cachedBilling;
          const cachedOffline = await caches.match("/offline.html");
          return cachedOffline ?? new Response("Offline", { status: 503 });
        })
    );
    return;
  }

  // API requests: network first, return clean JSON offline error
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(JSON.stringify({ error: "offline" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          })
      )
    );
    return;
  }

  // Static assets (_next/static, icons, fonts, images): cache first
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(DYNAMIC_CACHE).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => new Response("", { status: 504 }));
    })
  );
});

// Background sync support
self.addEventListener("sync", (event) => {
  if (event.tag === "sync-orders") {
    event.waitUntil(
      self.clients.matchAll().then((clients) => {
        clients.forEach((client) => client.postMessage({ type: "SYNC_REQUESTED" }));
      })
    );
  }
});
