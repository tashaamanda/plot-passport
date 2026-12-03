import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { computePlotFacts, formatArea, formatCentre } from "../plotFacts";
import type { GeoJSONPolygon } from "../signer";

/** Square of `sideM` metres centred on lat/lng (closed ring). */
function square(lat: number, lng: number, sideM: number): GeoJSONPolygon {
  const dLat = sideM / 2 / 110574;
  const dLng = sideM / 2 / (111320 * Math.cos((lat * Math.PI) / 180));
  return {
    type: "Polygon",
    coordinates: [
      [
        [lng - dLng, lat - dLat],
        [lng + dLng, lat - dLat],
        [lng + dLng, lat + dLat],
        [lng - dLng, lat + dLat],
        [lng - dLng, lat - dLat],
      ],
    ],
  };
}

describe("computePlotFacts", () => {
  it("a 100 m square at Kintamani is about 1 ha, centred on its centre, with 4 corners", () => {
    const f = computePlotFacts(square(-8.27104, 115.20012, 100));
    expect(f.areaHa).toBeGreaterThan(0.99);
    expect(f.areaHa).toBeLessThan(1.01);
    expect(f.centre.lat).toBeCloseTo(-8.27104, 6);
    expect(f.centre.lng).toBeCloseTo(115.20012, 6);
    expect(f.corners).toBe(4);
  });

  it("counts distinct vertices whether or not the ring repeats its first point", () => {
    const closed = square(-8.27, 115.2, 100);
    const open: GeoJSONPolygon = { type: "Polygon", coordinates: [closed.coordinates[0].slice(0, -1)] };
    expect(computePlotFacts(closed).corners).toBe(4);
    expect(computePlotFacts(open).corners).toBe(4);
    expect(computePlotFacts(open).areaHa).toBeCloseTo(computePlotFacts(closed).areaHa, 10);
  });

  it("uses the area-weighted centroid (an L shape is not centred on the vertex mean)", () => {
    const L: GeoJSONPolygon = {
      type: "Polygon",
      coordinates: [[[115.2, -8.2], [115.202, -8.2], [115.202, -8.201], [115.201, -8.201], [115.201, -8.202], [115.2, -8.202], [115.2, -8.2]]],
    };
    const f = computePlotFacts(L);
    expect(f.corners).toBe(6);
    // Shoelace centroid of this L: (0.000833.., 0.000833..) from the NW corner.
    expect(f.centre.lng).toBeCloseTo(115.2 + 0.0008333333, 7);
    expect(f.centre.lat).toBeCloseTo(-8.2 - 0.0008333333, 7);
  });

  it("rejects fewer than 3 points", () => {
    expect(() => computePlotFacts({ type: "Polygon", coordinates: [[[115.2, -8.2], [115.3, -8.2]]] })).toThrow();
  });

  it("area is positive and corner count is the number of distinct vertices for any rectangle in the data area", () => {
    fc.assert(
      fc.property(fc.double({ min: -8.45, max: -8.05, noNaN: true }), fc.double({ min: 114.85, max: 115.55, noNaN: true }), fc.integer({ min: 20, max: 400 }), (lat, lng, side) => {
        const f = computePlotFacts(square(lat, lng, side));
        expect(f.areaHa).toBeGreaterThan(0);
        expect(f.corners).toBe(4);
        expect(Math.abs(f.centre.lat - lat)).toBeLessThan(1e-6);
        expect(f.areaHa).toBeGreaterThan(((side * side) / 10000) * 0.98);
        expect(f.areaHa).toBeLessThan(((side * side) / 10000) * 1.02);
      }),
      { numRuns: 50 }
    );
  });
});

describe("formatting", () => {
  it("area has 2 decimals and the ha unit", () => {
    expect(formatArea(1.8449)).toBe("1.84 ha");
    expect(formatArea(2)).toBe("2.00 ha");
    expect(formatArea(28603.1149)).toBe("28,603.11 ha");
    expect(formatArea(1234567.891)).toBe("1,234,567.89 ha");
    expect(formatArea(999.999)).toBe("1,000.00 ha");
  });
  it("centre has 5 decimals and a real minus sign for negatives only", () => {
    expect(formatCentre({ lat: -8.27104, lng: 115.20012 })).toBe("\u22128.27104, 115.20012");
    expect(formatCentre({ lat: -8.27104, lng: 115.20012 })).not.toContain("-");
    expect(formatCentre({ lat: 8.5, lng: -115.2 })).toBe("8.50000, \u2212115.20000");
    expect(formatCentre({ lat: -0.000001, lng: 0 })).toBe("0.00000, 0.00000");
  });
});
