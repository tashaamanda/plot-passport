import { describe, expect, it, beforeEach } from "vitest";
import fc from "fast-check";
import { applyStep, currentStep, fitQrCanvas, type Step } from "../index";

describe("currentStep", () => {
  it("walks draw → close → save → sign → done", () => {
    const base = { signed: false, screened: false, hasPolygon: false, drawing: false };
    expect(currentStep(base)).toBe("draw");
    expect(currentStep({ ...base, drawing: true })).toBe("close");
    expect(currentStep({ ...base, hasPolygon: true })).toBe("save");
    expect(currentStep({ ...base, hasPolygon: true, screened: true })).toBe("sign");
    expect(currentStep({ ...base, hasPolygon: true, screened: true, signed: true })).toBe("done");
  });
});

describe("applyStep", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <ol id="step-indicator"><li></li><li></li><li></li><li></li></ol><p id="step-text"></p>
      <button id="btn-draw"></button><button id="btn-close"></button>
      <button id="btn-save"></button><button id="btn-sign"></button>`;
  });
  it("marks exactly one button as the current action", () => {
    const ids: Record<Exclude<Step, "done">, string> = {
      draw: "btn-draw", close: "btn-close", save: "btn-save", sign: "btn-sign",
    };
    for (const step of ["draw", "close", "save", "sign"] as const) {
      applyStep(step);
      const current = [...document.querySelectorAll("button.current")].map((b) => b.id);
      expect(current).toEqual([ids[step]]);
    }
    applyStep("done");
    expect(document.querySelectorAll("button.current").length).toBe(0);
  });
});

describe("fitQrCanvas", () => {
  it("uses a whole number of device pixels per module and never exceeds the available width", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 21, max: 185 }),
        fc.integer({ min: 200, max: 700 }),
        fc.constantFrom(1, 2, 3),
        (modules, avail, dpr) => {
          const canvas = document.createElement("canvas");
          canvas.width = modules * 4;
          fitQrCanvas(canvas, avail, dpr);
          const css = parseFloat(canvas.style.width);
          const perModule = (css * dpr) / modules;
          expect(Number.isInteger(Math.round(perModule * 1e6) / 1e6)).toBe(true);
          // Only exceeds the space when even 1 device px/module cannot fit.
          if (modules / dpr <= avail) expect(css).toBeLessThanOrEqual(avail + 1e-6);
        }
      )
    );
  });
});
