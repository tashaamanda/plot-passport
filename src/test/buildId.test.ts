import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { readFileSync } from "fs";
import { resolve } from "path";
import { stampSw, isValidBuildId, BUILD_ID_TOKEN } from "../buildId";

const swSource = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf8");

describe("stampSw", () => {
  it("replaces the token and yields the shell cache name", () => {
    const out = stampSw(swSource, "0123456789ab");
    expect(out).not.toContain(BUILD_ID_TOKEN);
    expect(out).toContain('const BUILD_ID = "0123456789ab";');
    expect(out).toContain("plot-passport-shell-${BUILD_ID}");
  });

  it("rejects empty or unsafe IDs", () => {
    for (const bad of ["", "a b", "a/b", "x".repeat(65), BUILD_ID_TOKEN, "é"]) {
      expect(() => stampSw(swSource, bad)).toThrow();
    }
  });

  it("throws when the token is missing, so stamping twice fails", () => {
    expect(() => stampSw("const x = 1;", "abc")).toThrow(/placeholder/);
    expect(() => stampSw(stampSw(swSource, "abc"), "def")).toThrow(/placeholder/);
  });

  it("property: any safe ID is stamped and different IDs give different output", () => {
    const id = fc.stringMatching(/^[A-Za-z0-9._-]{1,40}$/);
    fc.assert(
      fc.property(id, id, (a, b) => {
        expect(isValidBuildId(a)).toBe(true);
        const outA = stampSw(swSource, a);
        expect(outA).toContain(`const BUILD_ID = "${a}";`);
        if (a !== b) expect(stampSw(swSource, b)).not.toBe(outA);
      }),
    );
  });
});

describe("public/sw.js source", () => {
  it("has the placeholder exactly once", () => {
    expect(swSource.split(BUILD_ID_TOKEN).length - 1).toBe(1);
  });

  it("keeps the constant tiles cache and per-build shell cache", () => {
    expect(swSource).toContain('const CACHE_NAME = "plot-passport-tiles-v3";');
    expect(swSource).toContain("const SHELL_CACHE = `plot-passport-shell-${BUILD_ID}`;");
  });

  it("activate keeps only the tiles cache and the current shell cache", () => {
    expect(swSource).toContain("const keep = new Set([CACHE_NAME, SHELL_CACHE]);");
    expect(swSource).toMatch(/key\.startsWith\("plot-passport-"\) && !keep\.has\(key\)/);
  });
});
