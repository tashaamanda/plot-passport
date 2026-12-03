/**
 * Arbitrary generators for property-based tests.
 * Uses fast-check (fc).
 *
 * Generators are added here incrementally as each task requires them.
 * Task 4.2 adds: arbitraryPlotPassportData()
 */

import * as fc from "fast-check";

// ---------------------------------------------------------------------------
// GeoJSON helpers
// ---------------------------------------------------------------------------

/** A single WGS-84 coordinate pair [lon, lat] within the Kintamani bbox. */
const arbitraryCoordinate = (): fc.Arbitrary<[number, number]> =>
  fc.tuple(
    // fc.float requires 32-bit float boundaries — use Math.fround()
    fc.float({ min: Math.fround(114.8), max: Math.fround(115.6), noNaN: true }),
    fc.float({ min: Math.fround(-8.5), max: Math.fround(-8.0), noNaN: true })
  );

/**
 * A minimal closed polygon ring (≥ 4 coordinates where first === last).
 * Generates 3 distinct inner vertices, then closes the ring.
 * Note: not guaranteed to be non-self-intersecting; intended for data-shape
 * tests only (not polygon-validation tests).
 */
const arbitraryPolygonRing = (): fc.Arbitrary<[number, number][]> =>
  fc
    .tuple(
      arbitraryCoordinate(),
      arbitraryCoordinate(),
      arbitraryCoordinate()
    )
    .map(([a, b, c]) => [a, b, c, a]);

/** A GeoJSON Polygon with one outer ring. */
const arbitraryGeoJSONPolygon = (): fc.Arbitrary<{
  type: "Polygon";
  coordinates: [number, number][][];
}> =>
  arbitraryPolygonRing().map((ring) => ({
    type: "Polygon" as const,
    coordinates: [ring],
  }));

// ---------------------------------------------------------------------------
// PlotPassport data generator (task 4.2)
// ---------------------------------------------------------------------------

/**
 * Generates an arbitrary PlotPassport-shaped object for testing
 * canonicalise().  The signature and public_key are placeholder base64url
 * strings — cryptographic validity is not required for CanonicalJSON tests.
 *
 * Property 5 only requires that the structure is a valid JSON-serialisable
 * object, so we keep the generator simple.
 */
export const arbitraryPlotPassportData = (): fc.Arbitrary<Record<string, unknown>> =>
  fc
    .tuple(
      fc.uuid(),                              // id
      arbitraryGeoJSONPolygon(),              // geometry
      fc.constantFrom(
        "no_loss",
        "loss_detected",
        "unavailable"
      ),                                       // screening_result
      fc.string({ minLength: 1, maxLength: 80 }), // screening_label
      fc.record({
        hansen: fc.constant("GFC-2024-v1.12"),
        jrc: fc.constant("JRC/GFC2020/V4"),
      }),                                      // screening_datasets
      fc.record({
        loss_pixel_count: fc.nat(),
        total_pixel_count: fc.nat(),
        loss_area_fraction: fc.float({ min: Math.fround(0), max: Math.fround(1), noNaN: true }),
      }),                                      // screening_area
      fc.string({ minLength: 1, maxLength: 30 }).map(
        (s) => new Date(Date.now() - Number(BigInt(s.length) * 1000n)).toISOString()
      ),                                       // timestamp (ISO 8601)
      fc.constant("Koperasi Kopi Demo Kintamani — demo data"), // cooperative
      fc.constant("Koperasi Kopi Demo Kintamani — demo key"),  // signer_label
      fc.stringMatching(/^[A-Za-z0-9_-]{43}$/),               // public_key (stub base64url)
      fc.stringMatching(/^[A-Za-z0-9_-]{86}$/),               // signature (stub base64url)
    )
    .map(
      ([
        id,
        geometry,
        screening_result,
        screening_label,
        screening_datasets,
        screening_area,
        timestamp,
        cooperative,
        signer_label,
        public_key,
        signature,
      ]) => ({
        id,
        geometry,
        screening_result,
        screening_label,
        screening_datasets,
        screening_area,
        timestamp,
        cooperative,
        signer_label,
        public_key,
        signature,
      })
    );

// ---------------------------------------------------------------------------
// Additional generators for Signer property tests (task 5.3)
// ---------------------------------------------------------------------------

import { base64urlEncode } from "../crypto/adapter";
import type { GeoJSONPolygon, ScreeningResultInput } from "../signer";
import type { PlotPassport } from "../signer";

