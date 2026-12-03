/**
 * showPassportOutput: download button always visible after signing;
 * fallback note only when the QR did not render.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { showPassportOutput } from "../index";

const hidden = (id: string) => document.getElementById(id)!.classList.contains("hidden");

describe("showPassportOutput", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="passport" class="hidden">
        <canvas id="qr-canvas"></canvas>
        <div id="qr-fallback" class="hidden">
          <p>The passport JSON is too large to encode as a QR code.</p>
          <textarea id="passport-json"></textarea>
        </div>
        <button id="btn-download" class="hidden">Download passport (.json)</button>
      </div>`;
  });

  it("QR rendered: download visible, fallback hidden", () => {
    showPassportOutput(true);
    expect(hidden("passport")).toBe(false);
    expect(hidden("btn-download")).toBe(false);
    expect(hidden("qr-canvas")).toBe(false);
    expect(hidden("qr-fallback")).toBe(true);
  });

  it("QR not rendered: download visible, fallback note shown, canvas hidden", () => {
    showPassportOutput(false);
    expect(hidden("btn-download")).toBe(false);
    expect(hidden("qr-fallback")).toBe(false);
    expect(hidden("qr-canvas")).toBe(true);
  });
});
