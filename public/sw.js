/**
 * public/sw.js — Plot Passport Service Worker
 *
 * Responsibilities:
 *   1. On install: fetch both pre-clipped GeoTIFF tiles from the local
 *      bundle and store them in the Cache API so the app works offline.
 *   2. On fetch: serve tile requests from cache ONLY (503 if missing, never
 *      the network). Serve app-shell requests cache-first.
 *   2a. On install: precache the app shell listed in /precache-manifest.json
 *      (index.html, verify.html, built JS/CSS, lazy decoder chunks).
 *   3. After confirming both tiles are present, post a "tiles-ready"
 *      message to all connected clients.
 *
 * Requirements: 1.1, 1.2
 *
 * Note: this file is plain JavaScript (not TypeScript) because it is
 * served as a static asset and must run directly in the browser's
 * service-worker context without a build step.
 */

/* global self, caches, clients, fetch */

// ---------------------------------------------------------------------------
// Configuration (must match src/config/datasets.ts)
// ---------------------------------------------------------------------------

const CACHE_NAME = "plot-passport-tiles-v3";

/**
 * Build ID, stamped into this file by the `stampServiceWorker` plugin in
 * vite.config.ts on every build, so sw.js changes on every deploy and browsers
 * re-run install. Dev and unbuilt use the literal placeholder.
 */
const BUILD_ID = "__BUILD_ID__";

/** App-shell cache (HTML, JS/CSS, lazy geotiff decoder chunks), one per build. */
const SHELL_CACHE = `plot-passport-shell-${BUILD_ID}`;

/** Emitted at build time by the precacheManifest plugin in vite.config.ts. */
/**
 * Base path of the deployment, derived from the registration scope ("/" on
 * localhost, "/plot-passport/" on GitHub Pages). Always ends with "/".
 */
const BASE_PATH = new URL(self.registration.scope).pathname;
const MANIFEST_URL = BASE_PATH + "precache-manifest.json";

/** Tile specs — localPath must match the actual file locations in the bundle. */
const TILE_SPECS = [
  {
    id: "hansen",
    localPath: BASE_PATH + "tiles/hansen_kintamani.tif",
    cacheKey: "hansen-kintamani-GFC-2024-v1.12",
  },
  {
    id: "jrc",
    localPath: BASE_PATH + "tiles/jrc_kintamani.tif",
    cacheKey: "jrc-kintamani-GFC2020-V4",
  },
];

/** Filenames used to match tile requests in the fetch handler. */
const TILE_FILENAMES = new Set(["hansen_kintamani.tif", "jrc_kintamani.tif"]);

// ---------------------------------------------------------------------------
// Helper: notify all connected clients that tiles are ready
// ---------------------------------------------------------------------------

/**
 * Post { type: "tiles-ready" } to every window/tab that is using this SW.
 * Called once after confirming both tiles are present in the cache.
 */
async function notifyClientsReady() {
  const allClients = await clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of allClients) {
    client.postMessage({ type: "tiles-ready" });
  }
}

// ---------------------------------------------------------------------------
// Helper: check that both tiles are cached
// ---------------------------------------------------------------------------

async function bothTilesCached() {
  const cache = await caches.open(CACHE_NAME);
  const checks = await Promise.all(
    TILE_SPECS.map(({ cacheKey }) => cache.match(cacheKey))
  );
  return checks.every((entry) => entry !== undefined);
}

// ---------------------------------------------------------------------------
// Helper: fetch and cache a single tile
// ---------------------------------------------------------------------------

/**
 * Attempts to fetch a tile from its local path and store it in the Cache API.
 * On failure (tile file not yet committed / network error) the error is logged
 * but does not crash the service worker.
 *
 * @returns {Promise<boolean>} true if the tile was cached successfully.
 */
async function cacheTile(spec) {
  const cache = await caches.open(CACHE_NAME);

  // Skip if already cached.
  const existing = await cache.match(spec.cacheKey);
  if (existing) return true;

  try {
    const response = await fetch(spec.localPath);
    if (!response.ok) {
      console.warn(
        `[SW] Failed to fetch tile "${spec.id}" from ${spec.localPath}: HTTP ${response.status}`
      );
      return false;
    }
    await cache.put(spec.cacheKey, response);
    console.log(`[SW] Cached tile "${spec.id}" (${spec.cacheKey})`);
    return true;
  } catch (err) {
    // Network error or file not found — handled gracefully so the SW can
    // still activate and serve whatever is already cached.
    console.error(`[SW] Error caching tile "${spec.id}":`, err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Helper: precache the app shell from the build manifest
// ---------------------------------------------------------------------------

async function precacheShell() {
  try {
    const res = await fetch(MANIFEST_URL, { cache: "no-store" });
    if (!res.ok) return; // dev server: no manifest, nothing to precache
    const urls = await res.json();
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(
      urls.map(async (url) => {
        try {
          const r = await fetch(url, { cache: "reload" });
          if (r.ok) await cache.put(url, r);
        } catch (err) {
          console.warn(`[SW] Could not precache ${url}:`, err);
        }
      })
    );
  } catch (err) {
    console.warn("[SW] App-shell precache skipped:", err);
  }
}

// ---------------------------------------------------------------------------
// install event: cache both tiles, skip waiting to activate immediately
// ---------------------------------------------------------------------------

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // Attempt to pre-cache both tiles.
      await Promise.all([...TILE_SPECS.map(cacheTile), precacheShell()]);

      // Activate this SW immediately without waiting for existing clients
      // to close (important for the first-load tile-ready notification).
      await self.skipWaiting();
    })()
  );
});

// ---------------------------------------------------------------------------
// activate event: take control of all clients and notify if tiles are ready
// ---------------------------------------------------------------------------

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Claim all existing clients so the fetch handler is active immediately.
      // Remove outdated caches from earlier versions.
      const keep = new Set([CACHE_NAME, SHELL_CACHE]);
      for (const key of await caches.keys()) {
        if (key.startsWith("plot-passport-") && !keep.has(key)) {
          await caches.delete(key);
        }
      }

      await clients.claim();

      // If both tiles are already cached (e.g. this is a SW update), notify.
      if (await bothTilesCached()) {
        await notifyClientsReady();
      }
    })()
  );
});

// ---------------------------------------------------------------------------
// fetch event: serve tile requests from cache; fall through for everything else
// ---------------------------------------------------------------------------

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const filename = url.pathname.split("/").pop();

  // Tiles: cache only. Never fall through to the network (Offline Rule).
  if (TILE_FILENAMES.has(filename)) {
    const spec = TILE_SPECS.find((s) => s.localPath.endsWith(filename));
    if (!spec) return;
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(spec.cacheKey);
        return cached || new Response("Tile unavailable", { status: 503 });
      })()
    );
    return;
  }

  // App shell: cache-first, falling back to the network when not precached.
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached =
        (await cache.match(request, { ignoreSearch: true })) ||
        (request.mode === "navigate" &&
          (await cache.match(
            url.pathname === BASE_PATH + "verify.html" ? BASE_PATH + "verify.html" : BASE_PATH + "index.html"
          )));
      if (cached) return cached;
      return fetch(request);
    })()
  );
});

// ---------------------------------------------------------------------------
// message event: allow the page to request tile loading on demand
// ---------------------------------------------------------------------------

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "load-tiles") {
    event.waitUntil(
      (async () => {
        await Promise.all(TILE_SPECS.map(cacheTile));
        if (await bothTilesCached()) {
          await notifyClientsReady();
        }
      })()
    );
  }
});
