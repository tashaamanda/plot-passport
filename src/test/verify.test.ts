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
  Satellite_Risk_Label,
  EUDR_Compliance_Label,
  KnownKey_Label_Known,
  KnownKey_Label_Unknown,
  Disclaimer,
  Status_Valid,
  Status_Invalid,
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

function expectAlwaysPresent(knownLabel: string) {
  expect(text("file-integrity-label")).toBe(File_Integrity_Label);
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
    expect(text("signer-label")).toBe(passport.signer_label);
    expect(text("public-key")).toBe(passport.public_key);
    expectAlwaysPresent(KnownKey_Label_Known);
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
    expectAlwaysPresent(KnownKey_Label_Unknown);
  });

  it("parse error shows error message, unknown-signer label and all labels", async () => {
    await submitPassport("not json");
    expect(text("verify-error")).toBe(PARSE_ERROR);
    expect(text("verify-status")).toBe(Status_Invalid);
    expectAlwaysPresent(KnownKey_Label_Unknown);
  });

  it("renders labels before any submission", () => {
    renderResult(null);
    expectAlwaysPresent(KnownKey_Label_Unknown);
  });

  it("does not interpret passport content as HTML", () => {
    const evil = { ...passport, signer_label: "<img src=x onerror=alert(1)>" } as PlotPassport;
    renderResult({ valid: true, passport: evil, errorMessage: null, knownKeyResult: true });
    expect(document.querySelector("#signer-label img")).toBeNull();
    expect(text("signer-label")).toBe(evil.signer_label);
  });
});
