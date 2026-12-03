// Verify-page screenshots (test-only). Needs /tmp/geo-passport.json from scripts/geo-shots.mjs.
//
// The capture app signs with a per-browser key kept in IndexedDB (never exported), so a fresh headless
// profile's key is NOT in src/config/knownKeys.ts. To show the "known key" case without shipping any key,
// this script builds a THROWAWAY copy of the app into a temp dir with a Vite plugin that replaces the
// knownKeys module by [the passport's own PUBLIC key]. The shipped build and the repo are untouched.
//   known case   -> throwaway build (test-only override)
//   unknown case -> the real build in dist/ (real KNOWN_KEYS: only the user's key)
//   tampered     -> throwaway build, one coordinate changed (so a known key still cannot rescue it)
// Usage: node scripts/verify-shots.mjs   (expects dist/ served on :4180 by scripts/static-server.mjs)
import { build } from "vite";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const json = fs.readFileSync("/tmp/geo-passport.json", "utf8");
const pub = JSON.parse(json).public_key;
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "pp-testknown-"));
const knownPath = path.resolve("src/config/knownKeys.ts");
await build({
  logLevel: "warn",
  build: { outDir, emptyOutDir: true },
  publicDir: false,
  plugins: [{
    name: "test-only-known-keys",
    enforce: "pre",
    load(id) { if (path.resolve(id.split("?")[0]) === knownPath) return `export const KNOWN_KEYS = ${JSON.stringify([pub])};`; },
  }],
});
const srv = spawn("node", ["scripts/static-server.mjs", "4181", outDir], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const b = await chromium.launch();
const out = {};
async function shot(base, text, name, w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 768 ? 2 : 1 });
  const p = await ctx.newPage();
  await p.goto(base + "/verify.html");
  await p.click("#paste-details summary"); await p.fill("#passport-input", text); await p.click("#btn-verify");
  await p.waitForSelector("#verify-result:not(.hidden)"); await p.waitForTimeout(700);
  const t = (id) => p.textContent(id);
  out[`${name}_${w}`] = {
    status: await t("#verify-status"), integrity: await t("#file-integrity-label"), key: await t("#known-key-label"),
    signerLine: await t("#signer-line"), area: await t("#land-area"), centre: await t("#land-centre"),
    landFactsHidden: await p.locator("#land-facts").isHidden(), eudr: await t("#eudr-compliance-label"),
  };
  await p.screenshot({ path: `evidence/design/${name}-${w}.png`, fullPage: true });
  await ctx.close();
}
const tampered = JSON.parse(json); tampered.geometry.coordinates[0][0][0] += 0.001; // ONE coordinate; timestamp untouched
for (const [w, h] of [[1280, 800], [390, 844]]) {
  await shot("http://localhost:4181", json, "geo-5-verify-valid", w, h);
  await shot("http://localhost:4180", json, "geo-5b-verify-unknown-signer", w, h);
  await shot("http://localhost:4181", JSON.stringify(tampered), "geo-5c-verify-tampered", w, h);
}
console.log(JSON.stringify({ publicKeyInPassport: pub, out }, null, 2));
await b.close(); srv.kill(); fs.rmSync(outDir, { recursive: true, force: true });
