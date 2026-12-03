import { describe, it, expect } from "vitest";
import {
  validatePolygon,
  ERR_TOO_FEW_POINTS,
  ERR_SELF_INTERSECTING,
} from "../mapModule";

describe("validatePolygon", () => {
  it("rejects fewer than 3 vertices", () => {
    const r = validatePolygon({
      type: "Polygon",
      coordinates: [[[115.1, -8.4], [115.2, -8.4], [115.1, -8.4]]],
    });
    expect(r).toEqual({ valid: false, error: ERR_TOO_FEW_POINTS });
  });

  it("rejects a self-intersecting bow-tie", () => {
    const r = validatePolygon({
      type: "Polygon",
      coordinates: [[[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]]],
    });
    expect(r).toEqual({ valid: false, error: ERR_SELF_INTERSECTING });
  });

  it("accepts a simple triangle", () => {
    const r = validatePolygon({
      type: "Polygon",
      coordinates: [[[115.1, -8.4], [115.2, -8.4], [115.15, -8.3], [115.1, -8.4]]],
    });
    expect(r).toEqual({ valid: true, error: null });
  });
});
