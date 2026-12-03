// Mobile bottom-sheet check: result card / QR / download must sit fully above the action bar.
// Usage: node scripts/sheet-check.mjs [baseUrl]  -> evidence/design/sheet-<state>-390x<h>.png
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4180";
const OUT = "evidence/design";
const b = await chromium.launch();
const res = {};
for (const h of [844, 700]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(BASE + "/");
  await page.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  const draw = async (cxOff = 0, cyOff = -20, half = 45) => {
    await page.click("#btn-draw");
    const box = await page.locator("#map").boundingBox();
    const vis = Math.min(box.height, h - box.y);
    const cx = box.x + box.width / 2 + cxOff, cy = box.y + Math.min(box.height, h) / 2 + cyOff - 40;
    for (const [dx, dy] of [[-half, -half], [half, -half], [half, half], [-half, half]]) {
      await page.mouse.move(cx + dx, cy + dy, { steps: 3 }); await page.mouse.click(cx + dx, cy + dy, { delay: 60 }); await page.waitForTimeout(150);
    }
    await page.click("#btn-close"); await page.mouse.move(2, 2); await page.waitForTimeout(200);
  };
  const measure = (sel) => page.evaluate((sel) => {
    const el = document.querySelector(sel).getBoundingClientRect(), bar = document.querySelector(".actions").getBoundingClientRect();
    return { elBottom: Math.round(el.bottom), elTop: Math.round(el.top), barTop: Math.round(bar.top), clear: el.bottom <= bar.top + 0.5, inView: el.top >= 0 };
  }, sel);
  const state = async (name, sel) => {
    await page.waitForTimeout(900);
    const afterSave = await measure(sel);
    await page.screenshot({ path: `${OUT}/sheet-${name}-390x${h}.png` });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(400);
    const atEnd = await measure(sel);
    res[`${h}_${name}`] = { afterSave, atEnd };
    await page.evaluate(() => window.scrollTo(0, 0));
  };
  for (const [btn, name] of [["#btn-demo-loss", "loss"], ["#btn-demo-intact", "intact"]]) {
    await page.click(btn); await page.waitForTimeout(1000);
    await draw(); await page.click("#btn-save"); await page.waitForSelector("#screening:not(.hidden)");
    await state(name, "#screening");
    if (name === "intact") {
      await page.click("#btn-sign"); await page.waitForSelector("#passport:not(.hidden)"); await page.waitForTimeout(1200);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(400);
      const m = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const bar = r(".actions"); return { qrTop: Math.round(r("#qr-canvas").top), qrBottom: Math.round(r("#qr-canvas").bottom), dlBottom: Math.round(r("#btn-download").bottom), barTop: Math.round(bar.top), barPos: getComputedStyle(document.querySelector(".actions")).position, vh: innerHeight }; });
      m.clear = m.dlBottom <= m.barTop + 0.5 && m.dlBottom <= m.vh; res[`${h}_signed`] = m;
      await page.screenshot({ path: `${OUT}/sheet-signed-390x${h}.png` });
    }
    await page.reload(); await page.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 }); await page.waitForTimeout(1500);
  }
  // outside coverage: zoom out and draw west of the dashed outline
  for (let i = 0; i < 9; i++) { await page.click(".leaflet-control-zoom-out", { force: true }).catch(() => {}); await page.waitForTimeout(100); }
  await page.waitForTimeout(400);
  await draw(115, 60, 14); await page.click("#btn-save"); await page.waitForSelector("#screening:not(.hidden)");
  await state("outside", "#screening");
  res[`${h}_outside`].text = await page.textContent("#screening-result");
  await ctx.close();
}
console.log(JSON.stringify(res, null, 2));
await b.close();