/**
 * arbitraryValidPolygon(): a simple convex quadrilateral within the
 * Kintamani bbox.  Builds a 4-sided closed ring from two independently
 * chosen coordinate pairs so the ring always has a sensible extent.
 */
export const arbitraryValidPolygon = (): fc.Arbitrary<GeoJSONPolygon> =>
  fc
    .tuple(
      // bottom-left corner
      fc.tuple(
        fc.float({ min: Math.fround(114.8), max: Math.fround(115.2), noNaN: true }),
        fc.float({ min: Math.fround(-8.5), max: Math.fround(-8.3), noNaN: true })
      ),
      // top-right corner (offset; strictly greater than the bottom-left range
      // so the quadrilateral is never degenerate)
      fc.tuple(
        fc.float({ min: Math.fround(115.21), max: Math.fround(115.6), noNaN: true }),
        fc.float({ min: Math.fround(-8.29), max: Math.fround(-8.0), noNaN: true })
      )
    )
    .map(([[x0, y0], [x1, y1]]) => {
      // Build a convex quadrilateral: BL → BR → TR → TL → BL.
      const ring: [number, number][] = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0, y0],
      ];
      return { type: "Polygon" as const, coordinates: [ring] };
    });

/**
 * arbitraryScreeningResult(): all three status variants with realistic pixel
 * counts and area fractions.
 */
export const arbitraryScreeningResult = (): fc.Arbitrary<ScreeningResultInput> =>
  fc
    .record({
      status: fc.constantFrom(
        "no_loss" as const,
        "loss_detected" as const,
        "unavailable" as const
      ),
      total_pixel_count: fc.nat({ max: 10_000 }),
      loss_pixel_count: fc.nat({ max: 10_000 }),
    })
    .map(({ status, total_pixel_count, loss_pixel_count }) => {
      const clamped = Math.min(loss_pixel_count, total_pixel_count);
      const loss_area_fraction =
        total_pixel_count > 0
          ? Math.round((clamped / total_pixel_count) * 10_000) / 10_000
          : 0;
      return {
        status,
        label:
          status === "no_loss"
            ? "No recent forest loss detected"
            : status === "loss_detected"
            ? "Forest loss detected"
            : "Forest screening unavailable",
        datasets: {
          hansen: "GFC-2024-v1.12",
          jrc: "JRC/GFC2020/V4",
        },
        loss_pixel_count: clamped,
        total_pixel_count,
        loss_area_fraction,
        durationMs: 0,
      };
    });

/**
 * arbitraryValidPassport(): a structurally valid PlotPassport with stub
 * cryptographic values (not cryptographically verifiable — for structural
 * shape tests only).
 */
export const arbitraryValidPassport = (): fc.Arbitrary<PlotPassport> =>
  fc
    .tuple(
      fc.uuid(),
      arbitraryValidPolygon(),
      arbitraryScreeningResult(),
      fc.stringMatching(/^[A-Za-z0-9_-]{43}$/),  // stub public_key (43 base64url chars = 32 bytes)
      fc.stringMatching(/^[A-Za-z0-9_-]{86}$/),  // stub signature  (86 base64url chars = 64 bytes)
      fc.constant("2025-01-01T00:00:00.000Z"),    // deterministic timestamp
    )
    .map(([id, geometry, screening, public_key, signature, timestamp]) => ({
      cooperative: "Koperasi Kopi Demo Kintamani — demo data",
      geometry,
      id,
      public_key,
      screening_area: {
        loss_area_fraction: screening.loss_area_fraction,
        loss_pixel_count: screening.loss_pixel_count,
        total_pixel_count: screening.total_pixel_count,
      },
      screening_datasets: screening.datasets,
      screening_label: screening.label,
      screening_result: screening.status,
      signature,
      signer_label: "Koperasi Kopi Demo Kintamani — demo key",
      timestamp,
    }));

// ---------------------------------------------------------------------------
// ForestScreener synthetic raster scenario (task 9.2)
// ---------------------------------------------------------------------------

/** A synthetic set of (jrcVal, hansenVal) pixel pairs covering a plot. */
export const arbitrarySyntheticRasterScenario = (): fc.Arbitrary<{
  pixels: { jrcVal: number; hansenVal: number }[];
}> =>
  fc.record({
    pixels: fc.array(
      fc.record({
        jrcVal: fc.integer({ min: 0, max: 1 }),
        hansenVal: fc.integer({ min: 0, max: 24 }),
      }),
      { minLength: 0, maxLength: 200 }
    ),
  });

