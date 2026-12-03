/**
 * The committed sample passports in public/demo must keep verifying through the REAL verifier,
 * and the sample's key must stay in KNOWN_KEYS. Guards against stale files or a key mismatch.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { createVerifier } from "../verifier";
import { KNOWN_KEYS } from "../config/knownKeys";
import { renderResult, Status_Invalid, KnownKey_Label_Unverified, File_Integrity_Label_Unverified } from "../verify";

const demo = (f: string) => readFileSync(resolve(__dirname, "../../public/demo", f), "utf8");
const html = readFileSync(resolve(__dirname, "../../verify.html"), "utf8");
const bodyMarkup = html.match(/<body>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, "");
const text = (id: string) => document.getElementById(id)!.textContent;

describe("sample passports in public/demo", () => {
  beforeEach(() => {
    document.body.innerHTML = bodyMarkup;
  });

  it("sample is valid and its public key is in KNOWN_KEYS", async () => {
    const json = demo("sample-passport.json");
    const r = await createVerifier().verify(json);
    expect(r.valid).toBe(true);
    expect(r.knownKeyResult).toBe(true);
    expect(KNOWN_KEYS).toContain(JSON.parse(json).public_key);
    expect(r.passport!.cooperative).toBe("Koperasi Kopi Demo Kintamani — demo data");
  });

  it("sample renders: valid, known key, signer name, area and centre", async () => {
    const json = demo("sample-passport.json");
    renderResult(await createVerifier().verify(json), json);
    expect(text("signer-line")).toBe("Signed by: Koperasi Kopi Demo Kintamani — demo key");
    expect(text("known-key-label")).toBe("Key provenance — known cooperative demo key");
    expect(text("land-area")).toMatch(/^Area: 1\.5/);
    expect(text("land-centre")).toMatch(/^Centre: /);
    expect(text("key-note")).toBe("");
  });

  it("tampered sample is invalid and renders the invalid state", async () => {
    const json = demo("sample-passport-tampered.json");
    const r = await createVerifier().verify(json);
    expect(r.valid).toBe(false);
    renderResult(r, json);
    expect(text("verify-status")).toBe(Status_Invalid);
    expect(text("file-integrity-label")).toBe(File_Integrity_Label_Unverified);
    expect(text("known-key-label")).toBe(KnownKey_Label_Unverified);
    expect(text("signer-line")).toBe("");
  });

  it("tampered sample differs from the sample by exactly one coordinate", () => {
    const a = JSON.parse(demo("sample-passport.json"));
    const b = JSON.parse(demo("sample-passport-tampered.json"));
    expect(b.timestamp).toBe(a.timestamp);
    expect(b.signature).toBe(a.signature);
    const flat = (p: any) => p.geometry.coordinates[0].flat();
    const diff = flat(a).filter((v: number, i: number) => v !== flat(b)[i]);
    expect(diff.length).toBe(1);
  });
});
