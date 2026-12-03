/**
 * src/test/verifier.unit.test.ts
 *
 * Unit tests for createVerifier() (task 16.1).
 */

import { describe, it, expect, beforeAll } from "vitest";
import { createSigner, _resetSignerState, type PlotPassport } from "../signer";
import { createVerifier, PARSE_ERROR, INCOMPLETE_ERROR } from "../verifier";
import { _resetAdapterCache } from "../crypto/adapter";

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

const polygon = {
  type: "Polygon" as const,
  coordinates: [
    [
      [115.0, -8.3],
      [115.1, -8.3],
      [115.1, -8.2],
      [115.0, -8.2],
      [115.0, -8.3],
    ] as [number, number][],
  ],
};

const screening = {
  status: "no_loss" as const,
  label: "No recent forest loss detected",
  datasets: { hansen: "GFC-2024-v1.12", jrc: "JRC/GFC2020/V4" },
  loss_pixel_count: 0,
  total_pixel_count: 100,
  loss_area_fraction: 0,
  durationMs: 0,
};

let signer: ReturnType<typeof createSigner>;
let passport: PlotPassport;

beforeAll(async () => {
  await resetDB();
  signer = createSigner();
  passport = await signer.sign(polygon, screening);
});

describe("Verifier unit tests", () => {
  it("verifies a passport produced by Signer.sign()", async () => {
    const result = await createVerifier([]).verify(JSON.stringify(passport));
    expect(result.valid).toBe(true);
    expect(result.errorMessage).toBeNull();
    expect(result.passport).toEqual(passport);
  });

  it("knownKeyResult is true when the signer's key is in the known-keys list", async () => {
    const verifier = createVerifier([await signer.getPublicKey()]);
    const result = await verifier.verify(JSON.stringify(passport));
    expect(result.valid).toBe(true);
    expect(result.knownKeyResult).toBe(true);
  });

  it("returns the parse error and null knownKeyResult for invalid JSON", async () => {
    const result = await createVerifier([]).verify("{not json");
    expect(result.valid).toBe(false);
    expect(result.errorMessage).toBe(PARSE_ERROR);
    expect(result.knownKeyResult).toBeNull();
  });

  it("returns the incomplete error when a required field is missing", async () => {
    const { id: _id, ...rest } = passport;
    void _id;
    const result = await createVerifier([]).verify(JSON.stringify(rest));
    expect(result.valid).toBe(false);
    expect(result.errorMessage).toBe(INCOMPLETE_ERROR);
  });

  it("returns the incomplete error for non-object JSON", async () => {
    const verifier = createVerifier([]);
    for (const input of ["42", "[]", "null", '"text"']) {
      const result = await verifier.verify(input);
      expect(result.valid).toBe(false);
      expect(result.errorMessage).toBe(INCOMPLETE_ERROR);
    }
  });

  it("returns valid === false when a signed field is modified", async () => {
    const tampered = { ...passport, cooperative: passport.cooperative + "x" };
    const result = await createVerifier([]).verify(JSON.stringify(tampered));
    expect(result.valid).toBe(false);
  });

  it("returns valid === false without throwing for a truncated signature", async () => {
    const truncated = { ...passport, signature: passport.signature.slice(0, 40) };
    const result = await createVerifier([]).verify(JSON.stringify(truncated));
    expect(result.valid).toBe(false);
  });

  it("returns valid === false without throwing for malformed base64url", async () => {
    const verifier = createVerifier([]);
    const badSig = { ...passport, signature: "!!!not*base64url!!!" };
    const badKey = { ...passport, public_key: "@@@@" };
    expect((await verifier.verify(JSON.stringify(badSig))).valid).toBe(false);
    expect((await verifier.verify(JSON.stringify(badKey))).valid).toBe(false);
  });
});
