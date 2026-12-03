/**
 * src/verify.ts — Verifier page UI controller.
 *
 * All passport-derived content is written with textContent (never innerHTML).
 * The four mandatory labels and the disclaimer are always rendered.
 */

import { Html5Qrcode } from "html5-qrcode";
import { createVerifier } from "./verifier";
import type { VerificationResult } from "./verifier";
import { computePlotFacts, formatArea, formatCentre } from "./plotFacts";
import { initHeaderScroll } from "./headerScroll";

/** Shown ONLY when the signature is valid. */
export const File_Integrity_Label = "File integrity — unchanged since signed";
/** Shown when the signature is invalid or the input could not be read (or before any input). */
export const File_Integrity_Label_Unverified = "File integrity — could not verify integrity";
export const Satellite_Risk_Label = "Satellite risk screening — pre-check only, not proof";
export const EUDR_Compliance_Label = "EUDR compliance — NOT claimed";
export const KnownKey_Label_Known = "Key provenance — known cooperative demo key";
export const KnownKey_Label_Unknown = "Key provenance — unknown signer";
/** Invalid signature: the claimed key is not trusted, so provenance is not established. */
export const KnownKey_Label_Unverified = "Key provenance — not established, signature invalid";
/** Valid signature, key not in the known list: the claimed signer name is not shown as fact. */
export const Signer_Not_Verified = "Signed by: not verified. This key is not in the co-op's published list.";
/** Muted explanation under the unknown-signer provenance label (valid signature + unknown key only). */
export const Unknown_Key_Note =
  "In this demo, each browser creates its own signing key. A real co-op publishes its officers' keys.";
/** Sample passports served from public/demo (relative to the page, so a sub-path base still works). */
export const SAMPLE_VALID_PATH = "demo/sample-passport.json";
export const SAMPLE_TAMPERED_PATH = "demo/sample-passport-tampered.json";
export const Sample_Error = "Could not load the sample passport";
export const Disclaimer =
  "A valid signature confirms the file has not changed. It does not prove the land data or forest screening result are true.";
export const Status_Valid = "Signature valid — file unchanged since signed";
export const Status_Invalid = "Signature invalid — this record may have been altered";
export const Status_Unreadable = "Couldn't read passport";
export const Camera_Error =
  "Camera unavailable. Please paste the passport JSON or upload a .json file instead.";

const SCREENING_TEXT: Record<string, string> = {
  no_loss: "No recent forest loss detected",
  loss_detected: "Potential forest loss detected after 2020",
  unavailable: "Forest screening was unavailable when signed",
};

/** File integrity label: the "unchanged" text only for a valid signature. */
export function integrityLabel(result: VerificationResult | null): string {
  return result?.valid === true ? File_Integrity_Label : File_Integrity_Label_Unverified;
}

/**
 * Signer line: the name is shown as fact ONLY when the signature is valid AND the key is
 * in the known list. Valid + unknown key never echoes the file's claimed signer_label.
 * Invalid or unreadable records have no signer line.
 */
export function signerLine(result: VerificationResult | null): string {
  if (result?.valid !== true || !result.passport) return "";
  return result.knownKeyResult === true ? `Signed by: ${result.passport.signer_label}` : Signer_Not_Verified;
}
/**
 * Key provenance label. Known/unknown is only meaningful once the signature
 * verified; an invalid record never gets a trusted provenance.
 */
export function keyProvenanceLabel(result: VerificationResult | null): string {
  if (result?.valid === true) {
    return result.knownKeyResult === true ? KnownKey_Label_Known : KnownKey_Label_Unknown;
  }
  if (result && result.passport) return KnownKey_Label_Unverified;
  return KnownKey_Label_Unknown; // unreadable or no input: no signer at all
}

function setText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function setClass(id: string, cls: string): void {
  const el = document.getElementById(id);
  if (el) el.className = cls;
}

