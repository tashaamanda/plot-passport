import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
vi.mock("html5-qrcode", () => ({ Html5Qrcode: class {} }));
import { renderResult } from "../verify";
import type { PlotPassport } from "../signer";

const html = readFileSync(resolve(__dirname, "../../verify.html"), "utf8");
const bodyMarkup = html.match(/<body>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, "");
const css = readFileSync(resolve(__dirname, "../ui.css"), "utf8");

function render(screening_result: string, valid = true): HTMLElement {
  const passport = { signer_label: "x", public_key: "A".repeat(43), screening_result } as unknown as PlotPassport;
  renderResult({ valid, passport, errorMessage: null, knownKeyResult: true });
  return document.getElementById("screening-label")!;
}

describe("verify screening result row", () => {
  beforeEach(() => {
    document.body.innerHTML = bodyMarkup;
  });

  it("loss_detected renders the amber (warn) variant", () => {
    const el = render("loss_detected");
    expect(el.textContent).toBe("Potential forest loss detected after 2020");
    expect(el.classList.contains("warn")).toBe(true);
  });

  it("no_loss renders the green variant (no warn class)", () => {
    const el = render("no_loss");
    expect(el.textContent).toBe("No recent forest loss detected");
    expect(el.classList.contains("warn")).toBe(false);
  });

  it("an invalid signature shows no screening row content", () => {
    const el = render("loss_detected", false);
    expect(el.textContent).toBe("");
    expect(el.classList.contains("warn")).toBe(false);
  });

  it("CSS defines the amber and green colours for the row, and no serif fonts", () => {
    expect(css).toMatch(/#screening-label\.warn \{[^}]*var\(--amber-bg\)[^}]*var\(--amber-line\)[^}]*var\(--amber-ink\)/);
    expect(css).toMatch(/#screening-label \{[^}]*var\(--green-bg\)[^}]*var\(--green-line\)[^}]*var\(--green-ink\)/);
    expect(css).not.toMatch(/Source Serif|Georgia|[^-]serif/);
  });

  describe("land facts (area and centre)", () => {
    const geometry = {
      type: "Polygon",
      coordinates: [[[115.2, -8.271], [115.201, -8.271], [115.201, -8.272], [115.2, -8.272], [115.2, -8.271]]],
    };
    function renderFacts(valid: boolean): void {
      const passport = { signer_label: "x", public_key: "A".repeat(43), screening_result: "no_loss", geometry } as unknown as PlotPassport;
      renderResult({ valid, passport, errorMessage: null, knownKeyResult: true });
    }
    it("shows area and centre only when the signature is valid", () => {
      renderFacts(true);
      expect(document.getElementById("land-area")!.textContent).toMatch(/^Area: \d+\.\d{2} ha$/);
      expect(document.getElementById("land-centre")!.textContent).toBe("Centre: \u22128.27150, 115.20050");
      expect(document.getElementById("land-facts")!.classList.contains("hidden")).toBe(false);
    });
    it("shows nothing about the land for an invalid or unreadable record", () => {
      renderFacts(false);
      expect(document.getElementById("land-area")!.textContent).toBe("");
      expect(document.getElementById("land-centre")!.textContent).toBe("");
      expect(document.getElementById("land-facts")!.classList.contains("hidden")).toBe(true);
      renderResult({ valid: false, passport: null, errorMessage: "x", knownKeyResult: null });
      expect(document.getElementById("land-facts")!.classList.contains("hidden")).toBe(true);
    });
  });
});
