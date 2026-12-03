/**
 * Task 11.2 — run the real ForestScreener on the 20 synthetic plots.
 * Only the tile source is stubbed (reads committed GeoTIFFs from disk).
 *
 * Run: RUN_SCREENER_EVIDENCE=1 npx vitest run scripts/run-screener-on-plots.test.ts
 * Skipped otherwise so the normal suite does not rewrite evidence files.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");
const file = (p: string) => {
  const b = readFileSync(resolve(root, p));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

vi.mock("../src/tileManager", () => ({
  tilesReady: async () => true,
  getTileBuffer: async (id: "hansen" | "jrc") =>
    file(id === "hansen" ? "public/tiles/hansen_kintamani.tif" : "public/tiles/jrc_kintamani.tif"),
}));

describe.skipIf(!process.env.RUN_SCREENER_EVIDENCE)("screener on 20 plots", () => {
  it("records results", async () => {
    const { forestScreener } = await import("../src/forestScreener");
    const fc = JSON.parse(readFileSync(resolve(root, "evidence/synthetic-plots.geojson"), "utf8"));
    const results = [];
    for (const f of fc.features) {
      const r = await forestScreener.screen(f.geometry);
      results.push({
        plot_id: f.id,
        status: r.status,
        label: r.label,
        loss_area_fraction: r.loss_area_fraction,
        loss_pixel_count: r.loss_pixel_count,
        total_pixel_count: r.total_pixel_count,
        durationMs: Math.round(r.durationMs * 100) / 100,
        datasets: r.datasets,
      });
    }
    const out = {
      name: fc.name,
      generated_by: "scripts/run-screener-on-plots.test.ts (real ForestScreener, tiles read from disk)",
      datasets: { hansen: "GFC-2024-v1.12", jrc: "JRC/GFC2020/V4" },
      results,
    };
    writeFileSync(resolve(root, "evidence/app-screening-results.json"), JSON.stringify(out, null, 2) + "\n");
    const md = [
      `# App screening results — ${fc.name}`,
      "",
      "Datasets: Hansen GFC-2024-v1.12, JRC/GFC2020/V4",
      "",
      "| plot_id | status | loss_area_fraction | loss_px | total_px | durationMs |",
      "|---|---|---|---|---|---|",
      ...results.map(
        (r) =>
          `| ${r.plot_id} | ${r.status} | ${r.loss_area_fraction} | ${r.loss_pixel_count} | ${r.total_pixel_count} | ${r.durationMs} |`
      ),
      "",
    ].join("\n");
    writeFileSync(resolve(root, "evidence/app-screening-results.md"), md);
    expect(results).toHaveLength(20);
  });
});
