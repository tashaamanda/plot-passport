// Geo/overlay screenshots + offline check against a production build served by
// scripts/static-server.mjs. Usage: node scripts/geo-shots.mjs [baseUrl]
// Fresh headless Chromium profile (never the user's browser). Screenshots -> evidence/design/geo-*.png
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4180";
const OUT = "evidence/design";
const SIZES = [[1280, 800], [390, 844]];
const failed = [], errors = [], log = {};
const browser = await chromium.launch();
const ready = (page) => page.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 });
const mapState = (page) => page.evaluate(() => {
  const c = document.querySelector(".satellite-canvas");
  if (!c) return null;
  const ctx = c.getContext("2d"); const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let forest = 0, loss = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; if (d[i + 3] > 140) loss++; else forest++; }
  return { w: c.width, h: c.height, forestPx: forest, lossPx: loss };
});
async function drawSquare(page, halfW, halfH) {
  await page.click("#btn-draw");
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2 - 20;
  for (const [dx, dy] of [[-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH]]) {
    await page.mouse.move(cx + dx, cy + dy, { steps: 4 });
    await page.mouse.click(cx + dx, cy + dy, { delay: 60 });
    await page.waitForTimeout(200);
  }
  await page.click("#btn-close");
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
}
for (const [w, h] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 768 ? 2 : 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${w}: ${e.message}`));
  page.on("requestfailed", (r) => failed.push(`${w}: ${r.url()}`));
  const shot = (name) => page.screenshot({ path: `${OUT}/geo-${name}-${w}.png`, fullPage: false });  // fixed action bar on mobile: viewport shots only
  await page.goto(BASE + "/");
  await ready(page);
  await page.waitForTimeout(2500); // decode + render
  log[`${w}_initial`] = { zoom: await page.evaluate(() => document.querySelector(".leaflet-control-scale-line")?.textContent), overlay: await mapState(page) };
  // 1. zoomed out: note + coverage outline
  await page.evaluate(() => document.querySelector(".leaflet-control-zoom-out").click());
  for (let i = 0; i < 6; i++) { await page.click(".leaflet-control-zoom-out"); await page.waitForTimeout(150); }
  await page.waitForTimeout(500);
  log[`${w}_zoomedOut`] = { note: await page.locator(".zoom-note").isVisible(), legendVisible: await page.locator(".map-legend").isVisible() };
  await shot("1-zoomed-out");
  // 2/3. demo locations
  for (const [id, name] of [["#btn-demo-loss", "2-demo-loss"], ["#btn-demo-intact", "3-demo-intact"]]) {
    await page.click(id);
    await page.waitForTimeout(1200);
    log[`${w}_${name}_overlay`] = await mapState(page);
    await drawSquare(page, w < 768 ? 45 : 70, w < 768 ? 45 : 70);
    log[`${w}_${name}_facts`] = await page.locator("#plot-facts").innerText();
    await page.click("#btn-save");
    await page.waitForSelector("#screening:not(.hidden)");
    await page.waitForTimeout(300);
    log[`${w}_${name}_result`] = await page.textContent("#screening-result");
    log[`${w}_${name}_signDisabled`] = await page.locator("#btn-sign").isDisabled();
    await page.waitForTimeout(700); // smooth scroll of the result above the action bar
    await shot(name);
    if (w < 768) { await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(300); await page.screenshot({ path: `${OUT}/geo-${name}-result-${w}.png` }); await page.evaluate(() => window.scrollTo(0, 0)); }
    if (name === "3-demo-intact" && w === 1280) {
      await page.click("#btn-sign"); await page.waitForSelector("#passport:not(.hidden)");
      await page.waitForTimeout(300);
      const json = await page.evaluate(() => document.getElementById("passport-json")?.value || "");
      log.passportFieldsFromUI = "see download below";
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-download")]);
      const fs = await import("node:fs");
      const p = await dl.path(); const txt = fs.readFileSync(p, "utf8");
      fs.writeFileSync("/tmp/geo-passport.json", txt);
      log.passportFields = Object.keys(JSON.parse(txt)).sort();
    }
    if (id === "#btn-demo-loss") await page.click("#btn-draw"), await page.keyboard.press("Escape");
  }
  // 4. outside coverage: zoom out to the minimum and draw a plot west of the dashed outline
  await page.click("#btn-draw"); await page.keyboard.press("Escape");
  for (let i = 0; i < 9; i++) { await page.click(".leaflet-control-zoom-out", { force: true }).catch(() => {}); await page.waitForTimeout(120); }
  await page.waitForTimeout(500);
  {
    await page.click("#btn-draw");
    const box = await page.locator("#map").boundingBox();
    const cx = box.x + box.width / 2 + (w < 768 ? 115 : -190), cy = box.y + box.height / 2 + (w < 768 ? 60 : 40);
    for (const [dx, dy] of [[-14, -14], [14, -14], [14, 14], [-14, 14]]) {
      await page.mouse.move(cx + dx, cy + dy, { steps: 4 });
      await page.mouse.click(cx + dx, cy + dy, { delay: 60 });
      await page.waitForTimeout(200);
    }
    await page.click("#btn-close"); await page.mouse.move(2, 2); await page.waitForTimeout(300);
    await page.click("#btn-save");
    await page.waitForSelector("#screening:not(.hidden)");
    log[`${w}_outside_result`] = await page.textContent("#screening-result");
    log[`${w}_outside_signDisabled`] = await page.locator("#btn-sign").isDisabled();
    log[`${w}_outside_cardWarn`] = await page.locator("#screening").evaluate((e) => e.classList.contains("warn"));
    await page.waitForTimeout(700);
    await shot("4-outside-coverage");
    if (w < 768) { await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(300); await page.screenshot({ path: `${OUT}/geo-4-outside-coverage-result-${w}.png` }); }
  }
  await ctx.close();
}
console.log(JSON.stringify({ log, failed, errors }, null, 2));
await browser.close();
