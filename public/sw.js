/**
 * Hand-rolled service worker.
 *
 * Three caching strategies, picked by what the request is for:
 *  - App shell / pages: network-first, falling back to cache. A basement gym with no signal
 *    should open the app instantly; a good connection should still show fresh data.
 *  - Exercise images: cache-first and permanent. They're immutable public-domain stills.
 *  - Mutating API calls: never cached — those go through the IndexedDB write queue instead,
 *    which is what actually guarantees no lost sets.
 */
const VERSION = "v1";
const SHELL_CACHE = `minmax-shell-${VERSION}`;
const IMAGE_CACHE = `minmax-images-${VERSION}`;
const PAGE_CACHE = `minmax-pages-${VERSION}`;

const SHELL_ASSETS = ["/", "/train/session", "/body", "/manifest.webmanifest", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      // A single missing asset must not fail the whole install.
      .then((cache) => Promise.allSettled(SHELL_ASSETS.map((asset) => cache.add(asset))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL_CACHE, IMAGE_CACHE, PAGE_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !keep.has(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return; // writes belong to the offline queue, not the cache

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/exercise-image/")) {
    event.respondWith(cacheFirst(request, IMAGE_CACHE));
    return;
  }

  // Don't serve stale data for the app's own data reads.
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, PAGE_CACHE));
    return;
  }

  event.respondWith(cacheFirst(request, SHELL_CACHE));
});

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return cached ?? Response.error();
  }
}

async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    const shell = await caches.match("/");
    if (shell) return shell;
    throw error;
  }
}
