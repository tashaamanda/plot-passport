/**
 * src/forestScreener.ts
 *
 * ForestScreener — offline forest-loss pre-check of a plot polygon against the
 * cached Hansen (loss year) and JRC GFC2020 (forest baseline) rasters.
 * Reads only from cached tile buffers; never touches the network.
 *
 * Requirements: 2.1–2.6
 */

import { fromArrayBuffer } from "geotiff";
import bbox from "@turf/bbox";
import booleanIntersects from "@turf/boolean-intersects";
import { DATASETS, JRC_FOREST_VALUE, HANSEN_LOSS_MIN_YEAR } from "./config/datasets";
import { tilesReady, getTileBuffer } from "./tileManager";
import type { GeoJSONPolygon, ScreeningResultInput } from "./signer";

export type ScreeningResult = ScreeningResultInput;

export interface ForestScreener {
  screen(polygon: GeoJSONPolygon): Promise<ScreeningResult>;
}

export const UNAVAILABLE_LABEL =
  "Forest screening unavailable — please connect to Wi-Fi to download data";

/** A pixel is "loss" iff forest in the JRC 2020 baseline AND Hansen loss year >= 2021. */
export function classifyPixel(jrcVal: number, hansenVal: number): boolean {
  return jrcVal === JRC_FOREST_VALUE && hansenVal >= HANSEN_LOSS_MIN_YEAR;
}

/** Loss fraction rounded to 4 decimals; 0 when there are no pixels. */
export function computeLossFraction(loss: number, total: number): number {
  return total > 0 ? Math.round((loss / total) * 10000) / 10000 : 0;
}

/** Raster window (pixel offsets) plus geotransform info for one image. */
interface Grid {
  data: ArrayLike<number>;
  width: number;
  height: number;
  /** Geographic x of the window's left edge, y of its top edge. */
  west: number;
  north: number;
  resX: number; // positive degrees per pixel
  resY: number; // positive degrees per pixel
}

type GeoTIFFImage = Awaited<
  ReturnType<Awaited<ReturnType<typeof fromArrayBuffer>>["getImage"]>
>;

/**
 * Read the pixel window of `image` covering `box` (minX, minY, maxX, maxY, EPSG:4326)
 * and return it with its exact geotransform. The window is computed here (rather than
 * passing `bbox` to readRasters) so we know precisely which pixel-aligned geographic
 * extent the returned samples correspond to.
 */
async function readWindow(
  image: GeoTIFFImage,
  box: [number, number, number, number]
): Promise<Grid> {
  const [ox, oy] = image.getOrigin();
  const [rx, ry] = image.getResolution();
  const resX = Math.abs(rx);
  const resY = Math.abs(ry);
  const W = image.getWidth();
  const H = image.getHeight();

  const x0 = Math.max(0, Math.floor((box[0] - ox) / resX));
  const x1 = Math.min(W, Math.ceil((box[2] - ox) / resX));
  const y0 = Math.max(0, Math.floor((oy - box[3]) / resY));
  const y1 = Math.min(H, Math.ceil((oy - box[1]) / resY));

  const width = Math.max(0, x1 - x0);
  const height = Math.max(0, y1 - y0);
  if (width === 0 || height === 0) {
    return { data: [], width: 0, height: 0, west: ox, north: oy, resX, resY };
  }

  const rasters = (await image.readRasters({
    window: [x0, y0, x1, y1],
    samples: [0],
    interleave: false,
  })) as unknown as ArrayLike<number>[];

  return {
    data: rasters[0],
    width,
    height,
    west: ox + x0 * resX,
    north: oy - y0 * resY,
    resX,
    resY,
  };
}

/** Look up a raster value at a geographic point; returns NaN when outside the window. */
function sample(g: Grid, lon: number, lat: number): number {
  const col = Math.floor((lon - g.west) / g.resX);
  const row = Math.floor((g.north - lat) / g.resY);
  if (col < 0 || row < 0 || col >= g.width || row >= g.height) return NaN;
  return g.data[row * g.width + col];
}

export function createForestScreener(): ForestScreener {
  async function screen(polygon: GeoJSONPolygon): Promise<ScreeningResult> {
    const start = performance.now();
    const datasets = { hansen: DATASETS.hansen.version, jrc: DATASETS.jrc.version };

    if (!(await tilesReady())) {
      return {
        status: "unavailable",
        label: UNAVAILABLE_LABEL,
        datasets,
        loss_pixel_count: 0,
        total_pixel_count: 0,
        loss_area_fraction: 0,
        durationMs: performance.now() - start,
      };
    }

    const [hansenBuf, jrcBuf] = await Promise.all([
      getTileBuffer("hansen"),
      getTileBuffer("jrc"),
    ]);
    const [hansenTiff, jrcTiff] = await Promise.all([
      fromArrayBuffer(hansenBuf),
      fromArrayBuffer(jrcBuf),
    ]);
    const [hansenImg, jrcImg] = await Promise.all([
      hansenTiff.getImage(),
      jrcTiff.getImage(),
    ]);

    const box = bbox(polygon) as [number, number, number, number];
    const [hansen, jrc] = await Promise.all([
      readWindow(hansenImg, box),
      readWindow(jrcImg, box),
    ]);

    // Resolution choice: Hansen (~0.00025°) is coarser than JRC (~0.0000833°), and the
    // two grids are not aligned 1:1. We iterate the Hansen grid (each cell is the
    // counting unit, so total_pixel_count is the number of Hansen pixels whose
    // footprint intersects the polygon) and look up the JRC value at that Hansen
    // pixel's centre by geographic coordinate.
    let total = 0;
    let loss = 0;

    const feature = { type: "Feature" as const, properties: {}, geometry: polygon };

    for (let r = 0; r < hansen.height; r++) {
      const top = hansen.north - r * hansen.resY;
      const bottom = top - hansen.resY;
      for (let c = 0; c < hansen.width; c++) {
        const left = hansen.west + c * hansen.resX;
        const right = left + hansen.resX;

        const pixelRect = {
          type: "Polygon" as const,
          coordinates: [
            [
              [left, bottom],
              [right, bottom],
              [right, top],
              [left, top],
              [left, bottom],
            ],
          ],
        };
        if (!booleanIntersects(pixelRect, feature)) continue;
        total++;

        const hansenVal = hansen.data[r * hansen.width + c];
        const jrcVal = sample(jrc, (left + right) / 2, (top + bottom) / 2);
        if (classifyPixel(jrcVal, hansenVal)) loss++;
      }
    }

    const fraction = computeLossFraction(loss, total);
    const status = loss > 0 ? "loss_detected" : "no_loss";

    return {
      status,
      label:
        status === "loss_detected"
          ? "Possible forest loss since 2020 detected — pre-check only"
          : "No forest loss since 2020 detected — pre-check only",
      datasets,
      loss_pixel_count: loss,
      total_pixel_count: total,
      loss_area_fraction: fraction,
      durationMs: performance.now() - start,
    };
  }

  return { screen };
}

export const forestScreener: ForestScreener = createForestScreener();
