/**
 * src/signer.ts
 *
 * Signer — creates and persists signed PlotPassport records.
 *
 * Key management:
 *   - IndexedDB database: "plot-passport-db" (version 1)
 *   - Object stores: "keys" (inline key) and "passports" (keyPath: "id")
 *   - Ed25519 key pair stored under key "ed25519" in the "keys" store.
 *
 * On first sign(), a key pair is generated and persisted. All subsequent
 * calls reuse the stored key.
 *
 * IMPORTANT: IndexedDB transactions auto-commit if the event loop yields
 * without a pending request.  All async operations (crypto, etc.) must be
 * done OUTSIDE of open transactions.  Each IDB interaction is wrapped in its
 * own short-lived transaction to avoid TransactionInactiveError.
 */

import { canonicalise } from "./canonicalJSON";
import { getCryptoAdapter, base64urlEncode, type CryptoKeyOrBytes } from "./crypto/adapter";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GeoJSONPolygon {
  type: "Polygon";
  coordinates: [number, number][][];
}

export type ScreeningResultInput = {
  status: "no_loss" | "loss_detected" | "unavailable";
  label: string;
  datasets: { hansen: string; jrc: string };
  loss_pixel_count: number;
  total_pixel_count: number;
  loss_area_fraction: number;
  durationMs: number;
};

export interface PlotPassport {
  cooperative: string;
  geometry: GeoJSONPolygon;
  id: string;
  public_key: string;
  screening_area: {
    loss_area_fraction: number;
    loss_pixel_count: number;
    total_pixel_count: number;
  };
  screening_datasets: { hansen: string; jrc: string };
  screening_label: string;
  screening_result: "no_loss" | "loss_detected" | "unavailable";
  signature: string;
  signer_label: string;
  timestamp: string;
}

// The unsigned passport shape (all fields except signature).
type PassportWithoutSignature = Omit<PlotPassport, "signature">;

// Stored key record shape.
interface StoredKeyRecord {
  privateKey: CryptoKeyOrBytes;
  publicKeyB64: string;
}

// ---------------------------------------------------------------------------
// IndexedDB helpers
// ---------------------------------------------------------------------------

const DB_NAME = "plot-passport-db";
// Version 2 adds the "tile_meta" store (created by TileManager).
// The upgrade handler here is additive; both modules share the same DB.
const DB_VERSION = 2;
const STORE_KEYS = "keys";
const STORE_PASSPORTS = "passports";
const STORE_TILE_META = "tile_meta";

/** Cached open connection (reused across calls to avoid repeated open overhead). */
let cachedDB: IDBDatabase | null = null;

function openDB(): Promise<IDBDatabase> {
  if (cachedDB !== null) return Promise.resolve(cachedDB);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_KEYS)) {
        db.createObjectStore(STORE_KEYS); // inline key (no keyPath)
      }
      if (!db.objectStoreNames.contains(STORE_PASSPORTS)) {
        db.createObjectStore(STORE_PASSPORTS, { keyPath: "id" });
      }
      // Added at version 2 — TileManager uses this store.
      if (!db.objectStoreNames.contains(STORE_TILE_META)) {
        db.createObjectStore(STORE_TILE_META);
      }
    };

    request.onsuccess = () => {
      cachedDB = request.result;
      // If the database is force-closed externally (e.g. deleteDatabase), clear the cache.
      cachedDB.onclose = () => { cachedDB = null; };
      cachedDB.onversionchange = () => { cachedDB?.close(); cachedDB = null; };
      resolve(cachedDB);
    };
    request.onerror = () => reject(request.error);
  });
}

/**
 * Close the cached DB connection and reset all cached state.
 * Exported for use in tests: call before `indexedDB.deleteDatabase()` to
 * avoid the `blocked` state that occurs when live connections prevent deletion.
 */
export function _resetSignerState(): void {
  if (cachedDB !== null) {
    cachedDB.close();
    cachedDB = null;
  }
}

/**
 * Read the stored key record (or undefined) in its own read-only transaction.
 * Never yields across an async boundary while the transaction is open.
 */
function readKeyFromDB(db: IDBDatabase): Promise<StoredKeyRecord | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KEYS, "readonly");
    const req = tx.objectStore(STORE_KEYS).get("ed25519");
    req.onsuccess = () => resolve(req.result as StoredKeyRecord | undefined);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Write a key record in its own read-write transaction.
 * Called only after all async crypto work is complete.
 */
function writeKeyToDB(db: IDBDatabase, record: StoredKeyRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KEYS, "readwrite");
    const req = tx.objectStore(STORE_KEYS).put(record, "ed25519");
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Persist a completed passport in its own read-write transaction.
 * Called only after all async signing work is complete.
 */
function writePassportToDB(db: IDBDatabase, passport: PlotPassport): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PASSPORTS, "readwrite");
    const req = tx.objectStore(STORE_PASSPORTS).put(passport);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// ---------------------------------------------------------------------------
// Key management
// ---------------------------------------------------------------------------

async function getOrCreateKey(): Promise<StoredKeyRecord> {
  const db = await openDB();

  // Step 1: read in a synchronous-only transaction (no awaits inside).
  const existing = await readKeyFromDB(db);
  if (existing) return existing;

  // Step 2: generate key pair OUTSIDE any transaction (async crypto is fine here).
  const adapter = await getCryptoAdapter();
  const { privateKey, publicKeyB64 } = await adapter.generateKeyPair();
  const record: StoredKeyRecord = { privateKey, publicKeyB64 };

  // Step 3: write in a fresh transaction (no async gap inside the transaction).
  await writeKeyToDB(db, record);
  return record;
}

// ---------------------------------------------------------------------------
// Signer factory
// ---------------------------------------------------------------------------

export function createSigner() {
  /**
   * Sign a polygon + screening result, persist the passport, and return it.
   */
  async function sign(
    polygon: GeoJSONPolygon,
    screening: ScreeningResultInput
  ): Promise<PlotPassport> {
    // All async work (IDB reads, crypto) happens BEFORE we open any transaction.
    const { privateKey, publicKeyB64 } = await getOrCreateKey();
    const adapter = await getCryptoAdapter();

    // Build the unsigned passport (fields in alphabetical order for canonicalise).
    const passportWithoutSig: PassportWithoutSignature = {
      cooperative: "Koperasi Kopi Demo Kintamani — demo data",
      geometry: polygon,
      id: crypto.randomUUID(),
      public_key: publicKeyB64,
      screening_area: {
        loss_area_fraction: screening.loss_area_fraction,
        loss_pixel_count: screening.loss_pixel_count,
        total_pixel_count: screening.total_pixel_count,
      },
      screening_datasets: screening.datasets,
      screening_label: screening.label,
      screening_result: screening.status,
      signer_label: "Koperasi Kopi Demo Kintamani — demo key",
      timestamp: new Date().toISOString(),
    };

    const json = canonicalise(passportWithoutSig);
    const payload = new TextEncoder().encode(json);

    // All async crypto work done BEFORE the IDB write transaction.
    const sigBytes = await adapter.sign(privateKey, payload);
    const signature = base64urlEncode(sigBytes);

    const passport: PlotPassport = { ...passportWithoutSig, signature };

    // Persist — open a fresh transaction after all async work is done.
    const db = await openDB();
    await writePassportToDB(db, passport);

    return passport;
  }

  /** Return the base64url-encoded public key (generating it if needed). */
  async function getPublicKey(): Promise<string> {
    const { publicKeyB64 } = await getOrCreateKey();
    return publicKeyB64;
  }

  return { sign, getPublicKey };
}
