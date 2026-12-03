// Task 19 follow-up check: signed-card "Next" block, pinned mobile header, offline flow, overlap measurements.
// Usage: node scripts/next-check.mjs <origin> <basePath>   (PW_CHANNEL=chrome uses installed Chrome)
//   e.g. node scripts/static-server.mjs 4190 dist /plot-passport/  &&  node scripts/next-check.mjs http://localhost:4190 /plot-passport/
import { chromium } from "playwright";
const [origin, base] = [process.argv[2], process.argv[3]];
const shots = "evidence/design/";
const failed = [], errors = [], out = { measurements: {} };
const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const watch = (page) => {
  page.on("requestfailed", (r) => failed.push(r.url()));
  page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  page.on("pageerror", (e) => errors.push(e.message));
};
const ready = (page) => page.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 });
const rect = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height) }; }, sel);
const hit = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (e === t || e.contains(t)); }, sel);

// 1. online, install SW, then offline
const p0 = await ctx.newPage(); watch(p0);
await p0.goto(origin + base); await ready(p0);
await p0.waitForTimeout(2500);
await p0.reload(); await ready(p0);
out.controlled = await p0.evaluate(() => !!navigator.serviceWorker.controller);
out.shellCache = await p0.evaluate(async () => { const o = {}; for (const k of await caches.keys()) if (k.includes("shell")) o[k] = (await (await caches.open(k)).keys()).map((r) => r.url.replace(location.origin, "")); return o; });
await ctx.setOffline(true);
failed.length = 0;
await p0.reload(); await ready(p0);
out.offlineReload = true;

async function drawSign(page, { sign = true } = {}) {
  await page.click("#btn-demo-loss"); await page.waitForTimeout(1200);
  await page.click("#btn-draw");
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  for (const [dx, dy] of [[-45, -45], [45, -45], [45, 45], [-45, 45]]) { await page.mouse.click(cx + dx, cy + dy, { delay: 50 }); await page.waitForTimeout(150); }
  await page.click("#btn-close");
  await page.click("#btn-save");
  await page.waitForSelector("#screening:not(.hidden)");
  await page.waitForTimeout(900);
  if (sign) {
    await page.click("#btn-sign");
    await page.waitForSelector("#btn-download", { state: "visible", timeout: 15000 });
    await page.waitForTimeout(900);
  }
}

// 2. mobile 390x844: empty, screened, signed, scrolled
{
  const page = p0;
  await page.screenshot({ path: shots + "next-empty-390.png" });
  out.measurements.empty = { bar: await rect(page, ".app-bar"), coop: await rect(page, "#coop-label"), mapWrap: await rect(page, ".map-wrap"), nextHidden: await page.evaluate(() => getComputedStyle(document.getElementById("next-step")).display === "none" || getComputedStyle(document.getElementById("passport")).display === "none") };
  await drawSign(page, { sign: false });
  out.measurements.screened = { bar: await rect(page, ".app-bar"), result: await rect(page, "#screening"), actions: await rect(page, ".actions"), scrollY: await page.evaluate(() => scrollY), nextHidden: await page.evaluate(() => getComputedStyle(document.getElementById("passport")).display === "none") };
  await page.screenshot({ path: shots + "next-screened-390.png" });
  await page.click("#btn-sign");
  await page.waitForSelector("#btn-download", { state: "visible", timeout: 15000 });
  await page.waitForTimeout(900);
  const m = {};
  for (const [k, s] of [["bar", ".app-bar"], ["passport", "#passport"], ["qr", ".qr-box"], ["download", "#btn-download"], ["next", "#next-step"], ["nextLink", "#link-open-verify"], ["details", "#device-details"], ["actions", ".actions"]]) m[k] = await rect(page, s);
  m.scrollY = await page.evaluate(() => scrollY); m.isScrolled = await page.evaluate(() => document.documentElement.classList.contains("is-scrolled"));
  m.downloadVisible = m.download.top >= m.bar.bottom && m.download.bottom <= 844;
  m.nextVisible = m.next.top >= m.bar.bottom && m.next.bottom <= 844;
  m.nextLinkHit = await hit(page, "#link-open-verify"); m.downloadHit = await hit(page, "#btn-download");
  m.nextLinkH = m.nextLink.h; m.heading = await page.textContent("#next-step h3"); m.text = await page.textContent("#next-step p"); m.href = await page.getAttribute("#link-open-verify", "href");
  m.headingStyle = await page.evaluate(() => { const c = getComputedStyle(document.querySelector("#next-step h3")), p = getComputedStyle(document.querySelector("#next-step p")), a = getComputedStyle(document.getElementById("link-open-verify")); return { h3: [c.fontSize, c.fontWeight, c.fontFamily.slice(0, 16)], p: [p.fontSize, p.color], a: [a.height, a.borderRadius, a.borderTopWidth, a.backgroundColor] }; });
  out.measurements.signed390 = m;
  await page.screenshot({ path: shots + "next-signed-390.png" });
  // scrolled halfway
  await page.evaluate(() => window.scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) / 2)));
  await page.waitForTimeout(500);
  out.measurements.halfway = { scrollY: await page.evaluate(() => scrollY), bar: await rect(page, ".app-bar"), isScrolled: await page.evaluate(() => document.documentElement.classList.contains("is-scrolled")), barBorder: await page.evaluate(() => getComputedStyle(document.querySelector(".app-bar")).borderBottomColor), wordmarkHit: await hit(page, ".wordmark"), navHit: await hit(page, ".header-link"), controls: [] };
  for (const c of await page.$$(".leaflet-control-container .leaflet-control")) {
    const r = await c.boundingBox(); if (!r) continue;
    out.measurements.halfway.controls.push({ top: Math.round(r.y), bottom: Math.round(r.y + r.height), overlapsBar: r.y < out.measurements.halfway.bar.bottom && r.y + r.height > 0 });
  }
  await page.screenshot({ path: shots + "next-scrolled-390.png" });
  // header at scroll 0 vs top: scrolled-to-top border off
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400);
  out.measurements.topAgain = { isScrolled: await page.evaluate(() => document.documentElement.classList.contains("is-scrolled")) };
  // new plot => Next hidden again
  await page.click("#btn-draw"); await page.waitForTimeout(300);
  out.measurements.afterNewPlotNextHidden = await page.evaluate(() => getComputedStyle(document.getElementById("passport")).display === "none");
}

