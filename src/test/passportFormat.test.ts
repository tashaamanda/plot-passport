/**
 * Guards the signed passport format: the UX/geo work (plot facts, overlay, coverage guard)
 * must not add, remove or rename any signed field, and sign -> verify must still hold.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { createSigner, _resetSignerState, type GeoJSONPolygon } from "../signer";
import { createVerifier } from "../verifier";
import { _resetAdapterCache } from "../crypto/adapter";

const POLYGON: GeoJSONPolygon = {
  type: "Polygon",
  coordinates: [[[115.2, -8.271], [115.201, -8.271], [115.201, -8.272], [115.2, -8.272], [115.2, -8.271]]],
};
const SCREENING = {
  status: "loss_detected" as const,
  label: "Possible forest loss since 2020 detected — pre-check only",
  datasets: { hansen: "GFC-2024-v1.12", jrc: "JRC/GFC2020/V4" },
  loss_pixel_count: 3,
  total_pixel_count: 12,
  loss_area_fraction: 0.25,
  durationMs: 1,
};

describe("passport format is unchanged", () => {
  beforeEach(async () => {
    _resetSignerState();
    _resetAdapterCache();
    await new Promise<void>((res) => {
      const req = indexedDB.deleteDatabase("plot-passport-db");
      req.onsuccess = req.onerror = req.onblocked = () => res();
    });
  });

  it("has exactly the original field list, signs and verifies, and rejects an altered copy", async () => {
    const passport = await createSigner().sign(POLYGON, SCREENING);
    expect(Object.keys(passport).sort()).toEqual([
      "cooperative", "geometry", "id", "public_key", "screening_area", "screening_datasets",
      "screening_label", "screening_result", "signature", "signer_label", "timestamp",
    ]);
    expect(Object.keys(passport.screening_area).sort()).toEqual(["loss_area_fraction", "loss_pixel_count", "total_pixel_count"]);
    const verifier = createVerifier([passport.public_key]);
    expect((await verifier.verify(JSON.stringify(passport))).valid).toBe(true);
    const altered = { ...passport, geometry: { ...passport.geometry, coordinates: [[[115.2, -8.271], [115.21, -8.271], [115.21, -8.272], [115.2, -8.272], [115.2, -8.271]]] } };
    expect((await verifier.verify(JSON.stringify(altered))).valid).toBe(false);
  }, 60_000);
});
