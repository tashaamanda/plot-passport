/**
 * showPassportOutput: download button always visible after signing;
 * fallback note only when the QR did not render.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { showPassportOutput, showDeviceKey, copyText } from "../index";
import { readFileSync } from "fs";
import { resolve } from "path";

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

describe("device key (Technical details in the signed card)", () => {
  beforeEach(() => {
    const html = readFileSync(resolve(__dirname, "../../index.html"), "utf8");
    document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, "");
  });
  it("is a collapsed disclosure inside the signed card with unique ids", () => {
    const d = document.querySelector("#passport #device-details") as HTMLDetailsElement;
    expect(d).not.toBeNull();
    expect(d.open).toBe(false);
    for (const id of ["device-details", "device-key", "btn-copy-key", "copy-feedback"]) {
      expect(document.querySelectorAll(`#${id}`).length).toBe(1);
    }
  });
  it("shows the public key as text only", () => {
    showDeviceKey("PUBKEY123");
    expect(document.getElementById("device-key")!.textContent).toBe("PUBKEY123");
  });
  it("copyText uses the clipboard API when present", async () => {
    let got = "";
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => { got = t; } }, configurable: true });
    expect(await copyText("abc")).toBe(true);
    expect(got).toBe("abc");
  });
});
describe("Next step block in the signed card", () => {
  beforeEach(() => {
    const html = readFileSync(resolve(__dirname, "../../index.html"), "utf8");
    document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, "");
  });
  it("sits inside #passport (hidden before signing) between Download and Technical details", () => {
    const passport = document.getElementById("passport")!;
    expect(passport.classList.contains("hidden")).toBe(true);
    const next = passport.querySelector("#next-step")!;
    expect(next.querySelector("h3")!.textContent).toBe("Next: the buyer checks it");
    expect(next.querySelector("p")!.textContent).toBe(
      "Show this QR or send the file to the buyer. They open the verify page to check it."
    );
    const link = next.querySelector("a")!;
    expect(link.textContent).toBe("Open the verify page");
    expect(link.getAttribute("href")).toBe("./verify.html");
    const kids = [...passport.children];
    const i = (el: Element) => kids.indexOf(el);
    expect(i(next)).toBeGreaterThan(i(document.getElementById("btn-download")!));
    expect(i(next)).toBeLessThan(i(document.getElementById("device-details")!));
    showPassportOutput(true);
    expect(passport.classList.contains("hidden")).toBe(false);
  });
});
