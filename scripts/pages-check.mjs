// Sub-path (GitHub Pages style) check in a fresh headless Chromium profile.
// Usage: node scripts/pages-check.mjs <origin> <basePath> [--offline]
//   e.g. node scripts/pages-check.mjs http://localhost:4181 /plot-passport/ --offline
import { chromium } from "playwright";
const [origin, base] = [process.argv[2], process.argv[3]];
const offline = process.argv.includes("--offline");
const failed = [], errors = [], out = {};
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
page.on("requestfailed", (r) => failed.push(r.url()));
page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
const ready = () => page.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 });
const overlay = () => page.evaluate(() => { const c = document.querySelector(".satellite-canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
await page.goto(origin + base); await ready();
const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return r.scope; });
out.swScope = sw;
await page.waitForTimeout(2000);
await page.reload(); await ready();
out.controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
out.caches = await page.evaluate(async () => { const o = {}; for (const k of await caches.keys()) o[k] = (await (await caches.open(k)).keys()).map((r) => r.url.replace(location.origin, "")); return o; });
if (offline) { await ctx.setOffline(true); failed.length = 0; await page.reload(); await ready(); await page.waitForTimeout(2000); }
out.fontOk = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family); });
async function draw() {
  await page.click("#btn-draw");
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2 - 20;
  for (const [dx, dy] of [[-45, -45], [45, -45], [45, 45], [-45, 45]]) { await page.mouse.move(cx + dx, cy + dy, { steps: 3 }); await page.mouse.click(cx + dx, cy + dy, { delay: 50 }); await page.waitForTimeout(150); }
  await page.click("#btn-close"); await page.click("#btn-save");
  await page.waitForSelector("#screening:not(.hidden)");
  return (await page.textContent("#screening-result")).trim().slice(0, 80);
}
await page.click("#btn-demo-loss"); await page.waitForTimeout(1500);
out.overlayPixels = await overlay();
out.screen = await draw();
await page.click("#btn-sign");
await page.waitForSelector("#btn-download", { state: "visible", timeout: 15000 });
out.signed = true;
// nav links
await page.click("a.header-link"); await page.waitForURL("**/verify.html");
out.navToVerify = page.url();
await page.click("a.wordmark"); await page.waitForURL((u) => u.pathname === base);
out.logoHome = page.url();
await page.goto(origin + base + "verify.html");
await page.click("#btn-sample"); await page.waitForSelector("#verify-result:not(.hidden)");
out.sampleValid = (await page.textContent("#verify-result")).replace(/\s+/g, " ").slice(0, 400);
await page.goto(origin + base + "verify.html");
await page.click("#btn-sample-tampered"); await page.waitForSelector("#verify-result:not(.hidden)");
out.sampleTampered = (await page.textContent("#verify-result")).replace(/\s+/g, " ").slice(0, 400);
await page.click("a.header-link"); await page.waitForURL((u) => u.pathname === base);
out.captureLink = page.url();
out.failedRequests = failed; out.errors = errors;
console.log(JSON.stringify(out, null, 2));
await b.close();
