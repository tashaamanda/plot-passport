/**
 * src/satelliteData.ts
 *
 * Read-only decode of the cached Hansen and JRC tiles for DRAWING the satellite
 * overlay. Uses the same cache path as ForestScreener (getTileBuffer) and the same pixel
 * rule (classifyPixel); it never writes to the cache and never touches the network.
 *
 * The rasters are decoded once (in row chunks, yielding to the UI between chunks) and
 * kept in memory: JRC as one byte per 0.0000833° pixel, Hansen reduced to a one-byte
 * loss mask at Hansen resolution (0.00025°), evaluated exactly like the screener does
 * (JRC value sampled at the Hansen pixel centre).
 */
import { fromArrayBuffer } from "geotiff";
import { JRC_FOREST_VALUE } from "./config/datasets";
import { classifyPixel } from "./forestScreener";
import { tilesReady, getTileBuffer } from "./tileManager";

export interface Grid8 {
  data: Uint8Array;
  width: number;
  height: number;
  /** Geographic x of the left edge and y of the top edge. */
  west: number;
  north: number;
  /** Degrees per pixel (positive). */
  res: number;
}

export interface SatelliteData {
  /** Value 1 = forest in the JRC 2020 baseline (raw JRC values). */
  jrc: Grid8;
  /** Value 1 = loss pixel by the screener rule (forest AND Hansen year >= 21). */
  hansenLoss: Grid8;
}

type TiffImage = Awaited<ReturnType<Awaited<ReturnType<typeof fromArrayBuffer>>["getImage"]>>;

const yieldToUI = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function readFull(image: TiffImage, yieldBetween: boolean): Promise<Grid8> {
  const width = image.getWidth();
  const height = image.getHeight();
  const [ox, oy] = image.getOrigin();
  const [rx] = image.getResolution();
  const data = new Uint8Array(width * height);
  const rowsPerChunk = Math.max(1, Math.floor(1_000_000 / width));
  for (let y = 0; y < height; y += rowsPerChunk) {
    const y1 = Math.min(height, y + rowsPerChunk);
    const rasters = (await image.readRasters({
      window: [0, y, width, y1],
      samples: [0],
      interleave: false,
    })) as unknown as ArrayLike<number>[];
    data.set(rasters[0] as ArrayLike<number>, y * width);
    if (yieldBetween) await yieldToUI();
  }
  return { data, width, height, west: ox, north: oy, res: Math.abs(rx) };
}

/** Build the overlay data from raw GeoTIFF buffers (also used by tests with files from disk). */
export async function buildSatelliteData(
  hansenBuf: ArrayBuffer,
  jrcBuf: ArrayBuffer,
  yieldBetween = true
): Promise<SatelliteData> {
  const [hansenTiff, jrcTiff] = await Promise.all([fromArrayBuffer(hansenBuf), fromArrayBuffer(jrcBuf)]);
  const [hansenImg, jrcImg] = await Promise.all([hansenTiff.getImage(), jrcTiff.getImage()]);
  const jrc = await readFull(jrcImg, yieldBetween);
  const hansen = await readFull(hansenImg, yieldBetween);

  // Same sampling as ForestScreener: JRC value at the centre of each Hansen pixel.
  const mask = new Uint8Array(hansen.width * hansen.height);
  const jrcCol = new Int32Array(hansen.width);
  for (let c = 0; c < hansen.width; c++) {
    const lon = hansen.west + (c + 0.5) * hansen.res;
    const jc = Math.floor((lon - jrc.west) / jrc.res);
    jrcCol[c] = jc >= 0 && jc < jrc.width ? jc : -1;
  }
  for (let r = 0; r < hansen.height; r++) {
    const lat = hansen.north - (r + 0.5) * hansen.res;
    const jr = Math.floor((jrc.north - lat) / jrc.res);
    if (jr < 0 || jr >= jrc.height) continue;
    for (let c = 0; c < hansen.width; c++) {
      const jc = jrcCol[c];
      if (jc < 0) continue;
      const jv = jrc.data[jr * jrc.width + jc];
      if (jv === JRC_FOREST_VALUE && classifyPixel(jv, hansen.data[r * hansen.width + c])) {
        mask[r * hansen.width + c] = 1;
      }
    }
  }
  return { jrc, hansenLoss: { ...hansen, data: mask } };
}

