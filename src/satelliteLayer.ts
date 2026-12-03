/**
 * src/satelliteLayer.ts
 *
 * Draws the cached satellite data on the map, entirely offline, onto one canvas in its
 * own pane BELOW the drawn plot (pane z-index 250 < overlayPane 400). Z-order inside the
 * canvas: coverage outline, JRC 2020 forest fill, loss squares. This is NOT a base map
 * or tile layer: no TileLayer, no network.
 *
 * Only the visible window is rendered (at screen resolution, nearest-neighbour), only at
 * zoom >= OVERLAY_MIN_ZOOM, and re-rendered after the map moves/zooms (rAF-debounced).
 */
import L from "leaflet";
import { COVERAGE_BBOX, OVERLAY_MIN_ZOOM } from "./config/datasets";
import { loadSatelliteData, getLoadedSatelliteData, paintOverlay } from "./satelliteData";

/** Quick Silver #9EA99C (--quick-silver in src/ui.css). */
const OUTLINE_COLOUR = "#9ea99c";
/** Upper bound on canvas pixels painted per render; resolution is halved until below it. */
export const MAX_PAINT_PIXELS = 3_000_000;
/** Extra canvas margin around the viewport (fraction of its size) so short pans stay covered. */
const PAD = 0.1;

export interface SatelliteOverlay {
  /** Re-render now-ish (e.g. after the tiles finished caching). */
  refresh(): void;
  destroy(): void;
}

/** Resolution scale (device pixels per CSS pixel) keeping the paint within the cap. */
export function chooseScale(cssW: number, cssH: number, dpr: number): number {
  let s = Math.max(0.25, Math.min(dpr || 1, 2));
  while (s > 0.25 && cssW * cssH * s * s > MAX_PAINT_PIXELS) s /= 2;
  return s;
}

export function attachSatelliteOverlay(map: L.Map): SatelliteOverlay {
  const pane = map.createPane("satellite");
  pane.style.zIndex = "250";
  pane.style.pointerEvents = "none";
  const canvas = L.DomUtil.create("canvas", "satellite-canvas", pane) as HTMLCanvasElement;
  canvas.style.position = "absolute";
  const layerA = document.createElement("canvas");
  const layerB = document.createElement("canvas");
  let raf = 0;
  let renderToken = 0;
  let destroyed = false;

  function draw(): void {
    raf = 0;
    if (destroyed) return;
    const token = ++renderToken;
    const size = map.getSize();
    if (size.x === 0 || size.y === 0) return;
    const padX = Math.round(size.x * PAD);
    const padY = Math.round(size.y * PAD);
    const cssW = size.x + 2 * padX;
    const cssH = size.y + 2 * padY;
    const s = chooseScale(cssW, cssH, window.devicePixelRatio);
    const W = Math.max(1, Math.round(cssW * s));
    const H = Math.max(1, Math.round(cssH * s));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([-padX, -padY]));
    canvas.style.visibility = "visible";
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);

    // 1. Coverage outline (thin dashed Quick Silver), derived from COVERAGE_BBOX.
    const nw = map.latLngToContainerPoint([COVERAGE_BBOX.north, COVERAGE_BBOX.west]);
    const se = map.latLngToContainerPoint([COVERAGE_BBOX.south, COVERAGE_BBOX.east]);
    ctx.save();
    ctx.strokeStyle = OUTLINE_COLOUR;
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.setLineDash([6 * s, 4 * s]);
    ctx.strokeRect((nw.x + padX) * s, (nw.y + padY) * s, (se.x - nw.x) * s, (se.y - nw.y) * s);
    ctx.restore();

    if (map.getZoom() < OVERLAY_MIN_ZOOM) return;

    // 2/3. Rasters. Decode once; until then kick off the load and re-render when done.
    const data = getLoadedSatelliteData();
    if (!data) {
      void loadSatelliteData().then((d) => {
        if (d && !destroyed && token === renderToken) schedule();
      });
      return;
    }
    const lng0 = map.containerPointToLatLng([-padX, 0]).lng;
    const lng1 = map.containerPointToLatLng([size.x + padX, 0]).lng;
    const dLng = (lng1 - lng0) / W;
    const latRow = (y: number): number => map.containerPointToLatLng([0, y / s - padY + 0.5 / s]).lat;
    const forest = new Uint32Array(W * H);
    const loss = new Uint32Array(W * H);
    paintOverlay(
      data,
      { width: W, height: H, lng: (x) => lng0 + (x + 0.5) * dLng, lat: latRow },
      forest,
      loss
    );
    for (const [cv, px] of [
      [layerA, forest],
      [layerB, loss],
    ] as const) {
      cv.width = W;
      cv.height = H;
      const img = new ImageData(new Uint8ClampedArray(px.buffer), W, H);
      cv.getContext("2d")!.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(cv, 0, 0);
    }
  }

  function schedule(): void {
    if (raf || destroyed) return;
    raf = requestAnimationFrame(draw);
  }

  const onZoomStart = (): void => {
    canvas.style.visibility = "hidden"; // zoom animation would scale a stale bitmap
  };
  map.on("moveend resize", schedule);
  map.on("zoomstart", onZoomStart);
  schedule();

  return {
    refresh: schedule,
    destroy(): void {
      destroyed = true;
      map.off("moveend resize", schedule);
      map.off("zoomstart", onZoomStart);
      if (raf) cancelAnimationFrame(raf);
      canvas.remove();
    },
  };
}
