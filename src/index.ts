/**
 * src/index.ts — main UI controller for index.html
 *
 * Wires: service worker / tiles-ready, map drawing, polygon validation,
 * forest screening, signing, and QR / JSON output.
 *
 * Requirements: 1.1–1.7, 2.3, 2.4, 2.5, 3.2, 3.3
 */

import { createMapModule, validatePolygon, COOPERATIVE_LABEL, LEGEND_SOURCE_TEXT } from "./mapModule";
import { forestScreener, type ScreeningResult } from "./forestScreener";
import { createSigner, type GeoJSONPolygon, type PlotPassport } from "./signer";
import { qrModule } from "./qrModule";
import { tilesReady } from "./tileManager";
import { detectCryptoBackend } from "./crypto/adapter";
import { polygonCoverage, noDataResult, NO_DATA_MESSAGE } from "./coverage";
import { computePlotFacts, formatArea, formatCentre } from "./plotFacts";
import { DEMO_LOCATIONS, DEMO_ZOOM } from "./config/demoLocations";
import { initHeaderScroll } from "./headerScroll";

export const TILES_READY_TEXT = "Offline data ready";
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

/** Show this device's PUBLIC key (the passport's public_key) in the signed card. */
export function showDeviceKey(publicKey: string): void {
  const el = document.getElementById("device-key");
  if (el) el.textContent = publicKey;
  const fb = document.getElementById("copy-feedback");
  if (fb) fb.textContent = "";
}
/** Copy text to the clipboard, falling back to select-and-copy. Resolves true on success. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the select-and-copy fallback
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand?.("copy") ?? false;
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}
export type Step = "draw" | "close" | "save" | "sign" | "done";
export const STEP_ORDER: Step[] = ["draw", "close", "save", "sign"];
export const STEP_TEXT: Record<Step, string> = {
  draw: "Draw plot",
  close: "Close boundary",
  save: "Save & screen",
  sign: "Confirm & sign",
  done: "Passport signed",
};

/** Which action is the current one, given the flow state. */
export function currentStep(state: {
  signed: boolean;
  screened: boolean;
  hasPolygon: boolean;
  drawing: boolean;
}): Step {
  if (state.drawing) return "close";
  if (state.signed) return "done";
  if (state.screened) return "sign";
  if (state.hasPolygon) return "save";
  return "draw";
}

/** Highlight the current action button (filled) and update the step indicator. */
export function applyStep(step: Step): void {
  const ids: Record<Exclude<Step, "done">, string> = {
    draw: "btn-draw",
    close: "btn-close",
    save: "btn-save",
    sign: "btn-sign",
  };
  for (const key of STEP_ORDER) {
    document.getElementById(ids[key as Exclude<Step, "done">])?.classList.toggle("current", key === step);
  }
  const idx = step === "done" ? STEP_ORDER.length : STEP_ORDER.indexOf(step);
  document.querySelectorAll<HTMLElement>("#step-indicator li").forEach((li, i) => {
    li.classList.toggle("current", i === idx);
    li.classList.toggle("done", i < idx);
    if (i === idx) li.setAttribute("aria-current", "step");
    else li.removeAttribute("aria-current");
  });
  const text = document.getElementById("step-text");
  if (text) text.textContent = STEP_TEXT[step];
}

/**
 * Size the QR canvas so each module covers a whole number of device pixels
 * (crisp edges), without ever exceeding the available CSS width. The canvas
 * bitmap, including its quiet zone, is never altered.
 */
