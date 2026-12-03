// Generates the judges' sample passport with a NEW throwaway Ed25519 demo key.
//
//   node scripts/make-sample-passport.mjs
//
// Writes public/demo/sample-passport.json (valid) and
// public/demo/sample-passport-tampered.json (one polygon coordinate changed).
//
// The app's own modules are loaded through Vite SSR so the real ForestScreener, canonicalise()
// and verifier are used unchanged. Only the tile source differs: tiles are read from
// public/tiles on disk instead of the browser Cache API.
//
// The private key is printed ONCE to the terminal and is never written to any file.
// After running, copy the printed PUBLIC key into src/config/knownKeys.ts (the test in
// src/test/samplePassport.test.ts fails until the committed sample verifies as a known key).
import { createServer } from "vite";
import * as ed from "@noble/ed25519";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID, webcrypto } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const HANSEN = resolve(root, "public/tiles/hansen_kintamani.tif");
const JRC = resolve(root, "public/tiles/jrc_kintamani.tif");
const VIRTUAL_TILES = "\0tile-manager-from-disk";

const tilesFromDisk = {
  name: "tiles-from-disk",
  enforce: "pre",
  resolveId(source, importer) {
    if (source === "./tileManager" && importer?.endsWith("/src/forestScreener.ts")) return VIRTUAL_TILES;
  },
  load(id) {
    if (id !== VIRTUAL_TILES) return;
    return `
      import { readFileSync } from "node:fs";
      const file = (p) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
      export const tilesReady = async () => true;
      export const getTileBuffer = async (id) => file(id === "hansen" ? ${JSON.stringify(HANSEN)} : ${JSON.stringify(JRC)});
    `;
  },
};

/** Square plot of roughly `ha` hectares centred on lat/lng (closed GeoJSON ring, 6 dp). */
function squareAround(lat, lng, ha) {
  const sideM = Math.sqrt(ha * 10000);
  const dLat = sideM / 2 / 110574;
  const dLng = sideM / 2 / (111320 * Math.cos((lat * Math.PI) / 180));
  const r = (n) => Math.round(n * 1e6) / 1e6;
  const ring = [
    [r(lng - dLng), r(lat - dLat)],
    [r(lng + dLng), r(lat - dLat)],
    [r(lng + dLng), r(lat + dLat)],
    [r(lng - dLng), r(lat + dLat)],
    [r(lng - dLng), r(lat - dLat)],
  ];
  return { type: "Polygon", coordinates: [ring] };
}

const server = await createServer({
  root,
  configFile: false,
  logLevel: "error",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
  plugins: [tilesFromDisk],
});

try {
  const { canonicalise } = await server.ssrLoadModule("/src/canonicalJSON.ts");
  const { base64urlEncode } = await server.ssrLoadModule("/src/crypto/adapter.ts");
  const { createVerifier } = await server.ssrLoadModule("/src/verifier.ts");
  const { forestScreener } = await server.ssrLoadModule("/src/forestScreener.ts");
  const { polygonCoverage } = await server.ssrLoadModule("/src/coverage.ts");
  const { computePlotFacts } = await server.ssrLoadModule("/src/plotFacts.ts");
  const { DEMO_LOCATIONS } = await server.ssrLoadModule("/src/config/demoLocations.ts");

  const loc = DEMO_LOCATIONS.find((l) => l.id === "loss");
  const polygon = squareAround(loc.lat, loc.lng, 1.5);
  if (polygonCoverage(polygon) !== "inside") throw new Error("sample plot is outside the tile coverage");
  const facts = computePlotFacts(polygon);
  const screening = await forestScreener.screen(polygon);
  if (screening.status === "unavailable") throw new Error("screening unavailable: " + screening.label);

  // New throwaway key pair (32-byte Ed25519 seed). Private key lives in memory only.
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const publicKey = base64urlEncode(await ed.getPublicKeyAsync(seed));

  // Same fields and construction as createSigner().sign() in src/signer.ts.
  const unsigned = {
    cooperative: "Koperasi Kopi Demo Kintamani — demo data",
    geometry: polygon,
    id: randomUUID(),
    public_key: publicKey,
    screening_area: {
      loss_area_fraction: screening.loss_area_fraction,
      loss_pixel_count: screening.loss_pixel_count,
      total_pixel_count: screening.total_pixel_count,
    },
    screening_datasets: screening.datasets,
    screening_label: screening.label,
    screening_result: screening.status,
    signer_label: "Koperasi Kopi Demo Kintamani — demo key",
    timestamp: new Date().toISOString(),
  };
  const payload = new TextEncoder().encode(canonicalise(unsigned));
  const signature = base64urlEncode(await ed.signAsync(payload, seed));
  const passport = { ...unsigned, signature };

  // Tampered copy: one polygon coordinate changed (timestamp and everything else untouched).
  const tampered = JSON.parse(JSON.stringify(passport));
  tampered.geometry.coordinates[0][2][0] = Math.round((tampered.geometry.coordinates[0][2][0] + 0.0001) * 1e6) / 1e6;

  // PROOF: the app's own verifier accepts the sample and rejects the tampered copy.
  const verifier = createVerifier([publicKey]);
  const good = await verifier.verify(JSON.stringify(passport));
  const bad = await verifier.verify(JSON.stringify(tampered));
  if (!good.valid || good.knownKeyResult !== true) throw new Error("app verifier rejected the sample");
  if (bad.valid) throw new Error("app verifier accepted the tampered sample");

  const dir = resolve(root, "public/demo");
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "sample-passport.json"), JSON.stringify(passport, null, 2) + "\n");
  writeFileSync(resolve(dir, "sample-passport-tampered.json"), JSON.stringify(tampered, null, 2) + "\n");

  console.log(`plot: ${facts.areaHa.toFixed(2)} ha at ${loc.lat}, ${loc.lng}; screening: ${screening.status}`);
  console.log("verified with the app's verifier: sample valid + known key, tampered sample invalid");
  console.log("wrote public/demo/sample-passport.json and public/demo/sample-passport-tampered.json");
  console.log(`PUBLIC KEY (add to src/config/knownKeys.ts): ${publicKey}`);
  console.log(`PRIVATE KEY (shown once, not saved anywhere, discard it): ${base64urlEncode(seed)}`);
} finally {
  await server.close();
}
