// Header co-op line removal proof (capture page): measurements + screenshots.
// Usage: PW_CHANNEL=chrome node scripts/header-shots.mjs http://localhost:4311/plot-passport/
// Writes evidence/design/header-capture-{390,1280}.png and header-verify-390.png (fresh profile per viewport).
import { chromium } from "playwright";
const B = process.argv[2];
const OUT = "evidence/design/";
const br = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const SEL = { header: ".app-header", bar: ".app-bar", wordmark: ".wordmark", link: ".header-link", topStrip: "#map-top", coopLabel: "#map-coop", zoom: ".leaflet-control-zoom", map: "#map", mapWrap: ".map-wrap", panel: ".panel", actions: ".actions" };
for (const [w, h] of [[390, 844], [390, 700], [1280, 800]]) {
  const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(B);
  await p.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline data ready", null, { timeout: 60000 });
  await p.waitForTimeout(1500);
  const m = await p.evaluate((S) => {
    const o = {};
    for (const [k, s] of Object.entries(S)) { const e = document.querySelector(s); if (!e) { o[k] = null; continue; } const b = e.getBoundingClientRect(); o[k] = [b.left, b.top, b.right, b.bottom].map(Math.round).join(",") + " h=" + Math.round(b.height); }
    const c = document.getElementById("map-coop");
    o.coopHeaderPresent = !!document.getElementById("coop-label"); o.stripText = c.textContent; o.stripClipped = c.scrollWidth > c.clientWidth;
    o.barPos = getComputedStyle(document.querySelector(".app-bar")).position; o.scrollH = document.documentElement.scrollHeight;
    return o;
  }, SEL);
  console.log(w + "x" + h, JSON.stringify(m, null, 1), errs);
  if (h !== 700) await p.screenshot({ path: OUT + `header-capture-${w}.png` });
  if (w === 390 && h === 844) {
    const v = await ctx.newPage(); await v.goto(B + "verify.html"); await v.waitForTimeout(800);
    console.log("verify", await v.evaluate(() => [document.getElementById("coop-label").textContent, JSON.stringify(document.querySelector(".app-bar").getBoundingClientRect()), JSON.stringify(document.getElementById("coop-label").getBoundingClientRect())]));
    await v.screenshot({ path: OUT + "header-verify-390.png" });
  }
  await ctx.close();
}
await br.close();