let cached: SatelliteData | null = null;
let inFlight: Promise<SatelliteData | null> | null = null;

/** Synchronous access to already-decoded data (null until loadSatelliteData resolves). */
export function getLoadedSatelliteData(): SatelliteData | null {
  return cached;
}

/**
 * Decode once and cache in memory. Resolves null (never throws) when the tiles are not
 * cached or cannot be decoded; a later call retries.
 */
export function loadSatelliteData(): Promise<SatelliteData | null> {
  if (cached) return Promise.resolve(cached);
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      if (!(await tilesReady())) return null;
      const [hansenBuf, jrcBuf] = await Promise.all([getTileBuffer("hansen"), getTileBuffer("jrc")]);
      cached = await buildSatelliteData(hansenBuf, jrcBuf);
      return cached;
    } catch (err) {
      console.warn("[satellite overlay] could not decode cached tiles", err);
      return null;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

// ---------------------------------------------------------------------------
// Painting (pure; operates on typed arrays so it can be unit-tested)
// ---------------------------------------------------------------------------

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/** Pack a straight-alpha RGBA colour for a Uint32 view over ImageData. */
export function packRGBA(r: number, g: number, b: number, a: number): number {
  return (LITTLE_ENDIAN ? ((a << 24) | (b << 16) | (g << 8) | r) : ((r << 24) | (g << 16) | (b << 8) | a)) >>> 0;
}

/** Laurel #AFB59D at 35% opacity. */
export const FOREST_COLOUR = packRGBA(0xaf, 0xb5, 0x9d, Math.round(0.35 * 255));
/** Muted brick red #A8452F at 70% opacity. */
export const LOSS_COLOUR = packRGBA(0xa8, 0x45, 0x2f, Math.round(0.7 * 255));

export interface PaintWindow {
  width: number;
  height: number;
  /** Longitude at the centre of canvas column x. */
  lng: (x: number) => number;
  /** Latitude at the centre of canvas row y. */
  lat: (y: number) => number;
}

function lookup(n: number, at: (i: number) => number, origin: number, res: number, size: number, flip: boolean): Int32Array {
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const idx = Math.floor((flip ? origin - at(i) : at(i) - origin) / res);
    out[i] = idx >= 0 && idx < size ? idx : -1;
  }
  return out;
}

/**
 * Fill `forest` (JRC pixels == forest) and `loss` (Hansen loss pixels) with one nearest-
 * neighbour sample per canvas pixel, so every raster pixel becomes a crisp square.
 * Returns the number of canvas pixels painted in each layer.
 */
export function paintOverlay(
  data: SatelliteData,
  win: PaintWindow,
  forest: Uint32Array,
  loss: Uint32Array
): { forest: number; loss: number } {
  const { jrc, hansenLoss } = data;
  const { width: W, height: H } = win;
  const jc = lookup(W, win.lng, jrc.west, jrc.res, jrc.width, false);
  const hc = lookup(W, win.lng, hansenLoss.west, hansenLoss.res, hansenLoss.width, false);
  const jr = lookup(H, win.lat, jrc.north, jrc.res, jrc.height, true);
  const hr = lookup(H, win.lat, hansenLoss.north, hansenLoss.res, hansenLoss.height, true);
  let nf = 0;
  let nl = 0;
  for (let y = 0; y < H; y++) {
    const jrow = jr[y] * jrc.width;
    const hrow = hr[y] * hansenLoss.width;
    const o = y * W;
    for (let x = 0; x < W; x++) {
      if (jr[y] >= 0 && jc[x] >= 0 && jrc.data[jrow + jc[x]] === JRC_FOREST_VALUE) {
        forest[o + x] = FOREST_COLOUR;
        nf++;
      }
      if (hr[y] >= 0 && hc[x] >= 0 && hansenLoss.data[hrow + hc[x]] === 1) {
        loss[o + x] = LOSS_COLOUR;
        nl++;
      }
    }
  }
  return { forest: nf, loss: nl };
}
