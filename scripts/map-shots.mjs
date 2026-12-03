// Map declutter proof: screenshots + bounding-box overlap measurements.
// Usage: PW_CHANNEL=chrome node scripts/map-shots.mjs http://localhost:4195/plot-passport/
// Writes evidence/design/map-<state>-<width>.png (fresh browser profile per viewport).
import { chromium } from "playwright";
const BASE = process.argv[2];
const OUT = "evidence/design";
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const ready = (p) => p.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline data ready", null, { timeout: 60000 });

const SEL = {
  topStrip: "#map-top", drawStrip: "#draw-strip", zoom: ".leaflet-control-zoom", editPair: ".leaflet-draw-section:nth-child(2) .leaflet-draw-toolbar",
  legend: ".map-legend", zoomNote: ".zoom-note", scale: ".leaflet-control-scale", attribution: ".leaflet-control-attribution",
  bottomStrip: "#map-bottom", plot: "path.leaflet-interactive", panel: ".panel", actions: ".actions", header: ".app-bar", hint: "#map-hint", map: "#map",
};
const measure = (page) => page.evaluate((SEL) => {
  const out = {};
  for (const [k, s] of Object.entries(SEL)) {
    const e = document.querySelector(s);
    if (!e) { out[k] = null; continue; }
    const cs = getComputedStyle(e); const b = e.getBoundingClientRect();
    if (cs.display === "none" || b.width === 0 || b.height === 0) { out[k] = null; continue; }
    out[k] = { l: +b.left.toFixed(1), t: +b.top.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1) };
  }
  const draw = document.querySelector(".leaflet-draw-section:first-child");
  out._polygonBtnDisplay = draw ? getComputedStyle(draw).display : "absent";
  const m = document.querySelector("#map").getBoundingClientRect();
  const cx = m.left + m.width / 2, cy = m.top + m.height / 2;
  const top = document.elementFromPoint(cx, cy);
  out._centreHit = top ? (top.closest("#map") ? "map" : top.tagName + "#" + top.id + "." + top.className) : null;
  out._coop = document.querySelector("#map-coop").textContent;
  out._status = document.querySelector("#tiles-status").textContent;
  out._hintText = document.querySelector("#map-hint").textContent;
  const hint = document.querySelector("#map-hint"); const r = document.createRange(); r.selectNodeContents(hint);
  out._hintLines = hint.getClientRects().length ? Math.round(hint.getBoundingClientRect().height / parseFloat(getComputedStyle(hint).lineHeight)) : 0;
  out._hintFont = getComputedStyle(hint).fontSize;
  out._topStripH = document.querySelector("#map-top").getBoundingClientRect().height;
  out._stripVar = getComputedStyle(document.querySelector(".map-wrap")).getPropertyValue("--strip-h");
  out._attribFont = document.querySelector(".leaflet-control-attribution") ? getComputedStyle(document.querySelector(".leaflet-control-attribution")).fontSize : null;
  return out;
}, SEL);
const hit = (a, b) => a && b && a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
function report(tag, m) {
  const mapParts = ["topStrip", "drawStrip", "zoom", "editPair", "legend", "zoomNote", "scale", "attribution", "plot"];
  const others = ["panel", "actions", "header"];
  const bad = [];
  for (let i = 0; i < mapParts.length; i++) {
    for (let j = i + 1; j < mapParts.length; j++) if (hit(m[mapParts[i]], m[mapParts[j]])) bad.push(`${mapParts[i]}×${mapParts[j]}`);
    for (const o of others) {
      // the panel legitimately overlaps the map only by its 16px rounded-corner lip; compare against the bottom strip separately
      if (hit(m[mapParts[i]], m[o]) && !(o === "panel" && mapParts[i] === "plot" && false)) bad.push(`${mapParts[i]}×${o}`);
    }
  }
  // clear centre: map minus top strips, bottom strip, controls column
  const map = m.map, controlsR = Math.max(m.zoom?.r ?? 0, m.editPair?.r ?? 0);
  const topB = Math.max(m.topStrip?.b ?? map.t, m.drawStrip?.b ?? 0);
  const botT = m.bottomStrip?.t ?? map.b;
  const sheetT = m.panel && m.panel.t > map.t ? Math.min(m.panel.t, map.b) : map.b;
  const clear = { w: Math.round(map.r - controlsR), h: Math.round(Math.min(botT, sheetT) - topB) };
  const clearFull = { w: Math.round(map.r - map.l), h: clear.h };
  console.log(tag, JSON.stringify({ overlaps: bad, polygonBtnSection: m._polygonBtnDisplay, centreHit: m._centreHit, topStripH: m._topStripH, stripVar: m._stripVar, clearBesideControls: clear, clearFullWidthBand: clearFull, hint: { lines: m._hintLines, font: m._hintFont }, attribFont: m._attribFont, coop: m._coop === "Koperasi Kopi Demo Kintamani — demo data", status: m._status }));
  return bad;
}
async function drawPoints(page, pts, close) {
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2 + 10;
  for (const [dx, dy] of pts) { await page.mouse.move(cx + dx, cy + dy, { steps: 3 }); await page.mouse.click(cx + dx, cy + dy, { delay: 60 }); await page.waitForTimeout(200); }
  if (close) { await page.click("#btn-close"); }
  await page.mouse.move(2, 2); await page.waitForTimeout(400);
}
let totalBad = 0;
for (const [w, h] of [[390, 844], [1280, 800], [390, 700]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const shot = (n) => page.screenshot({ path: `${OUT}/map-${n}-${w}${h === 700 ? "x700" : ""}.png` });
  await page.goto(BASE); await ready(page); await page.waitForTimeout(2500);
  await page.click("#btn-demo-loss"); await page.waitForTimeout(1500);
  const tag = `${w}x${h}`;
  totalBad += report(`${tag} empty`, await measure(page)).length; await shot("empty");
  await page.click("#btn-draw"); await page.waitForTimeout(300);
  await drawPoints(page, [[-50, -50], [50, -40], [40, 50]], false);
  const m = await measure(page);
  console.log(tag, "drawStripVisible:", !!m.drawStrip, "polygon toolbar hidden:", m._polygonBtnDisplay);
  totalBad += report(`${tag} drawing`, m).length; await shot("drawing");
  await drawPoints(page, [[-45, 50]], true);
  await page.click("#btn-save"); await page.waitForSelector("#screening:not(.hidden)"); await page.waitForTimeout(1000);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400);
  const mc = await measure(page); console.log(tag, "drawStripAfterClose:", !!mc.drawStrip, "result:", await page.textContent("#screening-result"));
  totalBad += report(`${tag} closed`, mc).length; await shot("closed");
  await page.click("#btn-sign"); await page.waitForSelector("#passport:not(.hidden)"); await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
  totalBad += report(`${tag} signed`, await measure(page)).length; await shot("signed");
  if (w === 390 && h === 844) {
    // edit / delete still work: delete removes the polygon
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click(".leaflet-draw-edit-remove"); await page.click(".leaflet-draw-actions a:has-text('Clear All')");
    await page.waitForTimeout(400);
    console.log(tag, "after delete: facts hidden =", await page.locator("#plot-facts").isHidden(), "hint shown =", await page.locator("#map-hint").isVisible());
    // zoomed-out: legend hidden, note shown
    await page.evaluate(() => { document.querySelector(".leaflet-control-zoom-out").click(); });
    for (let i = 0; i < 3; i++) { await page.click(".leaflet-control-zoom-out"); await page.waitForTimeout(250); }
    await page.waitForTimeout(500);
    const mz = await measure(page); console.log(tag, "zoomed-out legend:", !!mz.legend, "note:", !!mz.zoomNote);
    totalBad += report(`${tag} zoomedout`, mz).length;
    await page.screenshot({ path: `${OUT}/map-zoomedout-390.png` });
  }
  if (errors.length) console.log(tag, "PAGE ERRORS", errors);
  await ctx.close();
}
console.log("TOTAL OVERLAPS", totalBad);
await browser.close();