function toggle(id: string, visible: boolean): void {
  document.getElementById(id)?.classList.toggle("hidden", !visible);
}

/**
 * Render a verification result (or the idle import state when null).
 * The four mandatory labels and the disclaimer are always populated.
 * Claimed passport data is only shown as trusted when the signature is valid.
 */
export function renderResult(result: VerificationResult | null, rawJson = ""): void {
  const valid = result?.valid === true;
  const passport = result?.passport ?? null;
  const unreadable = result !== null && !valid && !passport;
  const invalid = result !== null && !valid && !!passport;

  setText("file-integrity-label", integrityLabel(result));
  setClass("file-integrity-label", valid ? "" : result ? "bad" : "neutral");
  setText("satellite-risk-label", Satellite_Risk_Label);
  setText("eudr-compliance-label", EUDR_Compliance_Label);
  setText("known-key-label", keyProvenanceLabel(result));
  setClass(
    "known-key-label",
    valid ? (result?.knownKeyResult ? "" : "caution") : invalid ? "bad" : "neutral"
  );
  setText("key-note", valid && result?.knownKeyResult !== true ? Unknown_Key_Note : "");
  setText("disclaimer", Disclaimer);

  setText("verify-status", !result ? "" : valid ? Status_Valid : unreadable ? Status_Unreadable : Status_Invalid);
  setClass("verify-status", !result ? "" : valid ? "valid" : unreadable ? "unreadable" : "invalid");
  setClass("verify-headline", !result ? "" : valid ? "valid" : unreadable ? "unreadable" : "invalid");
  // The verifier's own message is shown for unreadable input (parse / incomplete).
  setText("verify-error", unreadable ? (result?.errorMessage ?? "") : "");

  // Trusted data only when valid.
  setText(
    "screening-label",
    valid && passport ? (SCREENING_TEXT[passport.screening_result] ?? passport.screening_label) : ""
  );
  // Same amber/green treatment as the capture result card: green only for no_loss.
  setClass("screening-label", valid && passport && passport.screening_result !== "no_loss" ? "warn" : "");
  // Land facts computed on this page from the polygon: display only, valid signature only.
  let areaText = "";
  let centreText = "";
  if (valid && passport) {
    try {
      const f = computePlotFacts(passport.geometry);
      areaText = `Area: ${formatArea(f.areaHa)}`;
      centreText = `Centre: ${formatCentre(f.centre)}`;
    } catch {
      // malformed geometry: show nothing rather than a guess
    }
  }
  setText("land-area", areaText);
  setText("land-centre", centreText);
  toggle("land-facts", areaText !== "");
  setText("signer-line", signerLine(result));

  // Technical details: claimed values, labelled unverified when the signature is invalid.
  // Claimed by the file, not verified: only ever shown inside Technical details.
  setText("signer-label", passport ? `${passport.signer_label} (claimed in the file, not verified)` : "");
  setText("public-key", passport?.public_key ?? "");
  setText("raw-json", passport ? rawJson : "");
  setText(
    "tech-note",
    invalid
      ? "Claimed values — unverified. The signature is invalid, so none of this can be trusted."
      : ""
  );
  toggle("tech-details", !!passport);
  (document.getElementById("tech-details") as HTMLDetailsElement | null)?.removeAttribute("open");

  toggle("verify-result", result !== null);
  toggle("import-panel", result === null);
  if (result) {
    const headline = document.getElementById("verify-headline");
    headline?.focus?.({ preventScroll: true });
    window.scrollTo?.(0, 0);
  }
}

export async function submitPassport(json: string): Promise<void> {
  const result = await createVerifier().verify(json);
  renderResult(result, json);
}

