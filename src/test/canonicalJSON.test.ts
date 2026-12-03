/**
 * Tests for src/canonicalJSON.ts
 *
 * Unit tests: specific examples and edge cases.
 * Property-based test: Property 5 — Canonical JSON round-trip and determinism.
 *
 * Property 5: Canonical JSON round-trip and determinism
 * Validates: Requirements 3.1, 3.2
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { canonicalise } from "../canonicalJSON";
import { arbitraryPlotPassportData } from "./arbitraries";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Deep equality check used in property tests.
 * Compares structural equality regardless of key order by sorting both sides
 * through the same canonical serialiser before comparing.
 */
function deepEqual(a: unknown, b: unknown): boolean {
  // Both values are sorted the same way, so key order doesn't matter.
  return canonicalise(a) === canonicalise(b);
}

// ---------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------

describe("canonicalise — unit tests", () => {
  it("sorts top-level keys alphabetically", () => {
    const result = canonicalise({ z: 1, a: 2, m: 3 });
    expect(result).toBe('{"a":2,"m":3,"z":1}');
  });

  it("sorts nested object keys alphabetically", () => {
    const result = canonicalise({ b: { y: 1, a: 2 }, a: { z: 3, m: 4 } });
    expect(result).toBe('{"a":{"m":4,"z":3},"b":{"a":2,"y":1}}');
  });

  it("preserves array element order", () => {
    const result = canonicalise({ coords: [[115.1, -8.4], [115.2, -8.3]] });
    expect(result).toBe('{"coords":[[115.1,-8.4],[115.2,-8.3]]}');
  });

  it("produces no insignificant whitespace", () => {
    const result = canonicalise({ a: 1, b: [2, 3] });
    expect(result).not.toMatch(/\s/);
  });

  it("handles string values with spaces correctly", () => {
    const result = canonicalise({ label: "hello world" });
    expect(result).toBe('{"label":"hello world"}');
  });

  it("handles null values", () => {
    expect(canonicalise(null)).toBe("null");
  });

  it("handles number primitives", () => {
    expect(canonicalise(42)).toBe("42");
  });

  it("handles boolean primitives", () => {
    expect(canonicalise(true)).toBe("true");
    expect(canonicalise(false)).toBe("false");
  });

  it("handles string primitives", () => {
    expect(canonicalise("hello")).toBe('"hello"');
  });

  it("handles empty object", () => {
    expect(canonicalise({})).toBe("{}");
  });

  it("handles empty array", () => {
    expect(canonicalise([])).toBe("[]");
  });

  it("sorts keys by Unicode code point (uppercase before lowercase)", () => {
    // 'A' (0x41) < 'a' (0x61) in Unicode code point order
    const result = canonicalise({ b: 1, A: 2, a: 3, B: 4 });
    expect(result).toBe('{"A":2,"B":4,"a":3,"b":1}');
  });

  it("throws TypeError on undefined input", () => {
    expect(() => canonicalise(undefined)).toThrow(TypeError);
  });

  it("produces identical output on two calls with the same input (determinism)", () => {
    const obj = { z: [3, 1, 2], a: { b: true, aa: "test" } };
    expect(canonicalise(obj)).toBe(canonicalise(obj));
  });

  it("round-trips a PlotPassport-shaped object through JSON.parse", () => {
    const passport = {
      signature: "sig==",
      public_key: "key==",
      id: "550e8400-e29b-41d4-a716-446655440000",
      timestamp: "2026-11-15T08:23:00.000Z",
      cooperative: "Koperasi Kopi Demo Kintamani — demo data",
      signer_label: "Koperasi Kopi Demo Kintamani — demo key",
      geometry: {
        type: "Polygon",
        coordinates: [[[115.1, -8.4], [115.2, -8.3], [115.15, -8.35], [115.1, -8.4]]],
      },
      screening_result: "no_loss",
      screening_label: "No recent forest loss detected",
      screening_datasets: { hansen: "GFC-2024-v1.12", jrc: "JRC/GFC2020/V4" },
      screening_area: { loss_pixel_count: 0, total_pixel_count: 100, loss_area_fraction: 0 },
    };
    const json = canonicalise(passport);
    expect(deepEqual(passport, JSON.parse(json))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Property-based test — Property 5
// ---------------------------------------------------------------------------

describe("Property 5: Canonical JSON round-trip and determinism", () => {
  // Feature: plot-passport, Property 5: canonical JSON round-trip and determinism
  it("canonicalise is deterministic and JSON.parse round-trips losslessly", () => {
    fc.assert(
      fc.property(arbitraryPlotPassportData(), (data) => {
        const json1 = canonicalise(data);
        const json2 = canonicalise(data);

        // Determinism: two calls on the same value must produce the same string.
        if (json1 !== json2) return false;

        // Round-trip: parsing the canonical string must recover a deep-equal object.
        const parsed = JSON.parse(json1);
        return deepEqual(data, parsed);
      }),
      { numRuns: 100 }
    );
  });
});

describe("canonicalise — nested undefined, circular, code-point order", () => {
  it("throws TypeError on nested undefined", () => {
    expect(() => canonicalise({ a: undefined })).toThrow(TypeError);
    expect(() => canonicalise([1, undefined])).toThrow(TypeError);
  });

  it("throws TypeError on circular references", () => {
    const o: Record<string, unknown> = { a: 1 };
    o.self = o;
    expect(() => canonicalise(o)).toThrow(TypeError);
  });

  it("allows shared (non-circular) references", () => {
    const shared = { x: 1 };
    expect(canonicalise({ a: shared, b: shared })).toBe('{"a":{"x":1},"b":{"x":1}}');
  });

  it("orders astral characters after BMP characters by code point", () => {
    expect(canonicalise({ "\u{1F600}": 1, "\uFF5E": 2 })).toBe('{"\uFF5E":2,"\u{1F600}":1}');
  });
});
