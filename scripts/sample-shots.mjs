// Sample-passport / device-key screenshots (test-only). Production build served on :4180 by
// scripts/static-server.mjs. Fresh headless Chromium profile per size; the REAL KNOWN_KEYS are used.
// Usage: node scripts/sample-shots.mjs [baseUrl]
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4180";
const OUT = "evidence/design";
const b = await chromium.launch();
const log = {}, errors = [];
async function drawSquare(page, half) {
  await page.click("#btn-draw");
  const box = await page.locator("#map").boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2 - 20;
  for (const [dx, dy] of [[-half, -half], [half, -half], [half, half], [-half, half]]) {
    await page.mouse.move(cx + dx, cy + dy, { steps: 4 });
    await page.mouse.click(cx + dx, cy + dy, { delay: 60 });
    await page.waitForTimeout(200);
  }
  await page.click("#btn-close"); await page.mouse.move(2, 2); await page.waitForTimeout(300);
}
const read = async (p) => {
  const t = (id) => p.textContent(id);
  return { status: await t("#verify-status"), integrity: await t("#file-integrity-label"), key: await t("#known-key-label"),
    note: await t("#key-note"), signer: await t("#signer-line"), area: await t("#land-area"), centre: await t("#land-centre") };
};
for (const [w, h] of [[1280, 800], [390, 844]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 768 ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${w}: ${e.message}`));
  // (a) sample, (b) tampered
  for (const [btn, name] of [["#btn-sample", "sample-a-valid"], ["#btn-sample-tampered", "sample-b-tampered"]]) {
    await page.goto(BASE + "/verify.html");
    if (name === "sample-a-valid") await page.screenshot({ path: `${OUT}/sample-0-import-${w}.png`, fullPage: true });
    await page.click(btn);
    await page.waitForSelector("#verify-result:not(.hidden)"); await page.waitForTimeout(700);
    log[`${name}_${w}`] = await read(page);
    await page.screenshot({ path: `${OUT}/${name}-${w}.png`, fullPage: true });
  }
  // capture: sign a plot with this fresh profile's key
  await page.goto(BASE + "/");
  await page.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  await page.click("#btn-demo-intact"); await page.waitForTimeout(1200);
  await drawSquare(page, w < 768 ? 45 : 70);
  await page.click("#btn-save"); await page.waitForSelector("#screening:not(.hidden)"); await page.waitForTimeout(300);
  await page.click("#btn-sign"); await page.waitForSelector("#passport:not(.hidden)"); await page.waitForTimeout(900);
  const dl = await page.evaluate(() => document.getElementById("device-key").textContent);
  await page.click("#device-details summary"); await page.waitForTimeout(300);
  const before = await page.evaluate(() => document.getElementById("passport").getBoundingClientRect().height);
  await page.click("#btn-copy-key"); await page.waitForTimeout(200);
  const after = await page.evaluate(() => document.getElementById("passport").getBoundingClientRect().height);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  log[`device_${w}`] = { keyShown: dl, clipboardMatches: clip === dl, feedback: await page.textContent("#copy-feedback"), heightBefore: before, heightAfter: after };
  await page.locator("#device-details").scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/sample-d-device-key-${w}.png`, fullPage: w >= 768 });
  // (c) unknown signer: this profile's own passport through the real build / real KNOWN_KEYS
  const [d] = await Promise.all([page.waitForEvent("download"), page.click("#btn-download")]);
  const fs = await import("node:fs");
  const json = fs.readFileSync(await d.path(), "utf8");
  log[`device_${w}`].deviceKeyInPassport = JSON.parse(json).public_key === dl;
  await page.goto(BASE + "/verify.html");
  await page.click("#paste-details summary"); await page.fill("#passport-input", json); await page.click("#btn-verify");
  await page.waitForSelector("#verify-result:not(.hidden)"); await page.waitForTimeout(700);
  log[`sample-c-unknown_${w}`] = await read(page);
  log[`sample-c-unknown_${w}`].claimedNameOutsideTech = await page.evaluate(() => {
    const c = document.getElementById("verify-result").cloneNode(true); c.querySelector("#tech-details")?.remove();
    return c.textContent.includes("demo key");
  });
  if (w >= 768) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(800); } // avoid fullPage resize restarting the fade-in
  await page.screenshot({ path: `${OUT}/sample-c-unknown-${w}.png`, fullPage: true });
  await ctx.close();
}
console.log(JSON.stringify({ errors, log }, null, 2));
await b.close();
