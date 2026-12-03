/**
 * src/mapModule.ts
 *
 * MapModule — Leaflet map with polygon drawing. NO TileLayer or base layer of any
 * kind (steering rule): the only background is the plain #f0ede8 CSS colour.
 *
 * Requirements: 1.3, 1.4, 1.7
 */

import L from "leaflet";
import "leaflet-draw";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
import kinks from "@turf/kinks";
import type { GeoJSONPolygon } from "./signer";
import { OVERLAY_MIN_ZOOM } from "./config/datasets";
import { DEMO_LOCATIONS } from "./config/demoLocations";
import { attachSatelliteOverlay, type SatelliteOverlay } from "./satelliteLayer";

export const COOPERATIVE_LABEL = "Koperasi Kopi Demo Kintamani — demo data";
/** Short form of the map chip, shown by CSS only under 480px; the full label stays in the header. */
export const COOPERATIVE_LABEL_SHORT = "Demo co-op — demo data";
export const MAP_BACKGROUND = "#f0ede8";
export const ERR_TOO_FEW_POINTS = "A plot must have at least 3 points";
/** Plot polygon style (presentation only). Mirrors --kombu in src/ui.css. */
const PLOT_COLOUR = "#394931";
const PLOT_SHAPE = {
  stroke: true,
  color: PLOT_COLOUR,
  weight: 2.5,
  opacity: 1,
  fill: true,
  fillColor: PLOT_COLOUR,
  fillOpacity: 0.14,
  clickable: true,
};
/** Farm-scale start view and zoom limits (no base layer, so maxZoom must be explicit). */
export const INITIAL_ZOOM = 16;
export const INITIAL_CENTRE: [number, number] = [DEMO_LOCATIONS[0].lat, DEMO_LOCATIONS[0].lng];
export const MIN_ZOOM = 8;
export const MAX_ZOOM = 19;
export const ZOOM_NOTE_TEXT = "Zoom in to see satellite data";
export const LEGEND_FOREST_TEXT = "Forest in 2020";
export const LEGEND_LOSS_TEXT = "Forest loss since 2021";
export const LEGEND_SOURCE_TEXT = "Data from Hansen GFC and JRC GFC2020, cached on this device";
export const ERR_SELF_INTERSECTING = "Plot boundary must not cross itself";

export interface MapModule {
  init(containerId: string): void;
  startDraw(): void;
  closePolygon(): void;
  getCurrentPolygon(): GeoJSONPolygon | null;
  onPolygonChange(callback: (polygon: GeoJSONPolygon | null) => void): void;
  /** UI hint only: fires true when a draw session starts and false when it ends. */
  onDrawStateChange(callback: (drawing: boolean) => void): void;
  reset(): void;
  /** Move the map only (setView); an in-progress drawing is left alone. */
  goTo(lat: number, lng: number, zoom?: number): void;
  /** Re-render the satellite overlay (e.g. once the tiles finished caching). */
  refreshOverlay(): void;
}

export interface PolygonValidation {
  valid: boolean;
  error: string | null;
}

/** Number of distinct vertices in the first ring (ignores a repeated closing vertex). */
function vertexCount(polygon: GeoJSONPolygon): number {
  const ring = polygon.coordinates?.[0] ?? [];
  if (ring.length > 1) {
    const [fx, fy] = ring[0];
    const [lx, ly] = ring[ring.length - 1];
    if (fx === lx && fy === ly) return ring.length - 1;
  }
  return ring.length;
}

/** Pure polygon validation: >= 3 vertices and no self-intersection (turf kinks). */
export function validatePolygon(polygon: GeoJSONPolygon): PolygonValidation {
  if (vertexCount(polygon) < 3) {
    return { valid: false, error: ERR_TOO_FEW_POINTS };
  }
  const ring = polygon.coordinates[0];
  const closed =
    ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
      ? ring
      : [...ring, ring[0]];
  const result = kinks({ type: "Polygon", coordinates: [closed] });
  if (result.features.length > 0) {
    return { valid: false, error: ERR_SELF_INTERSECTING };
  }
  return { valid: true, error: null };
}

/** Convert a Leaflet layer's vertices to a closed GeoJSON polygon, or null if < 3 vertices. */
function layerToPolygon(layer: L.Polygon): GeoJSONPolygon | null {
  const latlngs = layer.getLatLngs()[0] as L.LatLng[];
  if (!latlngs || latlngs.length < 3) return null;
  const ring: [number, number][] = latlngs.map((p) => [p.lng, p.lat]);
  ring.push([ring[0][0], ring[0][1]]);
  return { type: "Polygon", coordinates: [ring] };
}

// leaflet-draw ships no bundled types; keep the surface we use minimal.
/* eslint-disable @typescript-eslint/no-explicit-any */
const LD = L as any;

