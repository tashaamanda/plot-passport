/**
 * src/index.ts — main UI controller for index.html
 *
 * Wires: service worker / tiles-ready, map drawing, polygon validation,
 * forest screening, signing, and QR / JSON output.
 *
 * Requirements: 1.1–1.7, 2.3, 2.4, 2.5, 3.2, 3.3
 */

import { createMapModule, validatePolygon, COOPERATIVE_LABEL } from "./mapModule";
import { forestScreener, type ScreeningResult } from "./forestScreener";
import { createSigner, type GeoJSONPolygon, type PlotPassport } from "./signer";
import { qrModule } from "./qrModule";
import { tilesReady } from "./tileManager";
import { detectCryptoBackend } from "./crypto/adapter";

export const SATELLITE_RISK_LABEL = "Satellite risk screening — pre-check only, not proof";

const SCREENING_MESSAGES: Record<ScreeningResult["status"], string> = {
  no_loss: "No recent forest loss detected",
  loss_detected: "Potential forest loss detected after 2020",
  unavailable: "Forest screening unavailable — please connect to Wi-Fi to download data",
};

export const SCREENING_FAILED_MESSAGE = "Screening failed — please reload the app";

/**
 * Message for an exception thrown during screening. The "connect to Wi-Fi"
 * text is only correct when tiles are genuinely not cached.
 */
export function screeningErrorMessage(tilesCached: boolean): string {
  return tilesCached ? SCREENING_FAILED_MESSAGE : SCREENING_MESSAGES.unavailable;
}

function $<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function show(el: HTMLElement, visible: boolean): void {
  el.classList.toggle("hidden", !visible);
}

/**
 * Show the signed-passport output block. The download button is always visible
 * once signed; the "too large" note and copyable JSON show only when no QR rendered.
 */
export function showPassportOutput(rendered: boolean): void {
  show($("passport"), true);
  show($("qr-canvas"), rendered);
  show($("qr-fallback"), !rendered);
  show($("btn-download"), true);
}

function main(): void {
  const map = createMapModule();
  const signer = createSigner();

  const btnDraw = $<HTMLButtonElement>("btn-draw");
  const btnClose = $<HTMLButtonElement>("btn-close");
  const btnSave = $<HTMLButtonElement>("btn-save");
  const btnSign = $<HTMLButtonElement>("btn-sign");
  const btnDownload = $<HTMLButtonElement>("btn-download");
  const tilesStatus = $("tiles-status");
  const errorEl = $("error");
  const screeningBox = $("screening");
  const screeningResultEl = $("screening-result");
  const satelliteLabelEl = $("satellite-risk-label");
  const passportBox = $("passport");
  const qrCanvas = $<HTMLCanvasElement>("qr-canvas");
  const jsonArea = $<HTMLTextAreaElement>("passport-json");

  $("coop-label").textContent = COOPERATIVE_LABEL;
  satelliteLabelEl.textContent = SATELLITE_RISK_LABEL;

  let savedPolygon: GeoJSONPolygon | null = null;
  let screening: ScreeningResult | null = null;
  let passport: PlotPassport | null = null;

  map.init("map");

  function clearOutputs(): void {
    errorEl.textContent = "";
    show(screeningBox, false);
    show(passportBox, false);
    show(btnSign, false);
    savedPolygon = null;
    screening = null;
    passport = null;
  }

  map.onPolygonChange(() => clearOutputs());

  // --- Crypto fallback indicator -----------------------------------------
  detectCryptoBackend()
    .then((backend) => show($("crypto-fallback"), backend === "noble"))
    .catch(() => show($("crypto-fallback"), true));

  // --- Service worker / tiles-ready ---------------------------------------
  function setTilesReady(): void {
    btnDraw.disabled = false;
    tilesStatus.textContent = "Offline satellite data ready";
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data && event.data.type === "tiles-ready") setTilesReady();
    });
    navigator.serviceWorker.register("/sw.js").catch((err) => {
      console.error("Service worker registration failed", err);
    });
  }
  // Tiles may already be cached from a previous visit.
  tilesReady()
    .then((ready) => {
      if (ready) setTilesReady();
      else tilesStatus.textContent = "Forest screening unavailable — please connect to Wi-Fi to download data";
    })
    .catch(() => {
      tilesStatus.textContent = "Forest screening unavailable — please connect to Wi-Fi to download data";
    });

  // --- Controls ------------------------------------------------------------
  btnDraw.addEventListener("click", () => {
    clearOutputs();
    map.startDraw();
  });

  btnClose.addEventListener("click", () => map.closePolygon());

  btnSave.addEventListener("click", async () => {
    errorEl.textContent = "";
    const polygon = map.getCurrentPolygon();
    if (!polygon) {
      errorEl.textContent = "A plot must have at least 3 points";
      return;
    }
    const validation = validatePolygon(polygon);
    if (!validation.valid) {
      errorEl.textContent = validation.error ?? "";
      return;
    }

    btnSave.disabled = true;
    try {
      const result = await forestScreener.screen(polygon);
      savedPolygon = polygon;
      screening = result;
      screeningResultEl.textContent = SCREENING_MESSAGES[result.status] ?? result.label;
      satelliteLabelEl.textContent = SATELLITE_RISK_LABEL;
      $("screening-time").textContent = `Screening time: ${Math.round(result.durationMs)} ms`;
      show(screeningBox, true);
      show(btnSign, result.status !== "unavailable");
    } catch (err) {
      console.error("Screening failed", err);
      const cached = await tilesReady().catch(() => false);
      errorEl.textContent = screeningErrorMessage(cached);
    } finally {
      btnSave.disabled = false;
    }
  });

  btnSign.addEventListener("click", async () => {
    if (!savedPolygon || !screening) return;
    btnSign.disabled = true;
    try {
      passport = await signer.sign(savedPolygon, screening);
      const rendered = await qrModule.tryRenderQR(passport, qrCanvas);
      showPassportOutput(rendered);
      if (!rendered) jsonArea.value = qrModule.toJSON(passport);
    } catch (err) {
      console.error(err);
      errorEl.textContent = "Could not sign the plot passport";
    } finally {
      btnSign.disabled = false;
    }
  });

  btnDownload.addEventListener("click", () => {
    if (passport) qrModule.downloadJSON(passport);
  });
}

if (typeof document !== "undefined" && document.getElementById("map")) {
  main();
}
