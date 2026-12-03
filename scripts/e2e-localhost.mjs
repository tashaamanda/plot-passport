// Re-runnable localhost E2E: draw -> save -> sign -> download -> verify -> tamper.
// Usage: start `npx vite --port 5173` (or vite preview), then `node scripts/e2e-localhost.mjs [baseUrl]`
// Requires playwright + chromium (`npx playwright install chromium`).
// Not part of `npx vitest --run`. Camera QR scanning is NOT exercised.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.argv[2] ?? "http://localhost:5173";
const SHOTS = "evidence/screenshots";
fs.mkdirSync(SHOTS, { recursive: true });
const out = {};
const assert = (c, m) => { if (!c) throw new Error("ASSERT FAILED: " + m); };

const browser = await chromium.launch();
out.browser = `Chromium ${browser.version()} (Playwright headless)`;
out.url = BASE;
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto(BASE + "/");
await page.waitForFunction(
  () => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready",
  null,
  { timeout: 60000 }
);

await page.click("#btn-draw");
const box = await page.locator("#map").boundingBox();
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
// Map centre is 8.25S/115.2E at zoom 11; offsets stay well inside the bbox.
for (const [dx, dy] of [[-60, -50], [60, -50], [70, 40], [0, 70], [-70, 30]]) {
  // Leaflet.draw needs real pointer movement and spacing between clicks.
  await page.mouse.move(cx + dx, cy + dy, { steps: 5 });
  await page.mouse.click(cx + dx, cy + dy, { delay: 60 });
  await page.waitForTimeout(250);
}
await page.click("#btn-close");
await page.click("#btn-save");
await page.waitForSelector("#btn-sign:not(.hidden)", { timeout: 30000 });
out.screening = await page.textContent("#screening-result");
await page.click("#btn-sign");
await page.waitForSelector("#passport:not(.hidden)");
await page.waitForTimeout(500);

const measure = () =>
  page.evaluate(() => {
    const c = document.getElementById("qr-canvas");
    const r = c.getBoundingClientRect();
    const dl = document.getElementById("btn-download");
    return {
      left: r.left, right: r.right, width: r.width, height: r.height, intrinsicPx: c.width,
      vw: document.documentElement.clientWidth, scrollW: document.documentElement.scrollWidth,
      visible: !c.classList.contains("hidden"), dlVisible: dl.offsetParent !== null,
    };
  });
out.qr390 = await measure();
assert(out.qr390.visible, "QR canvas visible");
assert(out.qr390.left >= 0 && out.qr390.right <= out.qr390.vw, "QR inside viewport at 390");
assert(out.qr390.scrollW <= out.qr390.vw, "no horizontal overflow at 390");
assert(out.qr390.dlVisible, "download button visible with QR rendered");
await page.screenshot({ path: path.join(SHOTS, "qr-mobile-390.png"), fullPage: true });
for (const w of [320, 375]) {
  await page.setViewportSize({ width: w, height: 844 });
  const m = await measure();
  out["qr" + w] = m;
  assert(m.left >= 0 && m.right <= m.vw && m.scrollW <= m.vw, `QR fits at ${w}`);
}
await page.setViewportSize({ width: 390, height: 844 });

const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-download")]);
const file = path.join("/tmp", dl.suggestedFilename());
await dl.saveAs(file);
out.file = dl.suggestedFilename();
const text = fs.readFileSync(file, "utf8");
out.passportId = JSON.parse(text).id;

const vp = await ctx.newPage();
await vp.goto(BASE + "/verify.html");
const labels = ["#file-integrity-label", "#satellite-risk-label", "#eudr-compliance-label", "#known-key-label", "#disclaimer"];
async function readResult() {
  const r = { status: await vp.textContent("#verify-status") };
  for (const l of labels) r[l] = await vp.textContent(l);
  return r;
}
await vp.setInputFiles("#passport-file", file);
await vp.waitForFunction(() => document.getElementById("verify-status")?.textContent);
out.valid = await readResult();
assert(out.valid.status === "Signature valid — file unchanged since signed", "valid status: " + out.valid.status);
assert(out.valid["#file-integrity-label"] === "File integrity — unchanged since signed", "integrity label");
assert(out.valid["#satellite-risk-label"] === "Satellite risk screening — pre-check only, not proof", "satellite label");
assert(out.valid["#eudr-compliance-label"] === "EUDR compliance — NOT claimed", "eudr label");
assert(out.valid["#known-key-label"] === "Key provenance — unknown signer", "key label");
assert(
  out.valid["#disclaimer"].includes("A valid signature confirms the file has not changed. It does not prove the land data or forest screening result are true."),
  "disclaimer"
);
await vp.screenshot({ path: path.join(SHOTS, "verify-valid.png"), fullPage: true });

// Tamper: add 0.001 to the lon of vertex 1 of the first ring (ring stays closed).
const t = JSON.parse(text);
const geomKey = Object.keys(t).find((k) => t[k]?.coordinates);
const ring = t[geomKey].coordinates[0];
const before = ring[1][0];
ring[1][0] = Number((before + 0.001).toFixed(6));
out.tamper = { field: `${geomKey}.coordinates[0][1][0]`, before, after: ring[1][0] };
await vp.fill("#passport-input", JSON.stringify(t));
await vp.click("#btn-verify");
await vp.waitForFunction(() => document.getElementById("verify-status")?.textContent?.includes("invalid"));
out.tampered = await readResult();
assert(out.tampered.status === "Signature invalid — this record may have been altered", "tampered status: " + out.tampered.status);
assert(out.tampered["#disclaimer"].includes("A valid signature confirms"), "disclaimer on tampered");
await vp.screenshot({ path: path.join(SHOTS, "verify-tampered.png"), fullPage: true });

await browser.close();
console.log(JSON.stringify(out, null, 2));
