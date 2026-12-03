// Design-pass screenshots. Usage: npx vite build && npx vite preview --port 4173, then
// `node evidence/design/shoot.mjs [baseUrl]`. Fresh headless Chromium profile per viewport.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
const BASE = process.argv[2] ?? "http://localhost:4173";
const OUT = "evidence/design";
const SIZES = [
  [390, 844],
  [768, 1024],
  [1280, 800],
  [1600, 900],
];
const browser = await chromium.launch();
const log = { failedRequests: [], pageErrors: [], roundtrip: {} };
for (const [w, h] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => log.pageErrors.push(`${w}: ${e.message}`));
  page.on("requestfailed", (r) => log.failedRequests.push(`${w}: ${r.url()}`));
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `${name}-${w}.png`), fullPage: w < 768 });
  await page.goto(BASE + "/");
  await page.waitForFunction(
    () => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready",
    null,
    { timeout: 60000 }
  );
  await page.waitForTimeout(300);
  await shot(page, "capture-1-empty");
  await page.click("#btn-draw");
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const pts = [[-60, -50], [60, -50], [70, 40], [0, 70], [-70, 30]];
  for (let i = 0; i < pts.length; i++) {
    const [dx, dy] = pts[i];
    await page.mouse.move(cx + dx, cy + dy, { steps: 5 });
    await page.mouse.click(cx + dx, cy + dy, { delay: 60 });
    await page.waitForTimeout(250);
    if (i === 3) await page.mouse.move(cx - 20, cy + 20, { steps: 3 });
    if (i === 3) await shot(page, "capture-2-drawing");
  }
  await page.click("#btn-close");
  await page.waitForTimeout(300);
  await page.mouse.move(2, 2);
  await shot(page, "capture-3-closed");
  await page.click("#btn-save");
  await page.waitForSelector("#screening:not(.hidden)");
  await page.waitForTimeout(400);
  await shot(page, "capture-4-screened");
  await page.click("#btn-sign");
  await page.waitForSelector("#passport:not(.hidden)");
  await page.waitForTimeout(700);
  await shot(page, "capture-5-signed");
  const qr = await page.evaluate(() => {
    const c = document.getElementById("qr-canvas");
    const r = c.getBoundingClientRect();
    return { cssW: r.width, bitmapW: c.width, vw: document.documentElement.clientWidth, left: r.left, right: r.right };
  });
  log.roundtrip[`qr${w}`] = qr;
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-download")]);
  const file = path.join("/tmp", `pp-${w}-${dl.suggestedFilename()}`);
  await dl.saveAs(file);
  const text = fs.readFileSync(file, "utf8");

  const vp = await ctx.newPage();
  vp.on("pageerror", (e) => log.pageErrors.push(`verify ${w}: ${e.message}`));
  vp.on("requestfailed", (r) => log.failedRequests.push(`verify ${w}: ${r.url()}`));
  await vp.goto(BASE + "/verify.html");
  await vp.waitForTimeout(300);
  await shot(vp, "verify-1-empty");
  await vp.setInputFiles("#passport-file", file);
  await vp.waitForFunction(() => document.getElementById("verify-status")?.textContent);
  await vp.waitForTimeout(300);
  log.roundtrip[`valid${w}`] = await vp.textContent("#verify-status");
  await shot(vp, "verify-2-valid");
  await vp.click("#btn-verify-another");
  const t = JSON.parse(text);
  const key = Object.keys(t).find((k) => t[k]?.coordinates);
  t[key].coordinates[0][1][0] = Number((t[key].coordinates[0][1][0] + 0.001).toFixed(6));
  await vp.click("#paste-details summary");
  await vp.fill("#passport-input", JSON.stringify(t));
  await vp.click("#btn-verify");
  await vp.waitForFunction(() => document.getElementById("verify-status")?.textContent?.includes("invalid"));
  await vp.waitForTimeout(300);
  log.roundtrip[`altered${w}`] = await vp.textContent("#verify-status");
  await shot(vp, "verify-3-invalid");
  await vp.click("#btn-verify-another");
  await vp.click("#paste-details summary");
  await vp.fill("#passport-input", "this is not a passport");
  await vp.click("#btn-verify");
  await vp.waitForFunction(() => document.getElementById("verify-status")?.textContent?.includes("read"));
  await vp.waitForTimeout(300);
  log.roundtrip[`unreadable${w}`] = await vp.textContent("#verify-status");
  await shot(vp, "verify-4-unreadable");
  const fonts = await vp.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family));
  log.roundtrip[`fonts${w}`] = fonts;
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(log, null, 2));
