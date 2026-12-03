/**
 * Confirms the two "Demo locations" against the REAL screener and the real tiles in
 * public/tiles (only the tile source is read from disk instead of the browser cache).
 * Follows the capture flow: validatePolygon -> coverage guard -> forestScreener.screen.
 * Skipped when the tiles cannot be read.
 *
 * Run: npx vitest run scripts/demo-locations.test.ts
 */
import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");
const HANSEN = resolve(root, "public/tiles/hansen_kintamani.tif");
const JRC = resolve(root, "public/tiles/jrc_kintamani.tif");
const haveTiles = existsSync(HANSEN) && existsSync(JRC);
const file = (p: string) => {
  const b = readFileSync(p);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

vi.mock("../src/tileManager", () => ({
  tilesReady: async () => true,
  getTileBuffer: async (id: "hansen" | "jrc") =>
    file(id === "hansen" ? resolve(__dirname, "../public/tiles/hansen_kintamani.tif") : resolve(__dirname, "../public/tiles/jrc_kintamani.tif")),
}));

/** Square plot of roughly `ha` hectares centred on lat/lng (closed GeoJSON ring). */
export function squareAround(lat: number, lng: number, ha: number) {
  const sideM = Math.sqrt(ha * 10000);
  const dLat = sideM / 2 / 110574;
  const dLng = sideM / 2 / (111320 * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat - dLat],
    [lng + dLng, lat + dLat],
    [lng - dLng, lat + dLat],
    [lng - dLng, lat - dLat],
  ];
  return { type: "Polygon" as const, coordinates: [ring] };
}

describe.skipIf(!haveTiles)("demo locations on the real tiles", () => {
  async function run(lat: number, lng: number, ha: number) {
    const { forestScreener } = await import("../src/forestScreener");
    const { validatePolygon } = await import("../src/mapModule");
    const { polygonCoverage } = await import("../src/coverage");
    const { computePlotFacts } = await import("../src/plotFacts");
    const polygon = squareAround(lat, lng, ha);
    expect(validatePolygon(polygon).valid).toBe(true);
    expect(polygonCoverage(polygon)).toBe("inside");
    const result = await forestScreener.screen(polygon);
    return { result, facts: computePlotFacts(polygon) };
  }

  it("Plot near forest loss -> loss_detected", async () => {
    const { DEMO_LOCATIONS } = await import("../src/config/demoLocations");
    const loc = DEMO_LOCATIONS[0];
    for (const ha of [1, 1.5, 2]) {
      const { result, facts } = await run(loc.lat, loc.lng, ha);
      console.log(`[loss] ${ha} ha plot (${facts.areaHa.toFixed(2)} ha): ${result.status} loss ${result.loss_pixel_count}/${result.total_pixel_count} fraction ${result.loss_area_fraction}`);
      expect(result.status).toBe("loss_detected");
    }
  });

  it("Plot in intact forest -> no_loss", async () => {
    const { DEMO_LOCATIONS } = await import("../src/config/demoLocations");
    const loc = DEMO_LOCATIONS[1];
    for (const ha of [1, 1.5, 2]) {
      const { result, facts } = await run(loc.lat, loc.lng, ha);
      console.log(`[intact] ${ha} ha plot (${facts.areaHa.toFixed(2)} ha): ${result.status} loss ${result.loss_pixel_count}/${result.total_pixel_count} fraction ${result.loss_area_fraction}`);
      expect(result.status).toBe("no_loss");
    }
  });

  it("Plot in intact forest is forest in the JRC 2020 baseline (not just empty land)", async () => {
    const { buildSatelliteData } = await import("../src/satelliteData");
    const { DEMO_LOCATIONS } = await import("../src/config/demoLocations");
    const { jrc } = await buildSatelliteData(file(HANSEN), file(JRC), false);
    const loc = DEMO_LOCATIONS[1];
    const poly = squareAround(loc.lat, loc.lng, 2).coordinates[0];
    const [x0, x1] = [poly[0][0], poly[1][0]];
    const [y0, y1] = [poly[0][1], poly[2][1]];
    let forest = 0;
    let total = 0;
    for (let lat = y0; lat <= y1; lat += jrc.res) {
      for (let lng = x0; lng <= x1; lng += jrc.res) {
        const v = jrc.data[Math.floor((jrc.north - lat) / jrc.res) * jrc.width + Math.floor((lng - jrc.west) / jrc.res)];
        total++;
        if (v === 1) forest++;
      }
    }
    console.log(`[intact] JRC forest pixels in the 2 ha plot: ${forest}/${total}`);
    expect(forest / total).toBeGreaterThan(0.9);
  });
});