/** Fetch a sample passport relative to the page and run it through the normal verify flow. */
export async function loadSample(path: string, submit: (json: string) => Promise<void>): Promise<void> {
  try {
    const res = await fetch(new URL(path, document.baseURI).href);
    if (!res.ok) throw new Error(String(res.status));
    await submit(await res.text());
  } catch {
    setText("scan-error", Sample_Error);
  }
}
export function initVerifierPage(): void {
  renderResult(null);

  const input = document.getElementById("passport-input") as HTMLTextAreaElement | null;
  const fileInput = document.getElementById("passport-file") as HTMLInputElement | null;
  const btnVerify = document.getElementById("btn-verify");
  const btnScan = document.getElementById("btn-scan");
  const btnStop = document.getElementById("btn-stop-scan");
  const btnUpload = document.getElementById("btn-upload");
  const btnAnother = document.getElementById("btn-verify-another");
  const reader = document.getElementById("qr-reader");

  let scanner: Html5Qrcode | null = null;
  let scanning = false;
  let handled = false;

  /** Stop the camera and clear the scanner UI. Safe to call repeatedly. */
  async function stopScanner(): Promise<void> {
    const active = scanner;
    const wasScanning = scanning;
    if (wasScanning) {
      scanning = false;
      scanner = null;
    }
    if (active && wasScanning) {
      try {
        await active.stop();
      } catch {
        // already stopped
      }
      try {
        active.clear();
      } catch {
        // nothing to clear
      }
    }
    if (reader) reader.innerHTML = "";
    btnStop?.classList.add("hidden");
    btnScan?.classList.remove("hidden");
  }

  async function submit(json: string): Promise<void> {
    await stopScanner();
    await submitPassport(json);
  }

  btnVerify?.addEventListener("click", () => {
    void submit(input?.value ?? "");
  });

  // Must stay synchronous: iOS Safari only opens the picker inside the tap's user activation.
  btnUpload?.addEventListener("click", () => {
    if (fileInput) fileInput.value = ""; // choosing the same file again must still fire "change"
    fileInput?.click();
  });
  document.getElementById("btn-sample")?.addEventListener("click", () => {
    setText("scan-error", "");
    void loadSample(SAMPLE_VALID_PATH, submit);
  });
  document.getElementById("btn-sample-tampered")?.addEventListener("click", () => {
    setText("scan-error", "");
    void loadSample(SAMPLE_TAMPERED_PATH, submit);
  });

  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      fileInput.value = ""; // allow re-selecting the same file
      await submit(text);
    } catch {
      renderResult({ valid: false, passport: null, errorMessage: "Could not read file", knownKeyResult: null });
    }
  });

  btnAnother?.addEventListener("click", () => {
    void stopScanner();
    if (input) input.value = "";
    if (fileInput) fileInput.value = "";
    setText("scan-error", "");
    (document.getElementById("paste-details") as HTMLDetailsElement | null)?.removeAttribute("open");
    renderResult(null);
    btnScan?.focus?.();
  });

  btnScan?.addEventListener("click", async () => {
    setText("scan-error", "");
    handled = false;
    try {
      const instance = new Html5Qrcode("qr-reader");
      scanner = instance;
      await instance.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: 250 },
        (decodedText: string) => {
          // Several frames can decode before stop() resolves; act on the first only.
          if (handled) return;
          handled = true;
          if (input) input.value = decodedText;
          void submit(decodedText); // stops and clears the camera before rendering
        },
        () => {
          // per-frame decode failures are expected; ignore
        }
      );
      scanning = true;
      btnScan.classList.add("hidden");
      btnStop?.classList.remove("hidden");
      if (handled) void stopScanner(); // a QR was read while start() was still resolving
    } catch {
      scanning = false;
      scanner = null;
      setText("scan-error", Camera_Error);
    }
  });

  btnStop?.addEventListener("click", () => {
    void stopScanner();
  });

  // Never leave the camera running if the page is hidden or closed.
  window.addEventListener("pagehide", () => {
    void stopScanner();
  });
}

if (typeof document !== "undefined" && document.getElementById("verify-result")) {
  initHeaderScroll();
  initVerifierPage();
}
