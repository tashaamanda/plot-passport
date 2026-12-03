/**
 * src/verify.ts — Verifier page UI controller.
 *
 * All passport-derived content is written with textContent (never innerHTML).
 * The four mandatory labels and the disclaimer are always rendered.
 */

import { Html5Qrcode } from "html5-qrcode";
import { createVerifier } from "./verifier";
import type { VerificationResult } from "./verifier";

export const File_Integrity_Label = "File integrity — unchanged since signed";
export const Satellite_Risk_Label = "Satellite risk screening — pre-check only, not proof";
export const EUDR_Compliance_Label = "EUDR compliance — NOT claimed";
export const KnownKey_Label_Known = "Key provenance — known cooperative demo key";
export const KnownKey_Label_Unknown = "Key provenance — unknown signer";
export const Disclaimer =
  "A valid signature confirms the file has not changed. It does not prove the land data or forest screening result are true.";
export const Status_Valid = "Signature valid — file unchanged since signed";
export const Status_Invalid = "Signature invalid — this record may have been altered";
export const Camera_Error =
  "Camera unavailable. Please paste the passport JSON or upload a .json file instead.";

function setText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

/** Render a verification result (or the idle state when null). Always shows all labels. */
export function renderResult(result: VerificationResult | null): void {
  setText("file-integrity-label", File_Integrity_Label);
  setText("satellite-risk-label", Satellite_Risk_Label);
  setText("eudr-compliance-label", EUDR_Compliance_Label);
  // null (parse/incomplete errors) means provenance cannot be established.
  setText(
    "known-key-label",
    result?.knownKeyResult === true ? KnownKey_Label_Known : KnownKey_Label_Unknown
  );
  setText("disclaimer", Disclaimer);

  const status = document.getElementById("verify-status");
  if (status) {
    status.textContent = result ? (result.valid ? Status_Valid : Status_Invalid) : "";
    status.className = result ? (result.valid ? "valid" : "invalid") : "";
  }

  // Verifier's errorMessage is shown for parse/incomplete errors (no passport).
  setText("verify-error", result && !result.valid && !result.passport ? (result.errorMessage ?? "") : "");

  setText("signer-label", result?.passport?.signer_label ?? "");
  setText("public-key", result?.passport?.public_key ?? "");
  setText("screening-label", result?.passport?.screening_label ?? "");
}

export async function submitPassport(json: string): Promise<void> {
  const result = await createVerifier().verify(json);
  renderResult(result);
}

export function initVerifierPage(): void {
  renderResult(null);

  const input = document.getElementById("passport-input") as HTMLTextAreaElement | null;
  const fileInput = document.getElementById("passport-file") as HTMLInputElement | null;
  const btnVerify = document.getElementById("btn-verify");
  const btnScan = document.getElementById("btn-scan");
  const btnStop = document.getElementById("btn-stop-scan");

  btnVerify?.addEventListener("click", () => {
    void submitPassport(input?.value ?? "");
  });

  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      await submitPassport(await file.text());
    } catch {
      renderResult({ valid: false, passport: null, errorMessage: "Could not read file", knownKeyResult: null });
    }
  });

  let scanner: Html5Qrcode | null = null;
  let scanning = false;

  async function stopScanner(): Promise<void> {
    if (scanner && scanning) {
      scanning = false;
      try {
        await scanner.stop();
        scanner.clear();
      } catch {
        // already stopped
      }
    }
    btnStop?.classList.add("hidden");
    btnScan?.classList.remove("hidden");
  }

  btnScan?.addEventListener("click", async () => {
    setText("scan-error", "");
    try {
      scanner = new Html5Qrcode("qr-reader");
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: 250 },
        (decodedText: string) => {
          void stopScanner();
          if (input) input.value = decodedText;
          void submitPassport(decodedText);
        },
        () => {
          // per-frame decode failures are expected; ignore
        }
      );
      scanning = true;
      btnScan.classList.add("hidden");
      btnStop?.classList.remove("hidden");
    } catch {
      scanning = false;
      setText("scan-error", Camera_Error);
    }
  });

  btnStop?.addEventListener("click", () => {
    void stopScanner();
  });
}

if (typeof document !== "undefined" && document.getElementById("verify-result")) {
  initVerifierPage();
}