export function fitQrCanvas(canvas: HTMLCanvasElement, availCssWidth: number, dpr = 1): void {
  const QR_SCALE = 4; // qrcode's default pixels per module
  if (!canvas.width || canvas.width % QR_SCALE !== 0 || availCssWidth <= 0) return;
  const modules = canvas.width / QR_SCALE; // includes the 4-module quiet zone each side
  const perModule = Math.max(1, Math.floor((availCssWidth * dpr) / modules));
  const cssWidth = (modules * perModule) / dpr;
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssWidth}px`;
}

/** Display-only plot facts (never part of the signed passport). */
export function plotFactLines(polygon: GeoJSONPolygon): [string, string, string] {
  const f = computePlotFacts(polygon);
  return [`Area: ${formatArea(f.areaHa)}`, `Centre: ${formatCentre(f.centre)}`, `Corners: ${f.corners}`];
}

function main(): void {
  initHeaderScroll();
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
  $("map-coop").textContent = COOPERATIVE_LABEL;
  $("data-source").textContent = LEGEND_SOURCE_TEXT;
  satelliteLabelEl.textContent = SATELLITE_RISK_LABEL;

  let savedPolygon: GeoJSONPolygon | null = null;
  let screening: ScreeningResult | null = null;
  let passport: PlotPassport | null = null;
  let hasPolygon = false;
  let drawing = false;
  const mapHint = $("map-hint");
  const drawStrip = $("draw-strip");

  function refreshStep(): void {
    applyStep(
      currentStep({
        signed: passport !== null,
        screened: screening !== null && screening.status !== "unavailable",
        hasPolygon,
        drawing,
      })
    );
    btnSign.disabled = !(savedPolygon && screening && screening.status !== "unavailable");
    show(mapHint, !drawing && !hasPolygon);
    show(drawStrip, drawing);
    // Once signed, the action bar must not overlay the QR card / download button.
    document.querySelector(".capture")?.classList.toggle("is-signed", passport !== null && !drawing);
  }

  map.init("map");

  // Leaflet's top-left controls start below the top strip (+ the reserved drawing strip).
  const mapWrap = document.querySelector<HTMLElement>(".map-wrap");
  const topStrip = $("map-top");
  const syncStripHeight = (): void => {
    mapWrap?.style.setProperty("--strip-h", `${topStrip.offsetHeight}px`);
  };
  syncStripHeight();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(syncStripHeight).observe(topStrip);

  function clearOutputs(): void {
    errorEl.textContent = "";
    show(screeningBox, false);
    show(passportBox, false);
    savedPolygon = null;
    screening = null;
    passport = null;
    refreshStep();
  }

  const factsBox = $("plot-facts");
  function showPlotFacts(polygon: GeoJSONPolygon | null): void {
    if (!polygon) {
      show(factsBox, false);
      return;
    }
    try {
      const [area, centre, corners] = plotFactLines(polygon);
      $("plot-area").textContent = area;
      $("plot-centre").textContent = centre;
      $("plot-corners").textContent = corners;
      show(factsBox, true);
    } catch {
      show(factsBox, false);
    }
  }
  map.onPolygonChange((polygon) => {
    hasPolygon = polygon !== null;
    clearOutputs();
    showPlotFacts(polygon);
  });

  // --- Demo locations: pan the map only (an in-progress drawing is kept) ---
  $("btn-demo-loss").addEventListener("click", () => {
    map.goTo(DEMO_LOCATIONS[0].lat, DEMO_LOCATIONS[0].lng, DEMO_ZOOM);
  });
  $("btn-demo-intact").addEventListener("click", () => {
    map.goTo(DEMO_LOCATIONS[1].lat, DEMO_LOCATIONS[1].lng, DEMO_ZOOM);
  });
  map.onDrawStateChange((active) => {
    drawing = active;
    if (active) show(factsBox, false); // facts belong to a closed boundary
    refreshStep();
  });

  // --- Crypto fallback indicator -----------------------------------------
  detectCryptoBackend()
    .then((backend) => show($("crypto-fallback"), backend === "noble"))
    .catch(() => show($("crypto-fallback"), true));

  // --- Service worker / tiles-ready ---------------------------------------
  function setTilesReady(): void {
    btnDraw.disabled = false;
    tilesStatus.textContent = TILES_READY_TEXT;
    tilesStatus.className = "";
    map.refreshOverlay(); // tiles just became available: draw the satellite data
  }

  function setTilesUnavailable(): void {
    tilesStatus.textContent = "Forest screening unavailable — please connect to Wi-Fi to download data";
    tilesStatus.className = "warn";
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data && event.data.type === "tiles-ready") setTilesReady();
    });
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((err) => {
      console.error("Service worker registration failed", err);
    });
  }
  // Tiles may already be cached from a previous visit.
  tilesReady()
    .then((ready) => {
      if (ready) setTilesReady();
      else setTilesUnavailable();
    })
    .catch(() => setTilesUnavailable());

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
      // Coverage guard: any corner outside the cached tiles -> no screening, no signing.
      const outOfCoverage = polygonCoverage(polygon) !== "inside";
      const result = outOfCoverage ? noDataResult() : await forestScreener.screen(polygon);
      savedPolygon = polygon;
      screening = result;
      screeningResultEl.textContent = outOfCoverage
        ? NO_DATA_MESSAGE
        : (SCREENING_MESSAGES[result.status] ?? result.label);
      satelliteLabelEl.textContent = SATELLITE_RISK_LABEL;
      $("screening-time").textContent = outOfCoverage
        ? ""
        : `Screening time: ${Math.round(result.durationMs)} ms`;
      screeningBox.classList.toggle("warn", result.status !== "no_loss");
      show(screeningBox, true);
      refreshStep();
      // Bring the result fully above the fixed action bar (CSS scroll-margin-bottom).
      screeningBox.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    } catch (err) {
      console.error("Screening failed", err);
      const cached = await tilesReady().catch(() => false);
      errorEl.textContent = screeningErrorMessage(cached);
    } finally {
      btnSave.disabled = false;
    }
  });

  function fitQr(): void {
    // Available width = card content width minus the QR frame's own padding and border.
    const box = qrCanvas.parentElement;
    const card = box?.parentElement;
    let avail = 300;
    if (box && card) {
      const num = (v: string): number => parseFloat(v) || 0;
      const cs = getComputedStyle(card);
      const bs = getComputedStyle(box);
      avail =
        card.clientWidth -
        num(cs.paddingLeft) -
        num(cs.paddingRight) -
        num(bs.paddingLeft) -
        num(bs.paddingRight) -
        num(bs.borderLeftWidth) -
        num(bs.borderRightWidth);
    }
    fitQrCanvas(qrCanvas, Math.min(avail, 240), window.devicePixelRatio || 1);
  }
  window.addEventListener("resize", () => {
    if (!passportBox.classList.contains("hidden") && !qrCanvas.classList.contains("hidden")) fitQr();
  });

  btnSign.addEventListener("click", async () => {
    if (!savedPolygon || !screening || screening.status === "unavailable") return;
    btnSign.disabled = true;
    try {
      passport = await signer.sign(savedPolygon, screening);
      const rendered = await qrModule.tryRenderQR(passport, qrCanvas);
      showPassportOutput(rendered);
      showDeviceKey(passport.public_key);
      if (rendered) fitQr();
      else jsonArea.value = qrModule.toJSON(passport);
      refreshStep();
      passportBox.scrollIntoView?.({ block: "start", behavior: "smooth" });
    } catch (err) {
      console.error(err);
      errorEl.textContent = "Could not sign the plot passport";
    } finally {
      refreshStep();
    }
  });

  document.getElementById("btn-copy-key")?.addEventListener("click", async () => {
    if (!passport) return;
    const ok = await copyText(passport.public_key);
    const fb = document.getElementById("copy-feedback");
    if (fb) {
      fb.textContent = ok ? "Copied" : "Copy failed";
      setTimeout(() => { fb.textContent = ""; }, 2000);
    }
  });
  btnDownload.addEventListener("click", () => {
    if (passport) qrModule.downloadJSON(passport);
  });

  refreshStep();
}

if (typeof document !== "undefined" && document.getElementById("map")) {
  main();
}