// 3. 390x700 signed, scrolled to bottom
{
  const page = await ctx.newPage(); watch(page); await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(origin + base); await ready(page);
  await drawSign(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(500);
  await page.evaluate(() => document.getElementById("device-details").open = true); await page.waitForTimeout(200);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(400);
  const m = { vh: 700 };
  for (const [k, s] of [["bar", ".app-bar"], ["next", "#next-step"], ["nextLink", "#link-open-verify"], ["details", "#device-details"], ["actions", ".actions"]]) m[k] = await rect(page, s);
  m.nextLinkHit = await hit(page, "#link-open-verify");
  // reach before the bottom: Download visible after scrollIntoView on sign? check at scroll after sign
  out.measurements.signed390x700bottom = m;
  await page.screenshot({ path: shots + "next-signed-bottom-390x700.png" });
  await page.close();
  const p2 = await ctx.newPage(); watch(p2); await p2.setViewportSize({ width: 390, height: 700 });
  await p2.goto(origin + base); await ready(p2); await drawSign(p2);
  const d = await rect(p2, "#btn-download"), bar = await rect(p2, ".app-bar");
  out.measurements.signed390x700atSign = { download: d, bar, downloadVisible: d.top >= bar.bottom && d.bottom <= 700, next: await rect(p2, "#next-step") };
  await p2.screenshot({ path: shots + "next-signed-390x700.png" });
  await p2.close();
}

// 4. desktop 1280 signed
{
  const page = await ctx.newPage(); watch(page); await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(origin + base); await ready(page);
  await drawSign(page);
  await page.evaluate(() => document.getElementById("passport").scrollIntoView({ block: "start" })); await page.waitForTimeout(300);
  out.measurements.signed1280 = { header: await rect(page, ".app-header"), panel: await rect(page, ".panel"), next: await rect(page, "#next-step"), headerPosition: await page.evaluate(() => getComputedStyle(document.querySelector(".app-bar")).position + "/" + getComputedStyle(document.querySelector(".app-header")).display) };
  await page.screenshot({ path: shots + "next-signed-1280.png" });
  await page.close();
}

// 5. offline: click "Open the verify page" from a signed 390 page, then samples
{
  const page = await ctx.newPage(); watch(page); await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + base); await ready(page); await drawSign(page);
  failed.length = 0;
  await page.click("#link-open-verify");
  await page.waitForURL("**/verify.html");
  await page.waitForSelector("#btn-sample");
  out.verifyUrl = page.url();
  await page.screenshot({ path: shots + "next-verify-empty-390.png" });
  out.verifyBar = await rect(page, ".app-bar");
  await page.click("#btn-sample"); await page.waitForSelector("#verify-result:not(.hidden)"); await page.waitForTimeout(600);
  out.sampleValid = (await page.textContent("#verify-result")).replace(/\s+/g, " ").slice(0, 260);
  out.validLabels = { integrity: (await page.textContent("#file-integrity-label")).trim(), key: (await page.textContent("#known-key-label")).trim() };
  await page.screenshot({ path: shots + "next-verify-valid-390.png" });
  await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(400);
  out.verifyScrolled = { bar: await rect(page, ".app-bar"), isScrolled: await page.evaluate(() => document.documentElement.classList.contains("is-scrolled")) };
  await page.screenshot({ path: shots + "next-verify-valid-scrolled-390.png" });
  await page.click("#btn-verify-another"); await page.waitForTimeout(300);
  await page.click("#btn-sample-tampered"); await page.waitForSelector("#verify-result:not(.hidden)"); await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollTo(0, 0));
  out.sampleTampered = (await page.textContent("#verify-result")).replace(/\s+/g, " ").slice(0, 200);
  await page.screenshot({ path: shots + "next-verify-invalid-390.png" });
  await page.setViewportSize({ width: 390, height: 700 }); await page.evaluate(() => window.scrollTo(0, 300)); await page.waitForTimeout(300);
  await page.screenshot({ path: shots + "next-verify-invalid-390x700-scrolled.png" });
  // header link back
  await page.click("a.header-link"); await page.waitForURL((u) => u.pathname === base);
  out.backToCapture = page.url();
}
out.failedRequests = failed; out.errors = errors;
console.log(JSON.stringify(out, null, 2));
await b.close();
