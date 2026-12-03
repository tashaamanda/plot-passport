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

export const COOPERATIVE_LABEL = "Koperasi Kopi Demo Kintamani — demo data";
export const MAP_BACKGROUND = "#f0ede8";
export const ERR_TOO_FEW_POINTS = "A plot must have at least 3 points";
export const ERR_SELF_INTERSECTING = "Plot boundary must not cross itself";

export interface MapModule {
  init(containerId: string): void;
  startDraw(): void;
  closePolygon(): void;
  getCurrentPolygon(): GeoJSONPolygon | null;
  onPolygonChange(callback: (polygon: GeoJSONPolygon | null) => void): void;
  reset(): void;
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
  let current: GeoJSONPolygon | null = null;
  const listeners: Array<(polygon: GeoJSONPolygon | null) => void> = [];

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
      map = L.map(container, { center: [-8.25, 115.2], zoom: 11 });
      drawnItems = new L.FeatureGroup().addTo(map);

      // Draw toolbar: polygon only.
      const drawControl = new LD.Control.Draw({
        draw: {
          polygon: { allowIntersection: true, showArea: false },
          polyline: false,
          rectangle: false,
          circle: false,
          marker: false,
          circlemarker: false,
        },
        edit: { featureGroup: drawnItems },
      });
      map.addControl(drawControl);

      // Fixed cooperative label (bottom-left corner).
      const LabelControl = L.Control.extend({
        onAdd() {
          const div = L.DomUtil.create("div", "cooperative-label");
          div.textContent = COOPERATIVE_LABEL;
          div.style.cssText =
            "background:rgba(255,255,255,0.85);padding:2px 6px;font-size:12px;border-radius:3px;";
          return div;
        },
      });
      new LabelControl({ position: "bottomleft" }).addTo(map);

      map.on(LD.Draw.Event.CREATED, (e: any) => {
        activeHandler = null;
        drawnItems!.clearLayers();
        drawnItems!.addLayer(e.layer);
        refreshFromLayers();
      });
      map.on(LD.Draw.Event.EDITED, refreshFromLayers);
      map.on(LD.Draw.Event.DELETED, refreshFromLayers);
      map.on(LD.Draw.Event.DRAWSTOP, () => {
        activeHandler = null;
      });
    },

    startDraw(): void {
      if (!map) return;
      if (activeHandler) activeHandler.disable();
      activeHandler = new LD.Draw.Polygon(map, { allowIntersection: true, showArea: false });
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
