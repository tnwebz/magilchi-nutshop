/**
 * Service Worker for NutShop POS offline support.
 * Caches app shell, enables offline billing.
 */

const CACHE_VERSION = "v1";
const SHELL_CACHE = `nutshop-shell-${CACHE_VERSION}`;
const DYNAMIC_CACHE = `nutshop-dynamic-${CACHE_VERSION}`;

const SHELL_ASSETS = [
  "/",
  "/billing",
  "/dashboard",
  "/manifest.json",
  "/offline.html",
];

// API patterns that should NOT be cached
const NO_CACHE_PATTERNS = [
  /\/api\/auth/,
  /\/api\/admin/,
  /\/api\/sync/,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => {
      return cache.addAll(SHELL_ASSETS).catch(() => {
        // Ignore failures during install — shell will be cached on first load
      });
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

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Skip cross-origin requests
  if (url.origin !== location.origin) return;

  // Skip sensitive API routes
  if (NO_CACHE_PATTERNS.some((p) => p.test(url.pathname))) return;

  // For navigation requests: network first, fall back to cached shell
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match("/offline.html").then((r) => r ?? new Response("Offline"))
      )
    );
    return;
  }

  // For API data requests: network first, no cache
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(event.request).catch(() => new Response(JSON.stringify({ error: "offline" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }))
    );
    return;
  }

  // For static assets: cache first
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(DYNAMIC_CACHE).then((c) => c.put(event.request, clone));
        }
        return response;
      });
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
