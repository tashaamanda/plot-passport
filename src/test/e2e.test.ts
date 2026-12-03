/**
 * src/test/e2e.test.ts
 *
 * End-to-end integration: screen -> sign -> QR -> verify -> tamper -> verify.
 * Validates: Requirements 7.1, 7.2, 7.3
 *
 * Tile data: the committed, pre-clipped Kintamani GeoTIFFs are served through a
 * mocked TileManager (no Cache API / network). All plots are synthetic demo data.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("qrcode", () => ({
  default: { toCanvas: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock("../tileManager", () => {
  const read = (name: string): ArrayBuffer => {
    const buf = readFileSync(resolve(process.cwd(), "public/tiles", name));
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  };
  return {
    tilesReady: vi.fn().mockResolvedValue(true),
    getTileBuffer: vi.fn(async (id: "hansen" | "jrc") =>
      read(id === "hansen" ? "hansen_kintamani.tif" : "jrc_kintamani.tif")
    ),
  };
});

import { createForestScreener } from "../forestScreener";
import { createSigner, _resetSignerState, type GeoJSONPolygon } from "../signer";
import { createVerifier } from "../verifier";
import { createQRModule } from "../qrModule";
import { _resetAdapterCache } from "../crypto/adapter";

const DB_NAME = "plot-passport-db";

function resetDB(): Promise<void> {
  _resetSignerState();
  _resetAdapterCache();
  return new Promise((res, rej) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => res();
    req.onerror = () => rej(req.error);
    req.onblocked = () => res();
  });
}

// Small synthetic plot inside the Kintamani bbox (8.5°S–8.0°S, 114.8°E–115.6°E).
const POLYGON: GeoJSONPolygon = {
  type: "Polygon",
  coordinates: [
    [
      [115.2, -8.25],
      [115.204, -8.25],
      [115.204, -8.254],
      [115.2, -8.254],
      [115.2, -8.25],
    ],
  ],
};

describe("End-to-end: screen -> sign -> QR -> verify", () => {
  beforeEach(async () => {
    await resetDB();
  });

  it("verifies a freshly signed passport and rejects one with a mutated coordinate", async () => {
    // 1. Screen with tile data.
    const screening = await createForestScreener().screen(POLYGON);
    expect(screening.status).not.toBe("unavailable");
    expect(screening.total_pixel_count).toBeGreaterThan(0);
    expect(screening.loss_pixel_count).toBeLessThanOrEqual(screening.total_pixel_count);
    expect(screening.loss_area_fraction).toBeGreaterThanOrEqual(0);
    expect(screening.loss_area_fraction).toBeLessThanOrEqual(1);

    // 2. Sign.
    const passport = await createSigner().sign(POLYGON, screening);
    expect(passport.cooperative).toBe("Koperasi Kopi Demo Kintamani — demo data");
    expect(passport.screening_area).toEqual({
      loss_area_fraction: screening.loss_area_fraction,
      loss_pixel_count: screening.loss_pixel_count,
      total_pixel_count: screening.total_pixel_count,
    });

    // 3. QR render (qrcode mocked; canvas is a happy-dom element).
    const qr = createQRModule();
    const canvas = document.createElement("canvas");
    expect(await qr.tryRenderQR(passport, canvas)).toBe(true);

    // 4. Verify the serialised passport.
    const json = qr.toJSON(passport);
    const verifier = createVerifier([passport.public_key]);
    const ok = await verifier.verify(json);
    expect(ok.valid).toBe(true);
    expect(ok.errorMessage).toBeNull();
    expect(ok.knownKeyResult).toBe(true);

    // 5. Mutate one coordinate and verify again.
    const tampered = JSON.parse(json);
    tampered.geometry.coordinates[0][0][0] += 0.001;
    const bad = await verifier.verify(JSON.stringify(tampered));
    expect(bad.valid).toBe(false);
    expect(bad.errorMessage).toBeTruthy();
    expect(JSON.stringify(bad)).not.toMatch(/EUDR compliant/i);
  }, 60_000);

  it("verifies a passport built from a known mock ScreeningResult", async () => {
    const screening = {
      status: "loss_detected" as const,
      label: "Possible forest loss since 2020 detected — pre-check only",
      datasets: { hansen: "GFC-2024-v1.12", jrc: "JRC/GFC2020/V4" },
      loss_pixel_count: 3,
      total_pixel_count: 12,
      loss_area_fraction: 0.25,
      durationMs: 1,
    };
    const passport = await createSigner().sign(POLYGON, screening);
    const verifier = createVerifier([]);
    const res = await verifier.verify(JSON.stringify(passport));
    expect(res.valid).toBe(true);
    expect(res.knownKeyResult).toBe(false);

    const tampered = { ...passport, screening_area: { ...passport.screening_area, loss_pixel_count: 0 } };
    expect((await verifier.verify(JSON.stringify(tampered))).valid).toBe(false);
  }, 60_000);
});
