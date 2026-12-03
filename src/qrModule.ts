/**
 * src/qrModule.ts
 *
 * QRModule — renders a signed passport as a QR code (error-correction level L)
 * when the canonical JSON fits; otherwise returns false so the UI can offer
 * copyable JSON / file download instead.
 *
 * Requirements: 3.3
 */

import QRCode from "qrcode";
import { canonicalise } from "./canonicalJSON";
import type { PlotPassport } from "./signer";

export const QR_MAX_BYTES = 2800;

export interface QRModule {
  tryRenderQR(passport: PlotPassport, canvasEl: HTMLCanvasElement): Promise<boolean>;
  toJSON(passport: PlotPassport): string;
  downloadJSON(passport: PlotPassport): void;
}

export function createQRModule(): QRModule {
  function toJSON(passport: PlotPassport): string {
    return canonicalise(passport);
  }

  async function tryRenderQR(
    passport: PlotPassport,
    canvasEl: HTMLCanvasElement
  ): Promise<boolean> {
    const json = toJSON(passport);
    if (new TextEncoder().encode(json).length > QR_MAX_BYTES) return false;
    try {
      await QRCode.toCanvas(canvasEl, json, { errorCorrectionLevel: "L" });
      return true;
    } catch {
      return false;
    }
  }

  function downloadJSON(passport: PlotPassport): void {
    const blob = new Blob([toJSON(passport)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plot-passport-${passport.id}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return { tryRenderQR, toJSON, downloadJSON };
}

export const qrModule: QRModule = createQRModule();
