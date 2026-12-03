// Service-worker update proof. Usage: node scripts/sw-update-check.mjs <origin> <basePath> <servedDir> <buildADir> <buildBDir>
// Serve <servedDir> with static-server.mjs first. Installs build A, swaps in build B, reloads, and
// reports shell cache names, tile cache keys and any tile requests made after the swap.
import { chromium } from "playwright";
import fs from "node:fs";
const [origin, base, served, dirA, dirB] = process.argv.slice(2);
const swap = (from) => { fs.rmSync(served, { recursive: true, force: true }); fs.cpSync(from, served, { recursive: true }); };
swap(dirA);
const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const ctx = await b.newContext();
const tileReqs = [], failed = [];
ctx.on("request", (r) => { if (/\.tif$/.test(r.url())) tileReqs.push(r.url()); });
ctx.on("requestfailed", (r) => failed.push(r.url()));
const page = await ctx.newPage();
const ready = () => page.waitForFunction(() => document.getElementById("tiles-status")?.textContent === "Offline satellite data ready", null, { timeout: 60000 });
const caches = () => page.evaluate(async () => { const o = {}; for (const k of await self.caches.keys()) o[k] = (await (await self.caches.open(k)).keys()).length; return o; });
const tileKeys = () => page.evaluate(async () => (await (await self.caches.open("plot-passport-tiles-v3")).keys()).map((r) => r.url));
const swId = async () => (await (await fetch(origin + base + "sw.js")).text()).match(/const BUILD_ID = "([^"]+)"/)[1];
await page.goto(origin + base); await ready(); await page.waitForTimeout(2500); await page.reload(); await ready();
const out = { servedA: await swId(), cachesAfterA: await caches(), tileKeysA: await tileKeys() };
const reqsBefore = tileReqs.length;
swap(dirB);
out.servedB = await swId();
await page.reload(); await page.waitForTimeout(500);
await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
for (let i = 0; i < 40; i++) { const c = await caches(); if (Object.keys(c).some((k) => k.endsWith(out.servedB))) break; await page.waitForTimeout(500); }
await page.waitForTimeout(1500);
await page.reload(); await ready();
out.cachesAfterB = await caches();
out.tileKeysB = await tileKeys();
out.tileKeysSame = JSON.stringify(out.tileKeysA) === JSON.stringify(out.tileKeysB);
out.tileRequestsAfterSwap = tileReqs.slice(reqsBefore);
out.failed = failed;
console.log(JSON.stringify(out, null, 2));
await b.close();
