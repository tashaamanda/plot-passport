import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

vi.mock("html5-qrcode", () => ({
  Html5Qrcode: class {
    start = vi.fn().mockRejectedValue(new Error("no camera"));
    stop = vi.fn();
    clear = vi.fn();
  },
}));

import {
  renderResult,
  submitPassport,
  File_Integrity_Label,
  File_Integrity_Label_Unverified,
  KnownKey_Label_Unverified,
  Status_Unreadable,
  integrityLabel,
  keyProvenanceLabel,
  Satellite_Risk_Label,
  EUDR_Compliance_Label,
  KnownKey_Label_Known,
  KnownKey_Label_Unknown,
  Disclaimer,
  Status_Valid,
  Status_Invalid,
  Signer_Not_Verified,
  Unknown_Key_Note,
  loadSample,
  signerLine,
} from "../verify";
import { PARSE_ERROR } from "../verifier";
import type { PlotPassport } from "../signer";

const html = readFileSync(resolve(__dirname, "../../verify.html"), "utf8");
const bodyMarkup = html
  .match(/<body>([\s\S]*)<\/body>/)![1]
  .replace(/<script[\s\S]*?<\/script>/g, "");

const passport = {
  signer_label: "Koperasi Kopi Demo Kintamani — demo key",
  public_key: "A".repeat(43),
  screening_label: Satellite_Risk_Label,
} as unknown as PlotPassport;

const text = (id: string) => document.getElementById(id)!.textContent;

function expectAlwaysPresent(knownLabel: string, integrity: string) {
  expect(text("file-integrity-label")).toBe(integrity);
  expect(text("satellite-risk-label")).toBe(Satellite_Risk_Label);
  expect(text("eudr-compliance-label")).toBe(EUDR_Compliance_Label);
  expect(text("known-key-label")).toBe(knownLabel);
  expect(text("disclaimer")).toBe(Disclaimer);
  expect(document.body.textContent).not.toMatch(
    /EUDR compliant|EUDR-compliant|complies with EUDR/i
  );
}