// ---------------------------------------------------------------------------
// Passport mutation generator (task 16.3)
// ---------------------------------------------------------------------------

/**
 * arbitraryMutation(): generates a function that returns a deep-copied
 * passport with exactly one non-signature field changed to a different value
 * (a coordinate, screening_result, timestamp, cooperative, or signer_label).
 * Closed polygon rings stay closed when a coordinate is mutated.
 */
export const arbitraryMutation = (): fc.Arbitrary<
  (p: PlotPassport) => PlotPassport
> =>
  fc
    .tuple(
      fc.constantFrom(
        "coordinate",
        "screening_result",
        "timestamp",
        "cooperative",
        "signer_label",
        "public_key"
      ),
      fc.uint8Array({ minLength: 32, maxLength: 32 }), // replacement key bytes
      fc.nat({ max: 1000 }), // coordinate index selector
      fc.constantFrom(0, 1), // axis: lon or lat
      fc.integer({ min: 1, max: 1000 }), // non-zero delta numerator
      fc.string({ minLength: 1, maxLength: 10 }) // suffix for string fields
    )
    .map(([field, keyBytes, idx, axis, deltaN, suffix]) => (p: PlotPassport) => {
      const q: PlotPassport = JSON.parse(JSON.stringify(p));
      switch (field) {
        case "coordinate": {
          const ring = q.geometry.coordinates[0];
          const i = idx % ring.length;
          const old = ring[i][axis];
          const next = old + deltaN / 1000; // 0.001..1.0, always differs
          ring[i][axis] = next;
          // Keep closed rings closed.
          if (i === 0) ring[ring.length - 1][axis] = next;
          else if (i === ring.length - 1) ring[0][axis] = next;
          break;
        }
        case "screening_result": {
          const all = ["no_loss", "loss_detected", "unavailable"] as const;
          q.screening_result = all[(all.indexOf(q.screening_result) + 1 + (idx % 2)) % 3];
          break;
        }
        case "timestamp":
          q.timestamp = new Date(Date.parse(q.timestamp) + deltaN * 1000).toISOString();
          break;
        case "cooperative":
          q.cooperative = q.cooperative + suffix;
          break;
        case "public_key": {
          // Replace with a different, still valid 32-byte base64url key.
          let next = base64urlEncode(keyBytes);
          if (next === q.public_key) {
            const flipped = new Uint8Array(keyBytes);
            flipped[0] ^= 0xff;
            next = base64urlEncode(flipped);
          }
          q.public_key = next;
          break;
        }
        default:
          q.signer_label = q.signer_label + suffix;
      }
      return q;
    });

// ---------------------------------------------------------------------------
// Invalid polygon generator (task 17.2)
// ---------------------------------------------------------------------------

/**
 * arbitraryInvalidPolygon(): polygons that validatePolygon must reject.
 * - "too_few": 1 or 2 distinct vertices (optionally with a repeated closing vertex)
 * - "self_intersecting": a bow-tie (figure-eight) quadrilateral
 */
export const arbitraryInvalidPolygon = (): fc.Arbitrary<{
  kind: "too_few" | "self_intersecting";
  polygon: GeoJSONPolygon;
}> => {
  const tooFew = fc
    .tuple(arbitraryCoordinate(), arbitraryCoordinate(), fc.integer({ min: 0, max: 2 }), fc.boolean())
    .map(([a, b, n, close]) => {
      const pts: [number, number][] = n === 0 ? [] : n === 1 ? [a] : [a, b];
      const ring = close && pts.length > 0 ? [...pts, pts[0]] : pts;
      return {
        kind: "too_few" as const,
        polygon: { type: "Polygon" as const, coordinates: [ring] },
      };
    });

  const bowTie = arbitraryValidPolygon().map((p) => {
    const [bl, br, tr, tl] = p.coordinates[0];
    // BL → TR → BR → TL → BL : the two diagonals cross.
    const ring: [number, number][] = [bl, tr, br, tl, bl];
    return {
      kind: "self_intersecting" as const,
      polygon: { type: "Polygon" as const, coordinates: [ring] },
    };
  });

  return fc.oneof(tooFew, bowTie);
};
