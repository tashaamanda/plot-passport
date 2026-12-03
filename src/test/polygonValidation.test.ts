/**
 * Property 4: Valid polygons accepted, invalid polygons rejected.
 * **Validates: Requirements 1.5, 1.6, 7.5**
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  validatePolygon,
  ERR_TOO_FEW_POINTS,
  ERR_SELF_INTERSECTING,
} from "../mapModule";
import { arbitraryValidPolygon, arbitraryInvalidPolygon } from "./arbitraries";

describe("Property 4: polygon validation", () => {
  it("error message constants are exact", () => {
    expect(ERR_TOO_FEW_POINTS).toBe("A plot must have at least 3 points");
    expect(ERR_SELF_INTERSECTING).toBe("Plot boundary must not cross itself");
  });

  it("accepts every valid (>= 3 vertices, no kinks) polygon", () => {
    fc.assert(
      fc.property(arbitraryValidPolygon(), (polygon) => {
        const r = validatePolygon(polygon);
        expect(r).toEqual({ valid: true, error: null });
      }),
      { numRuns: 100 }
    );
  });

  it("rejects every invalid polygon with the matching error message", () => {
    fc.assert(
      fc.property(arbitraryInvalidPolygon(), ({ kind, polygon }) => {
        const r = validatePolygon(polygon);
        expect(r.valid).toBe(false);
        expect(r.error).toBe(
          kind === "too_few" ? ERR_TOO_FEW_POINTS : ERR_SELF_INTERSECTING
        );
      }),
      { numRuns: 100 }
    );
  });
});
