/**
 * src/tileManager.ts
 *
 * TileManager — loads, caches, and retrieves the two pre-clipped GeoTIFF
 * tiles needed by ForestScreener.
 *
 * Tile binary data is stored in the Cache API under the cache named
 * "plot-passport-tiles-v3".  Lightweight version/timestamp metadata is
 * stored in an IndexedDB object store named "tile_meta" inside the shared
 * "plot-passport-db" database.
 *
 * Requirements: 1.1, 1.2, 2.5
 */

import { DATASETS } from "./config/datasets";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CACHE_NAME = "plot-passport-tiles-v3";
const DB_NAME = "plot-passport-db";
const DB_VERSION = 2; // bumped from 1 to add the "tile_meta" store
const STORE_TILE_META = "tile_meta";

// ---------------------------------------------------------------------------
// IndexedDB helpers (tile_meta store only)
// ---------------------------------------------------------------------------

/** Opens (or upgrades) the shared IndexedDB database and returns the connection. */
function openTileDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Use DB_VERSION 2 to ensure the tile_meta store exists.
    // The upgrade handler is additive — existing stores are left untouched.
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      // Create stores that may have been created by the signer at version 1.
      if (!db.objectStoreNames.contains("keys")) {
        db.createObjectStore("keys");
      }
      if (!db.objectStoreNames.contains("passports")) {
        db.createObjectStore("passports", { keyPath: "id" });
      }
      // New in version 2.
      if (!db.objectStoreNames.contains(STORE_TILE_META)) {
        db.createObjectStore(STORE_TILE_META);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Write tile metadata in its own read-write transaction. */
function writeTileMeta(
  db: IDBDatabase,
  id: "hansen" | "jrc",
  meta: { version: string; cachedAt: string }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TILE_META, "readwrite");
    const req = tx.objectStore(STORE_TILE_META).put(meta, id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/** Read tile metadata for a single id; returns undefined if absent. */
function readTileMeta(
  db: IDBDatabase,
  id: "hansen" | "jrc"
): Promise<{ version: string; cachedAt: string } | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TILE_META, "readonly");
    const req = tx.objectStore(STORE_TILE_META).get(id);
    req.onsuccess = () => resolve(req.result as { version: string; cachedAt: string } | undefined);
    req.onerror = () => reject(req.error);
  });
}

// ---------------------------------------------------------------------------
// TileManager implementation
// ---------------------------------------------------------------------------

/** Resolve a "public/..." tile path under the deployed base (e.g. /plot-passport/tiles/x.tif). */
function tileUrl(localPath: string): string {
  return `${import.meta.env.BASE_URL}${localPath.replace(/^public\//, "")}`;
}
/**
 * Load and cache both pre-clipped GeoTIFF tiles from the local bundle.
 *
 * For each tile in DATASETS:
 *   1. Fetch the binary from the local path (bundled in public/tiles/).
 *   2. Store the response clone in the Cache API under CACHE_NAME using
 *      the tile's cacheKey as the request URL.
 *   3. Record { version, cachedAt } in the tile_meta IndexedDB store.
 *
 * If a tile fetch fails (e.g. the .tif file has not yet been committed),
 * the error is logged and execution continues so that one failure does not
 * prevent the other tile from being cached.
 */

export async function loadTiles(): Promise<void> {
  const cache = await caches.open(CACHE_NAME);
  const db = await openTileDB();

  const entries = [
    { id: "hansen" as const, ...DATASETS.hansen },
    { id: "jrc" as const, ...DATASETS.jrc },
  ];

  await Promise.all(
    entries.map(async ({ id, localPath, version, cacheKey }) => {
      try {
        const response = await fetch(tileUrl(localPath));
        if (!response.ok) {
          console.warn(
            `[TileManager] Failed to fetch ${localPath}: HTTP ${response.status}`
          );
          return;
        }
        // Cache API needs to store the response body; clone before consuming.
        await cache.put(cacheKey, response.clone());
        // Write version metadata.
        await writeTileMeta(db, id, {
          version,
          cachedAt: new Date().toISOString(),
        });
      } catch (err) {
        console.error(`[TileManager] Error loading tile "${id}" (${localPath}):`, err);
      }
    })
  );

  db.close();
}

/**
 * Returns true if both tile cache entries are present in the Cache API.
 */
export async function tilesReady(): Promise<boolean> {
  const cache = await caches.open(CACHE_NAME);
  const [hansenEntry, jrcEntry] = await Promise.all([
    cache.match(DATASETS.hansen.cacheKey),
    cache.match(DATASETS.jrc.cacheKey),
  ]);
  return hansenEntry !== undefined && jrcEntry !== undefined;
}

/**
 * Open the cached tile and return its body as an ArrayBuffer for geotiff.js.
 * Throws if the tile is not cached.
 */
export async function getTileBuffer(id: "hansen" | "jrc"): Promise<ArrayBuffer> {
  const { cacheKey } = DATASETS[id];
  const cache = await caches.open(CACHE_NAME);
  const response = await cache.match(cacheKey);
  if (!response) {
    throw new Error(
      `[TileManager] Tile "${id}" is not cached. Call loadTiles() first.`
    );
  }
  return response.arrayBuffer();
}

/**
 * Read version metadata for both tiles from IndexedDB.
 * Returns a record keyed by tile id ("hansen" / "jrc") with the version
 * string as the value.  Missing entries are reported as "unknown".
 */
export async function getTileVersions(): Promise<Record<string, string>> {
  const db = await openTileDB();
  const [hansenMeta, jrcMeta] = await Promise.all([
    readTileMeta(db, "hansen"),
    readTileMeta(db, "jrc"),
  ]);
  db.close();
  return {
    hansen: hansenMeta?.version ?? "unknown",
    jrc: jrcMeta?.version ?? "unknown",
  };
}

// ---------------------------------------------------------------------------
// Convenience re-export (named TileManager object for callers that prefer it)
// ---------------------------------------------------------------------------

export const TileManager = {
  loadTiles,
  tilesReady,
  getTileBuffer,
  getTileVersions,
};
