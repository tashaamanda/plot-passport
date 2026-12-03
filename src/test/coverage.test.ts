import { describe, it, expect } from "vitest";
import { polygonCoverage, pointInCoverage, noDataResult, NO_DATA_MESSAGE } from "../coverage";
import { COVERAGE_BBOX } from "../config/datasets";
import type { GeoJSONPolygon } from "../signer";

function poly(...pts: [number, number][]): GeoJSONPolygon {
  return { type: "Polygon", coordinates: [[...pts, pts[0]]] };
}
const inside = poly([115.2, -8.25], [115.201, -8.25], [115.201, -8.251]);

describe("coverage guard", () => {
  it("the coverage box is the clipped tile bbox 114.8–115.6 E, 8.0–8.5 S", () => {
    expect(COVERAGE_BBOX).toEqual({ west: 114.8, east: 115.6, south: -8.5, north: -8.0 });
  });
  it("a plot fully inside is covered", () => {
    expect(polygonCoverage(inside)).toBe("inside");
  });
  it("a plot fully outside is not covered", () => {
    expect(polygonCoverage(poly([106.8, -6.2], [106.81, -6.2], [106.81, -6.21]))).toBe("outside");
  });
  it("one corner outside makes the plot partial (not screened)", () => {
    expect(polygonCoverage(poly([115.2, -8.25], [115.201, -8.25], [115.601, -8.251]))).toBe("partial");
    expect(polygonCoverage(poly([115.2, -8.25], [115.201, -8.25], [115.2, -7.999]))).toBe("partial");
  });
  it("boundary decision: points exactly on the bbox edge count as inside", () => {
    expect(pointInCoverage(114.8, -8.0)).toBe(true);
    expect(pointInCoverage(115.6, -8.5)).toBe(true);
    expect(polygonCoverage(poly([114.8, -8.0], [114.9, -8.0], [114.9, -8.1]))).toBe("inside");
    // just beyond the edge is outside
    expect(pointInCoverage(114.79999, -8.1)).toBe(false);
    expect(pointInCoverage(115.1, -8.50001)).toBe(false);
  });
  it("the no-data result keeps signing blocked (status unavailable) and carries the message", () => {
    const r = noDataResult();
    expect(r.status).toBe("unavailable");
    expect(r.label).toBe(NO_DATA_MESSAGE);
    expect(NO_DATA_MESSAGE).toBe("No satellite data for this area. Download this region's data over Wi-Fi first.");
    expect(r.total_pixel_count).toBe(0);
  });
});
