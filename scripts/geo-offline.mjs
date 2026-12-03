// Offline check + verify-page screenshots on a production build (static server).
// Usage: node scripts/geo-offline.mjs [baseUrl]  (needs /tmp/geo-passport.json from geo-shots.mjs)
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.argv[2] ?? "http://localhost:4180";
const failed = [], errors = [], out = {};
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
page.on("requestfailed", (r) => failed.push(r.url()));
page.on("pageerror", (e) => errors.push(e.message));
const ready = () => page.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 });
const overlay = () => page.evaluate(() => { const c = document.querySelector(".satellite-canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let f = 0, l = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] > 140) l++; else if (d[i] > 0) f++; } return { forestPx: f, lossPx: l }; });
await page.goto(BASE + "/"); await ready();
await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(2000);
await page.reload(); await ready();
out.controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
await ctx.setOffline(true); failed.length = 0;
await page.reload(); await ready(); await page.waitForTimeout(2500);
async function draw() {
  await page.click("#btn-draw");
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2 - 20;
  for (const [dx, dy] of [[-45, -45], [45, -45], [45, 45], [-45, 45]]) { await page.mouse.move(cx + dx, cy + dy, { steps: 3 }); await page.mouse.click(cx + dx, cy + dy, { delay: 50 }); await page.waitForTimeout(150); }
  await page.click("#btn-close"); await page.click("#btn-save");
  await page.waitForSelector("#screening:not(.hidden)");
  return page.textContent("#screening-result");
}
for (const [id, name] of [["#btn-demo-loss", "loss"], ["#btn-demo-intact", "intact"]]) {
  await page.click(id); await page.waitForTimeout(1500);
  out[name] = { overlay: await overlay(), result: await draw(), facts: await page.locator("#plot-facts").innerText() };
}
out.failedRequestsOffline = failed; out.errors = errors;
// verify page (valid + tampered) with area/centre
const v = await ctx.newPage(); v.on("requestfailed", (r) => failed.push(r.url()));
await v.goto(BASE + "/verify.html");
const json = fs.readFileSync("/tmp/geo-passport.json", "utf8");
for (const [w, h] of [[1280, 800], [390, 844]]) {
  await v.setViewportSize({ width: w, height: h });
  await v.goto(BASE + "/verify.html");
  await v.click("#paste-details summary"); await v.fill("#passport-input", json); await v.click("#btn-verify");
  await v.waitForSelector("#verify-result:not(.hidden)");
  out[`verify_${w}`] = { status: await v.textContent("#verify-status"), area: await v.textContent("#land-area"), centre: await v.textContent("#land-centre") };
  await v.waitForTimeout(700);
  if (w === 1280) {
    const t = JSON.parse(json); t.geometry.coordinates[0][0][0] += 0.001;
    await v.goto(BASE + "/verify.html"); await v.click("#paste-details summary"); await v.fill("#passport-input", JSON.stringify(t)); await v.click("#btn-verify");
    await v.waitForSelector("#verify-result:not(.hidden)");
    out.tampered = { status: await v.textContent("#verify-status"), landFactsHidden: await v.locator("#land-facts").isHidden() };
  }
}
out.failedRequestsOffline = failed;
console.log(JSON.stringify(out, null, 2));
await b.close();
