import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { classifyPixel, computeLossFraction } from "../forestScreener";
import { arbitrarySyntheticRasterScenario } from "./arbitraries";

describe("ForestScreener", () => {
  // Feature: plot-passport, Property 6: Forest loss pixel classification and area fraction
  // **Validates: Requirements 2.1**
  it("Property 6: classifyPixel matches the loss rule", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1 }),
        fc.integer({ min: 0, max: 24 }),
        (jrcVal, hansenVal) => {
          expect(classifyPixel(jrcVal, hansenVal)).toBe(jrcVal === 1 && hansenVal >= 21);
        }
      )
    );
  });

  // Feature: plot-passport, Property 6: Forest loss pixel classification and area fraction
  // **Validates: Requirements 2.1**
  it("Property 6: loss_area_fraction equals rounded loss/total", () => {
    fc.assert(
      fc.property(arbitrarySyntheticRasterScenario(), ({ pixels }) => {
        const total = pixels.length;
        const loss = pixels.filter((p) => classifyPixel(p.jrcVal, p.hansenVal)).length;
        const expected = total > 0 ? Math.round((loss / total) * 10000) / 10000 : 0;
        const fraction = computeLossFraction(loss, total);
        expect(fraction).toBeCloseTo(expected, 4);
        expect(fraction).toBeGreaterThanOrEqual(0);
        expect(fraction).toBeLessThanOrEqual(1);
      })
    );
  });
});
