// Generates evidence/synthetic-plots.geojson: 20 fictional plots over the Kintamani bbox.
// Deterministic (seeded). Uses the committed rasters to place 10 plots on forest loss
// (JRC forest==1 and Hansen loss year 21-24) and 10 on areas with no loss at all.
// Usage: node scripts/generate-synthetic-plots.mjs
import { fromArrayBuffer } from "geotiff";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEED = 20260412;
const N_LOSS = 10;
const N_FOREST_NOLOSS = 5;
const N_NONFOREST = 5;
const MIN_SEP_M = 1500;
const MIN_SEP_LOSS_M = 300; // loss pixels are clustered, so loss plots may sit closer together

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);

async function load(name) {
  const b = fs.readFileSync(path.join(root, "public/tiles", name));
  const tiff = await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const img = await tiff.getImage();
  const [data] = await img.readRasters();
  return { data, w: img.getWidth(), h: img.getHeight(), bbox: img.getBoundingBox() };
}
const hansen = await load("hansen_kintamani.tif");
const jrc = await load("jrc_kintamani.tif");
const [W, S, E, N] = hansen.bbox;
const HW = hansen.w, HH = hansen.h;
const ratio = jrc.w / HW; // JRC pixels per Hansen pixel (3)
const dx = (E - W) / HW, dy = (N - S) / HH;

// integral images over the Hansen grid
function integral(fn) {
  const I = new Float64Array((HW + 1) * (HH + 1));
  for (let y = 0; y < HH; y++) {
    let row = 0;
    for (let x = 0; x < HW; x++) {
      row += fn(x, y);
      I[(y + 1) * (HW + 1) + x + 1] = I[y * (HW + 1) + x + 1] + row;
    }
  }
  return I;
}
const sum = (I, x, y, s) => {
  const x2 = x + s, y2 = y + s, k = HW + 1;
  return I[y2 * k + x2] - I[y * k + x2] - I[y2 * k + x] + I[y * k + x];
};
const hv = (x, y) => hansen.data[y * HW + x];
const lossI = integral((x, y) => (hv(x, y) >= 21 && hv(x, y) <= 24 ? 1 : 0));
const anyI = integral((x, y) => (hv(x, y) > 0 ? 1 : 0)); // any loss year 1-24
const forestI = integral((x, y) => {
  let c = 0;
  for (let j = 0; j < ratio; j++)
    for (let i = 0; i < ratio; i++) c += jrc.data[(y * ratio + j) * jrc.w + x * ratio + i] === 1 ? 1 : 0;
  return c / (ratio * ratio);
});

const MARGIN = 2;
const LOSS_FRAC = 0.5;
function candidates(kind, s) {
  const out = [];
  for (let y = MARGIN; y < HH - s - MARGIN; y++)
    for (let x = MARGIN; x < HW - s - MARGIN; x++) {
      const area = s * s;
      const forest = sum(forestI, x, y, s) / area;
      if (kind === "loss") {
        if (sum(lossI, x, y, s) >= LOSS_FRAC * area && forest >= 0.9) out.push({ x, y, s });
      } else {
        const m = s + 2 * MARGIN;
        if (sum(anyI, x - MARGIN, y - MARGIN, m) !== 0) continue; // no loss of any year nearby
        const fm = sum(forestI, x - MARGIN, y - MARGIN, m) / (m * m);
        if (kind === "forest" && forest === 1 && fm >= 0.98) out.push({ x, y, s });
        if (kind === "nonforest" && forest === 0 && fm <= 0.02) out.push({ x, y, s });
      }
    }
  return out;
}

const mPerDegLat = 110574;
const mPerDegLon = 111320 * Math.cos((8.25 * Math.PI) / 180);
const centre = (c) => [W + (c.x + c.s / 2) * dx, N - (c.y + c.s / 2) * dy];
const dist = (a, b) => Math.hypot((a[0] - b[0]) * mPerDegLon, (a[1] - b[1]) * mPerDegLat);

const chosen = [];
function pick(kind, count) {
  let pool = [];
  for (const s of [4, 5, 6]) pool = pool.concat(candidates(kind, s));
  console.log(`${kind}: ${pool.length} candidate windows`);
  // seeded shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let n = 0;
  for (const c of pool) {
    if (n >= count) break;
    const cc = centre(c);
    if (chosen.some((o) => dist(centre(o), cc) < (kind === "loss" && o.kind === "loss" ? MIN_SEP_LOSS_M : MIN_SEP_M))) continue;
    chosen.push({ ...c, kind });
    n++;
  }
  if (n < count) console.warn(`WARNING: only found ${n}/${count} '${kind}' plots`);
}
pick("loss", N_LOSS);
pick("forest", N_FOREST_NOLOSS);
pick("nonforest", N_NONFOREST);

// Shuffle plot order so ids are not grouped by kind
for (let i = chosen.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1));
  [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
function polygonFor(c) {
  // Quadrilateral whose corners sit 0.3-0.7 px inside the window edges,
  // so every vertex is well away from a Hansen pixel boundary. Counter-clockwise.
  const f = () => 0.3 + rnd() * 0.4;
  const x0 = c.x, x1 = c.x + c.s, y0 = c.y, y1 = c.y + c.s;
  // px coords (x east, y south). CCW in lon/lat: SW, SE, NE, NW
  const pts = [
    [x0 + f(), y1 - f()],
    [x1 - f(), y1 - f()],
    [x1 - f(), y0 + f()],
    [x0 + f(), y0 + f()],
  ];
  const ring = pts.map(([px, py]) => [r6(W + px * dx), r6(N - py * dy)]);
  ring.push(ring[0]);
  return ring;
}
function areaHa(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
    a += x1 * mPerDegLon * y2 * mPerDegLat - x2 * mPerDegLon * y1 * mPerDegLat;
  }
  return a / 2 / 10000; // positive => CCW
}

const features = chosen.map((c, i) => {
  const ring = polygonFor(c);
  const id = `plot-${String(i + 1).padStart(3, "0")}`;
  const ha = areaHa(ring);
  if (ha < 0.5 || ha > 3) console.warn(`${id}: area ${ha.toFixed(2)} ha outside 0.5-3`);
  console.log(`${id} ${c.kind.padEnd(9)} ${ha.toFixed(2)} ha  @ ${r6(centre(c)[0])}, ${r6(centre(c)[1])}`);
  return {
    type: "Feature",
    id,
    properties: { id, label: id, area_ha_approx: Math.round(ha * 100) / 100 },
    geometry: { type: "Polygon", coordinates: [ring] },
  };
});

const fc = { type: "FeatureCollection", name: "Koperasi Kopi Demo Kintamani — demo data", features };
fs.mkdirSync(path.join(root, "evidence"), { recursive: true });
fs.writeFileSync(path.join(root, "evidence/synthetic-plots.geojson"), JSON.stringify(fc, null, 2) + "\n");
console.log(`Wrote ${features.length} features`);
