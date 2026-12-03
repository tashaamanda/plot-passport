/**
 * src/test/signer.test.ts
 *
 * Property-based tests for the Signer module.
 *
 * Property 2: Sign-then-verify round trip
 * Validates: Requirements 3.2, 4.2, 7.2
 *
 * Property 3: Passport structural completeness
 * Validates: Requirements 3.1, 2.6
 *
 * Property 7: Passport persistence round trip
 * Validates: Requirements 3.4
 */

import { describe, it, beforeEach } from "vitest";
import * as fc from "fast-check";
import { createSigner, _resetSignerState } from "../signer";
import { canonicalise } from "../canonicalJSON";
import { getCryptoAdapter, base64urlDecode, _resetAdapterCache } from "../crypto/adapter";
import { arbitraryValidPolygon, arbitraryScreeningResult } from "./arbitraries";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DB_NAME = "plot-passport-db";

/** Open "plot-passport-db" and read back a passport by id. */
function readPassportFromIDB(id: string): Promise<Record<string, unknown> | undefined> {
  return new Promise((resolve, reject) => {
    // Use the same version as signer and tileManager (version 2 adds tile_meta).
    const req = indexedDB.open(DB_NAME, 2);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("passports")) {
        db.close();
        resolve(undefined);
        return;
      }
      const tx = db.transaction("passports", "readonly");
      const getReq = tx.objectStore("passports").get(id);
      getReq.onsuccess = () => {
        db.close();
        resolve(getReq.result as Record<string, unknown> | undefined);
      };
      getReq.onerror = () => {
        db.close();
        reject(getReq.error);
      };
    };
    req.onerror = () => reject(req.error);
  });
}

/**
 * Close any open signer DB connections, then delete the database.
 * Must close connections first to avoid the IDB "blocked" state.
 */
function resetDB(): Promise<void> {
  // 1. Close the signer's cached connection so deleteDatabase is not blocked.
  _resetSignerState();
  // 2. Also reset the adapter detection cache so each test starts fresh.
  _resetAdapterCache();

  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    // Resolve on blocked too — it means there's another open connection we
    // didn't track; the delete will proceed once that closes.
    req.onblocked = () => resolve();
  });
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(async () => {
  await resetDB();
});

// ---------------------------------------------------------------------------
// Property 2: Sign-then-verify round trip
// ---------------------------------------------------------------------------

describe("Property 2: Sign-then-verify round trip", () => {
  /**
   * Validates: Requirements 3.2, 4.2, 7.2
   *
   * For every (polygon, screening) pair:
   *   1. Create a fresh signer and produce a signed passport.
   *   2. Reconstruct the signed payload (canonical JSON without signature).
   *   3. Verify the signature using the adapter directly.
   *   4. Assert verification succeeds.
   */
  it("a signed passport's signature always verifies against its payload", async () => {
    await fc.assert(
      fc.asyncProperty(
        arbitraryValidPolygon(),
        arbitraryScreeningResult(),
        async (polygon, screening) => {
          await resetDB();

          const signer = createSigner();
          const passport = await signer.sign(polygon, screening);

          // Reconstruct the signed payload: passport minus signature.
          const { signature, ...passportWithoutSig } = passport;
          const json = canonicalise(passportWithoutSig);
          const payload = new TextEncoder().encode(json);

          // Decode the base64url-encoded public key and signature.
          const pubKeyBytes = base64urlDecode(passport.public_key);
          const sigBytes = base64urlDecode(signature);

          const adapter = await getCryptoAdapter();
          const valid = await adapter.verify(pubKeyBytes, sigBytes, payload);

          return valid === true;
        }
      ),
      { numRuns: 10 }
    );
  }, 60_000);
});

// ---------------------------------------------------------------------------
// Property 3: Passport structural completeness
// ---------------------------------------------------------------------------

describe("Property 3: Passport structural completeness", () => {
  /**
   * Validates: Requirements 3.1, 2.6
   *
   * Every passport produced by sign() must contain all required fields
   * with the correct types and values.
   */
  it("sign() always produces a passport with all required fields and correct types", async () => {
    await fc.assert(
      fc.asyncProperty(
        arbitraryValidPolygon(),
        arbitraryScreeningResult(),
        async (polygon, screening) => {
          await resetDB();
          const signer = createSigner();
          const passport = await signer.sign(polygon, screening);

          // id: UUIDv4 pattern
          if (typeof passport.id !== "string") return false;
          if (!/^[0-9a-f-]{36}$/.test(passport.id)) return false;

          // geometry
          if (passport.geometry.type !== "Polygon") return false;
          if (!Array.isArray(passport.geometry.coordinates)) return false;

          // screening_result
          const validResults = ["no_loss", "loss_detected", "unavailable"] as const;
          if (!validResults.includes(passport.screening_result)) return false;

          // screening_datasets
          if (typeof passport.screening_datasets.hansen !== "string") return false;
          if (passport.screening_datasets.hansen.length === 0) return false;
          if (typeof passport.screening_datasets.jrc !== "string") return false;
          if (passport.screening_datasets.jrc.length === 0) return false;

          // screening_area
          if (typeof passport.screening_area.loss_pixel_count !== "number") return false;
          if (typeof passport.screening_area.total_pixel_count !== "number") return false;
          if (typeof passport.screening_area.loss_area_fraction !== "number") return false;

          // timestamp: ISO 8601
          if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(passport.timestamp)) return false;

          // cooperative
          if (passport.cooperative !== "Koperasi Kopi Demo Kintamani — demo data") return false;

          // signer_label
          if (passport.signer_label !== "Koperasi Kopi Demo Kintamani — demo key") return false;

          // public_key and signature: non-empty strings
          if (typeof passport.public_key !== "string" || passport.public_key.length === 0) return false;
          if (typeof passport.signature !== "string" || passport.signature.length === 0) return false;

          return true;
        }
      ),
      { numRuns: 10 }
    );
  }, 60_000);
});

// ---------------------------------------------------------------------------
// Property 7: Passport persistence round trip
// ---------------------------------------------------------------------------

describe("Property 7: Passport persistence round trip", () => {
  /**
   * Validates: Requirements 3.4
   *
   * After sign() persists a passport to IndexedDB, reading it back by id
   * must yield the identical record.
   */
  it("a passport read back from IndexedDB equals the one returned by sign()", async () => {
    await fc.assert(
      fc.asyncProperty(
        arbitraryValidPolygon(),
        arbitraryScreeningResult(),
        async (polygon, screening) => {
          await resetDB();
          const signer = createSigner();
          const stored = await signer.sign(polygon, screening);

          const retrieved = await readPassportFromIDB(stored.id);
          if (retrieved === undefined) return false;

          return JSON.stringify(retrieved) === JSON.stringify(stored);
        }
      ),
      { numRuns: 10 }
    );
  }, 60_000);
});
