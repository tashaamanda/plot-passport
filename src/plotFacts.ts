/**
 * src/plotFacts.ts
 *
 * Display-only facts about a plot polygon (area, centre, corner count), shared by the
 * capture panel and the verify page. NOT part of the signed passport.
 */
import area from "@turf/area";
import type { GeoJSONPolygon } from "./signer";

export interface PlotFacts {
  /** Geodesic area in hectares (turf area / 10 000). */
  areaHa: number;
  /** Area-weighted planar centroid of the ring in lon/lat degrees. */
  centre: { lat: number; lng: number };
  /** Distinct vertices; a repeated closing vertex is not counted. */
  corners: number;
}

/** Ring without the repeated closing vertex. */
function openRing(polygon: GeoJSONPolygon): [number, number][] {
  const ring = (polygon.coordinates?.[0] ?? []) as [number, number][];
  if (ring.length > 1) {
    const [fx, fy] = ring[0];
    const [lx, ly] = ring[ring.length - 1];
    if (fx === lx && fy === ly) return ring.slice(0, -1);
  }
  return ring;
}

/**
 * Centroid = area-weighted planar (shoelace) centroid of the ring, computed locally in
 * lon/lat. At plot scale the planar error is negligible. Falls back to the vertex mean
 * for a degenerate (zero-area) ring.
 */
function centroid(ring: [number, number][]): { lat: number; lng: number } {
  const n = ring.length;
  // Work relative to the first vertex to keep the arithmetic well conditioned.
  const [ox, oy] = ring[0];
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const x0 = ring[i][0] - ox;
    const y0 = ring[i][1] - oy;
    const x1 = ring[(i + 1) % n][0] - ox;
    const y1 = ring[(i + 1) % n][1] - oy;
    const cross = x0 * y1 - x1 * y0;
    a2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(a2) < 1e-18) {
    const mx = ring.reduce((s, p) => s + p[0], 0) / n;
    const my = ring.reduce((s, p) => s + p[1], 0) / n;
    return { lng: mx, lat: my };
  }
  return { lng: ox + cx / (3 * a2), lat: oy + cy / (3 * a2) };
}

export function computePlotFacts(polygon: GeoJSONPolygon): PlotFacts {
  const ring = openRing(polygon);
  if (ring.length < 3) throw new Error("A plot must have at least 3 points");
  const closed = [...ring, ring[0]];
  const areaM2 = area({ type: "Polygon", coordinates: [closed] });
  return { areaHa: areaM2 / 10000, centre: centroid(ring), corners: ring.length };
}

/** Real minus sign (U+2212) for negatives, display only; never "−0.00000". */
function coord(v: number): string {
  const s = v.toFixed(5);
  if (Number(s) === 0) return (0).toFixed(5);
  return s.startsWith("-") ? `\u2212${s.slice(1)}` : s;
}

const AREA_FORMAT = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function formatArea(areaHa: number): string {
  return `${AREA_FORMAT.format(areaHa)} ha`;
}

export function formatCentre(c: { lat: number; lng: number }): string {
  return `${coord(c.lat)}, ${coord(c.lng)}`;
}