describe("verify page", () => {
  beforeEach(() => {
    document.body.innerHTML = bodyMarkup;
  });

  it("valid result shows status, labels, signer and full public key", () => {
    renderResult({ valid: true, passport, errorMessage: null, knownKeyResult: true });
    expect(text("verify-status")).toBe(Status_Valid);
    expect(text("signer-label")).toBe(`${passport.signer_label} (claimed in the file, not verified)`);
    expect(text("public-key")).toBe(passport.public_key);
    expectAlwaysPresent(KnownKey_Label_Known, File_Integrity_Label);
  });

  it("invalid-signature result shows invalid status and all labels", () => {
    renderResult({
      valid: false,
      passport,
      errorMessage: "Signature invalid — this record may have been altered",
      knownKeyResult: false,
    });
    expect(text("verify-status")).toBe(Status_Invalid);
    expect(text("public-key")).toBe(passport.public_key);
    expectAlwaysPresent(KnownKey_Label_Unverified, File_Integrity_Label_Unverified);
  });

  it("parse error shows error message, unknown-signer label and all labels", async () => {
    await submitPassport("not json");
    expect(text("verify-error")).toBe(PARSE_ERROR);
    expect(text("verify-status")).toBe(Status_Unreadable);
    expectAlwaysPresent(KnownKey_Label_Unknown, File_Integrity_Label_Unverified);
  });

  it("renders labels before any submission", () => {
    renderResult(null);
    expectAlwaysPresent(KnownKey_Label_Unknown, File_Integrity_Label_Unverified);
  });

  it("does not interpret passport content as HTML", () => {
    const evil = { ...passport, signer_label: "<img src=x onerror=alert(1)>" } as PlotPassport;
    renderResult({ valid: true, passport: evil, errorMessage: null, knownKeyResult: true });
    expect(document.querySelector("#signer-label img")).toBeNull();
    expect(text("signer-label")).toBe(`${evil.signer_label} (claimed in the file, not verified)`);
  });

  const signedPassport = {
    ...passport,
    screening_result: "loss_detected",
  } as unknown as PlotPassport;
  const visible = (id: string) => !document.getElementById(id)!.classList.contains("hidden");

  it("integrity label says 'unchanged' only for a valid signature", () => {
    expect(integrityLabel({ valid: true, passport, errorMessage: null, knownKeyResult: true })).toBe(
      "File integrity — unchanged since signed"
    );
    expect(integrityLabel({ valid: false, passport, errorMessage: "x", knownKeyResult: true })).toBe(
      "File integrity — could not verify integrity"
    );
    expect(integrityLabel({ valid: false, passport: null, errorMessage: "x", knownKeyResult: null })).toBe(
      "File integrity — could not verify integrity"
    );
    expect(integrityLabel(null)).toBe("File integrity — could not verify integrity");
  });

  it("invalid record never shows a known-key match, even when the claimed key is known", () => {
    const r = { valid: false, passport: signedPassport, errorMessage: "x", knownKeyResult: true };
    expect(keyProvenanceLabel(r)).toBe(KnownKey_Label_Unverified);
    renderResult(r, "{...}");
    expect(text("known-key-label")).not.toBe(KnownKey_Label_Known);
    expect(text("signer-line")).toBe("");
    expect(text("screening-label")).toBe("");
    expect(text("tech-note")).toMatch(/unverified/i);
    expect(text("raw-json")).toBe("{...}");
  });

  it("valid record shows signer line and signed screening result next to the satellite label", () => {
    renderResult({ valid: true, passport: signedPassport, errorMessage: null, knownKeyResult: true }, "{}");
    expect(text("signer-line")).toBe(`Signed by: ${passport.signer_label}`);
    expect(text("screening-label")).toBe("Potential forest loss detected after 2020");
    expect(text("satellite-risk-label")).toBe(Satellite_Risk_Label);
  });

  it("valid + known key: signer line names the signer", () => {
    renderResult({ valid: true, passport: signedPassport, errorMessage: null, knownKeyResult: true }, "{}");
    expect(text("signer-line")).toBe("Signed by: Koperasi Kopi Demo Kintamani — demo key");
  });
  it("valid + unknown key: says name not verified and never echoes the claimed signer_label outside Technical details", () => {
    const claimed = "Totally Trusted Cooperative";
    const p = { ...signedPassport, signer_label: claimed } as PlotPassport;
    renderResult({ valid: true, passport: p, errorMessage: null, knownKeyResult: false }, "{}");
    expect(text("signer-line")).toBe(Signer_Not_Verified);
    expect(text("signer-line")).toBe("Signed by: not verified. This key is not in the co-op's published list.");
    expect(text("key-note")).toBe(
      "In this demo, each browser creates its own signing key. A real co-op publishes its officers' keys."
    );
    expect(text("known-key-label")).toBe(KnownKey_Label_Unknown);
    const main = document.getElementById("verify-result")!.cloneNode(true) as HTMLElement;
    main.querySelector("#tech-details")!.remove();
    expect(main.textContent).not.toContain(claimed);
    expect(text("signer-label")).toContain("not verified");
  });
  it("key note shows only for valid + unknown key", () => {
    const base = { passport: signedPassport, errorMessage: null };
    renderResult({ ...base, valid: true, knownKeyResult: true });
    expect(text("key-note")).toBe("");
    renderResult({ ...base, valid: false, errorMessage: "x", knownKeyResult: false });
    expect(text("key-note")).toBe("");
    renderResult({ valid: false, passport: null, errorMessage: "x", knownKeyResult: null });
    expect(text("key-note")).toBe("");
    renderResult(null);
    expect(text("key-note")).toBe("");
    renderResult({ ...base, valid: true, knownKeyResult: false });
    expect(text("key-note")).toBe(Unknown_Key_Note);
  });
  it("sample buttons exist in the import panel", () => {
    expect(document.querySelector("#import-panel #btn-sample")!.textContent).toBe("Try a sample passport");
    expect(document.querySelector("#import-panel #btn-sample-tampered")!.textContent).toBe("Try a tampered passport");
  });
  it("loadSample reports an error when the file cannot be fetched", async () => {
    const f = vi.fn().mockResolvedValue({ ok: false, status: 404, text: async () => "" });
    vi.stubGlobal("fetch", f);
    const submit = vi.fn();
    await loadSample("demo/sample-passport.json", submit);
    vi.unstubAllGlobals();
    expect(submit).not.toHaveBeenCalled();
    expect(text("scan-error")).toBe("Could not load the sample passport");
  });
  it("invalid or unreadable: no signer line", () => {
    expect(signerLine({ valid: false, passport: signedPassport, errorMessage: "x", knownKeyResult: true })).toBe("");
    expect(signerLine({ valid: false, passport: null, errorMessage: "x", knownKeyResult: null })).toBe("");
    expect(signerLine(null)).toBe("");
  });
  it("unreadable input shows no claimed data and hides technical details", async () => {
    await submitPassport("{}");
    expect(text("verify-status")).toBe(Status_Unreadable);
    expect(text("signer-line")).toBe("");
    expect(text("screening-label")).toBe("");
    expect(text("public-key")).toBe("");
    expect(visible("tech-details")).toBe(false);
  });

  it("shows the result and hides the import panel, and restores it on reset", () => {
    renderResult({ valid: false, passport: null, errorMessage: PARSE_ERROR, knownKeyResult: null });
    expect(visible("verify-result")).toBe(true);
    expect(visible("import-panel")).toBe(false);
    renderResult(null);
    expect(visible("verify-result")).toBe(false);
    expect(visible("import-panel")).toBe(true);
  });

  it("disclaimer is present in every state", async () => {
    renderResult(null);
    expect(text("disclaimer")).toBe(Disclaimer);
    renderResult({ valid: true, passport, errorMessage: null, knownKeyResult: true });
    expect(text("disclaimer")).toBe(Disclaimer);
    renderResult({ valid: false, passport, errorMessage: "x", knownKeyResult: false });
    expect(text("disclaimer")).toBe(Disclaimer);
    await submitPassport("not json");
    expect(text("disclaimer")).toBe(Disclaimer);
  });
});

describe("Upload JSON control (mobile Safari)", () => {
  it("uses a rendered (not display:none) file input and a plain button", () => {
    const input = html.match(/<input id="passport-file"[^>]*>/)![0];
    expect(input).toContain("visually-hidden");
    expect(input).not.toMatch(/class="([^"]* )?hidden[ "]/);
    expect(html).toMatch(/<button id="btn-upload"/);
  });

  it("click handler opens the picker synchronously and selecting a file verifies it and resets the input", async () => {
    document.body.innerHTML = bodyMarkup;
    const { initVerifierPage } = await import("../verify");
    initVerifierPage();
    const fileInput = document.getElementById("passport-file") as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, "click").mockImplementation(() => {});
    document.getElementById("btn-upload")!.click();
    expect(clickSpy).toHaveBeenCalledTimes(1); // same tick: no await before click()

    const sample = readFileSync(resolve(__dirname, "../../public/demo/sample-passport.json"), "utf8");
    const file = new File([sample], "p.json", { type: "application/json" });
    Object.defineProperty(fileInput, "files", { value: [file], configurable: true });
    fileInput.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(document.getElementById("verify-result")!.classList.contains("hidden")).toBe(false));
    expect(fileInput.value).toBe("");
  });
});