export function createMapModule(): MapModule {
  let map: L.Map | null = null;
  let drawnItems: L.FeatureGroup | null = null;
  let activeHandler: any = null;
  let overlay: SatelliteOverlay | null = null;
  let current: GeoJSONPolygon | null = null;
  const listeners: Array<(polygon: GeoJSONPolygon | null) => void> = [];
  const drawListeners: Array<(drawing: boolean) => void> = [];

  function emit(polygon: GeoJSONPolygon | null): void {
    current = polygon;
    listeners.forEach((cb) => cb(polygon));
  }

  function refreshFromLayers(): void {
    const layers = drawnItems ? (drawnItems.getLayers() as L.Polygon[]) : [];
    emit(layers.length > 0 ? layerToPolygon(layers[0]) : null);
  }

  return {
    init(containerId: string): void {
      const container = document.getElementById(containerId);
      if (!container) throw new Error(`Map container not found: ${containerId}`);
      container.style.background = MAP_BACKGROUND;

      // No TileLayer / base layer — deliberately.
      // zoomAnimation off: the satellite canvas is re-rendered per zoom level, not scaled.
      map = L.map(container, {
        center: INITIAL_CENTRE,
        zoom: INITIAL_ZOOM,
        minZoom: MIN_ZOOM,
        maxZoom: MAX_ZOOM,
        zoomAnimation: false,
      });
      overlay = attachSatelliteOverlay(map);
      drawnItems = new L.FeatureGroup().addTo(map);

      // Draw toolbar: polygon only.
      const drawControl = new LD.Control.Draw({
        draw: {
          polygon: { allowIntersection: true, showArea: false, shapeOptions: PLOT_SHAPE },
          polyline: false,
          rectangle: false,
          circle: false,
          marker: false,
          circlemarker: false,
        },
        edit: {
          featureGroup: drawnItems,
          selectedPathOptions: { ...PLOT_SHAPE, dashArray: "6, 6", maintainColor: true },
        },
      });
      map.addControl(drawControl);

      // Bottom-left stack (Leaflet puts later controls above earlier ones):
      // metric scale at the bottom, the cooperative label above it.
      L.control.scale({ imperial: false, metric: true, position: "bottomleft" }).addTo(map);
      const LabelControl = L.Control.extend({
        onAdd() {
          const div = L.DomUtil.create("div", "cooperative-label");
          // Two spans toggled by a media query in src/ui.css; the full name stays available
          // to assistive tech and on hover via aria-label/title.
          div.setAttribute("aria-label", COOPERATIVE_LABEL);
          div.title = COOPERATIVE_LABEL;
          const full = L.DomUtil.create("span", "coop-full", div);
          full.textContent = COOPERATIVE_LABEL;
          const short = L.DomUtil.create("span", "coop-short", div);
          short.textContent = COOPERATIVE_LABEL_SHORT;
          short.setAttribute("aria-hidden", "true");
          return div;
        },
      });
      new LabelControl({ position: "bottomleft" }).addTo(map);

      // Legend (bottom-right, above the attribution) and zoom note (top-left, below the tools).
      const legendEl = L.DomUtil.create("div", "map-legend");
      legendEl.setAttribute("aria-label", "Map legend");
      for (const [cls, text] of [
        ["forest", LEGEND_FOREST_TEXT],
        ["loss", LEGEND_LOSS_TEXT],
      ]) {
        const row = L.DomUtil.create("div", "legend-row", legendEl);
        L.DomUtil.create("span", `legend-swatch ${cls}`, row);
        L.DomUtil.create("span", "legend-text", row).textContent = text;
      }
      L.DomUtil.create("p", "legend-source", legendEl).textContent = LEGEND_SOURCE_TEXT;
      L.DomEvent.disableClickPropagation(legendEl);
      L.DomEvent.on(legendEl, "click", () => legendEl.classList.toggle("expanded"));
      const LegendControl = L.Control.extend({ onAdd: () => legendEl });
      new LegendControl({ position: "bottomright" }).addTo(map);

      const noteEl = L.DomUtil.create("div", "zoom-note");
      noteEl.textContent = ZOOM_NOTE_TEXT;
      noteEl.setAttribute("role", "status");
      const NoteControl = L.Control.extend({ onAdd: () => noteEl });
      new NoteControl({ position: "topleft" }).addTo(map);
      const syncZoomUi = (): void => {
        const detailed = map!.getZoom() >= OVERLAY_MIN_ZOOM;
        legendEl.classList.toggle("hidden", !detailed);
        noteEl.classList.toggle("hidden", detailed);
      };
      map.on("zoomend", syncZoomUi);
      syncZoomUi();

      map.on(LD.Draw.Event.CREATED, (e: any) => {
        activeHandler = null;
        drawnItems!.clearLayers();
        drawnItems!.addLayer(e.layer);
        refreshFromLayers();
      });
      map.on(LD.Draw.Event.EDITED, refreshFromLayers);
      map.on(LD.Draw.Event.DELETED, refreshFromLayers);
      map.on(LD.Draw.Event.DRAWSTART, () => drawListeners.forEach((cb) => cb(true)));
      map.on(LD.Draw.Event.DRAWSTOP, () => {
        activeHandler = null;
        drawListeners.forEach((cb) => cb(false));
      });
    },

    startDraw(): void {
      if (!map) return;
      if (activeHandler) activeHandler.disable();
      activeHandler = new LD.Draw.Polygon(map, {
        allowIntersection: true,
        showArea: false,
        shapeOptions: PLOT_SHAPE,
      });
      activeHandler.enable();
    },

    closePolygon(): void {
      // completeShape() connects the last vertex to the first and fires draw:created.
      if (activeHandler && typeof activeHandler.completeShape === "function") {
        activeHandler.completeShape();
      }
    },

    getCurrentPolygon(): GeoJSONPolygon | null {
      return current;
    },

    onPolygonChange(callback): void {
      listeners.push(callback);
    },

    onDrawStateChange(callback): void {
      drawListeners.push(callback);
    },
    goTo(lat: number, lng: number, zoom: number = 17): void {
      map?.setView([lat, lng], zoom);
    },
    refreshOverlay(): void {
      overlay?.refresh();
    },
    reset(): void {
      if (activeHandler) {
        activeHandler.disable();
        activeHandler = null;
      }
      drawnItems?.clearLayers();
      emit(null);
    },
  };
}
