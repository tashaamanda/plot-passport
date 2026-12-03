// Co-op chip layout check: full label at every width, no overlap with scale bar, legend,
// bottom sheet or attribution. Usage: node scripts/chip-shots.mjs [baseUrl]
// Screenshots -> evidence/design/chip-*.png (fresh headless Chromium profile).
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4181";
const OUT = "evidence/design";
const LABEL = "Koperasi Kopi Demo Kintamani — demo data";
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const ready = (p) => p.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 });
const rects = (p) => p.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (cs.display === "none" || b.width === 0) return null; return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const chip = document.querySelector(".cooperative-label");
  return { text: chip.textContent, chipFont: getComputedStyle(chip).fontSize, chip: r(".cooperative-label"), scale: r(".leaflet-control-scale"), legend: r(".map-legend"), attribution: r(".leaflet-control-attribution"), actions: r(".actions"), panel: r(".panel"), vh: innerHeight };
});
const hit = (a, b) => a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
async function check(page, tag) {
  const x = await rects(page);
  const bad = ["scale", "legend", "attribution", "actions"].filter((k) => hit(x.chip, x[k]));
  const panelOver = x.panel && x.chip && x.chip.b > x.panel.t && x.panel.t > 0 && hit(x.chip, x.panel) ? ["panel"] : [];
  console.log(tag, JSON.stringify({ text: x.text === LABEL, font: x.chipFont, chip: x.chip, overlaps: [...bad, ...panelOver] }));
}
async function drawSquare(page, h) {
  await page.click("#btn-draw");
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2 - 20;
  for (const [dx, dy] of [[-h, -h], [h, -h], [h, h], [-h, h]]) { await page.mouse.move(cx + dx, cy + dy, { steps: 4 }); await page.mouse.click(cx + dx, cy + dy, { delay: 60 }); await page.waitForTimeout(200); }
  await page.click("#btn-close"); await page.mouse.move(2, 2); await page.waitForTimeout(300);
}
for (const [w, h, tag] of [[390, 844, "390"], [390, 700, "390x700"], [320, 640, "320"]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const shot = (n) => page.screenshot({ path: `${OUT}/chip-${n}-${tag}.png` });
  await page.goto(BASE + "/"); await ready(page); await page.waitForTimeout(2500);
  await page.click("#btn-demo-loss"); await page.waitForTimeout(1200);
  await check(page, `${tag} empty`); await shot("1-empty");
  await drawSquare(page, 45);
  await page.click("#btn-save"); await page.waitForSelector("#screening:not(.hidden)"); await page.waitForTimeout(1000);
  await check(page, `${tag} screened`); await shot("2-screened");
  await page.click("#btn-sign"); await page.waitForSelector("#passport:not(.hidden)"); await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
  await check(page, `${tag} signed`); await shot("3-signed");
  await ctx.close();
}
await browser.close();
