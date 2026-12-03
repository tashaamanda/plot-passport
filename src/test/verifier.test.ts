/**
 * src/test/verifier.test.ts
 *
 * Property-based tests for the Verifier module.
 *
 * Property 1: Tampered passport fails verification
 * Validates: Requirements 4.2, 7.3, 7.4
 *
 * Property 8: Known-key check correctness
 * Validates: Requirements 4.2, 4.8
 */

import { describe, it, beforeAll } from "vitest";
import * as fc from "fast-check";
import { createSigner, _resetSignerState, type PlotPassport } from "../signer";
import { createVerifier } from "../verifier";
import { canonicalise } from "../canonicalJSON";
import { KNOWN_KEYS } from "../config/knownKeys";
import {
  getCryptoAdapter,
  base64urlEncode,
  _resetAdapterCache,
} from "../crypto/adapter";
import {
  arbitraryValidPolygon,
  arbitraryScreeningResult,
  arbitraryMutation,
} from "./arbitraries";

const DB_NAME = "plot-passport-db";

function resetDB(): Promise<void> {
  _resetSignerState();
  _resetAdapterCache();
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

// One signer (and therefore one persisted key pair) shared across all runs.
let signer: ReturnType<typeof createSigner>;
let signerPublicKey: string;

beforeAll(async () => {
  await resetDB();
  signer = createSigner();
  signerPublicKey = await signer.getPublicKey();
});

// ---------------------------------------------------------------------------
// Property 1
// ---------------------------------------------------------------------------

describe("Property 1: Tampered passport fails verification", () => {
  // Feature: plot-passport, Property 1: tampered passport fails verification
  it("mutating any single signed field makes verify() return valid === false", async () => {
    const verifier = createVerifier([signerPublicKey]);

    await fc.assert(
      fc.asyncProperty(
        arbitraryValidPolygon(),
        arbitraryScreeningResult(),
        arbitraryMutation(),
        async (polygon, screening, mutate) => {
          const passport = await signer.sign(polygon, screening);

          // Sanity: the untampered passport verifies.
          const ok = await verifier.verify(JSON.stringify(passport));
          if (!ok.valid) return false;

          const tampered = mutate(passport);
          // The mutation must actually change the passport.
          if (JSON.stringify(tampered) === JSON.stringify(passport)) return false;

          const result = await verifier.verify(JSON.stringify(tampered));
          return result.valid === false;
        }
      ),
      { numRuns: 40 }
    );
  }, 120_000);
});

// ---------------------------------------------------------------------------
// Property 8
// ---------------------------------------------------------------------------

describe("Property 8: Known-key check correctness", () => {
  // Feature: plot-passport, Property 8: known-key check correctness
  it("knownKeyResult is true iff the signer's public key is in the known-keys list", async () => {
    const adapter = await getCryptoAdapter();
    // A fresh key pair that is never added to any known-keys list.
    const fresh = await adapter.generateKeyPair();

    async function signWithFreshKey(
      passport: PlotPassport
    ): Promise<PlotPassport> {
      const { signature: _s, ...rest } = passport;
      void _s;
      const unsigned = { ...rest, public_key: fresh.publicKeyB64 };
      const payload = new TextEncoder().encode(canonicalise(unsigned));
      const sig = await adapter.sign(fresh.privateKey, payload);
      return { ...unsigned, signature: base64urlEncode(sig) };
    }

    await fc.assert(
      fc.asyncProperty(
        fc.boolean(),
        arbitraryValidPolygon(),
        arbitraryScreeningResult(),
        async (useKnownKey, polygon, screening) => {
          const base = await signer.sign(polygon, screening);

          if (useKnownKey) {
            // Signed with the demo (test signer) key, which is in the list.
            const verifier = createVerifier([signerPublicKey]);
            const result = await verifier.verify(JSON.stringify(base));
            return result.valid === true && result.knownKeyResult === true;
          }

          // Signed with a fresh key that is not in the verifier's list.
          const passport = await signWithFreshKey(base);
          if (KNOWN_KEYS.includes(passport.public_key)) return false;
          if (passport.public_key === signerPublicKey) return false;
          const verifier = createVerifier([signerPublicKey, ...KNOWN_KEYS]);
          const result = await verifier.verify(JSON.stringify(passport));
          return result.valid === true && result.knownKeyResult === false;
        }
      ),
      { numRuns: 40 }
    );
  }, 120_000);
});
