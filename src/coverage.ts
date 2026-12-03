/**
 * src/coverage.ts
 *
 * Coverage guard: a plot may only be screened when every corner lies inside the
 * cached satellite data area (COVERAGE_BBOX). Outside it the rasters hold no data,
 * so a "no loss" answer would be meaningless. Pure functions, no tile access.
 */
import { COVERAGE_BBOX, DATASETS } from "./config/datasets";
import type { GeoJSONPolygon, ScreeningResultInput } from "./signer";

export const NO_DATA_MESSAGE =
  "No satellite data for this area. Download this region's data over Wi-Fi first.";

export type CoverageState = "inside" | "partial" | "outside";

/**
 * Boundary rule: the bbox edges are INCLUSIVE. A corner exactly on the west, east,
 * south or north edge counts as inside (the tiles' outermost pixels end on that edge).
 * Because the coverage area is a rectangle (convex), a polygon whose corners are all
 * inside is entirely inside.
 */
export function pointInCoverage(lng: number, lat: number): boolean {
  return (
    lng >= COVERAGE_BBOX.west &&
    lng <= COVERAGE_BBOX.east &&
    lat >= COVERAGE_BBOX.south &&
    lat <= COVERAGE_BBOX.north
  );
}

/** inside: all corners covered; outside: none covered; partial: some but not all. */
export function polygonCoverage(polygon: GeoJSONPolygon): CoverageState {
  const ring = polygon.coordinates?.[0] ?? [];
  if (ring.length === 0) return "outside";
  const flags = ring.map(([lng, lat]) => pointInCoverage(lng, lat));
  if (flags.every(Boolean)) return "inside";
  return flags.some(Boolean) ? "partial" : "outside";
}

/** Result used when a plot is not screened for lack of data. Status "unavailable" keeps signing blocked. */
export function noDataResult(): ScreeningResultInput {
  return {
    status: "unavailable",
    label: NO_DATA_MESSAGE,
    datasets: { hansen: DATASETS.hansen.version, jrc: DATASETS.jrc.version },
    loss_pixel_count: 0,
    total_pixel_count: 0,
    loss_area_fraction: 0,
    durationMs: 0,
  };
}
