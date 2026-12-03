# Pre-check Timing Log (Task 10.2)

**Status: COMPLETE — measured on device**
All values below come from a real on-device run on 3 Dec 2026. None are estimated.

Cooperative: Koperasi Kopi Demo Kintamani — demo data

## Device

| Field | Value |
|---|---|
| Device model | iPhone 15 Pro |
| iOS version | 27.2.1 |
| Browser | Safari (version not recorded) |
| Crypto backend shown | "Using software crypto fallback" (@noble/ed25519) |
| Date / time | 3 Dec 2026 (serve log timestamp 3/12/2026), runs between 2:22 pm and 2:24 pm local time |
| Connectivity during runs | Airplane mode on (Wi-Fi off) for all five counted runs |
| Tiles-ready indicator seen | "Offline satellite data ready" |

Tiles were fetched from the local HTTPS server (mkcert, https://192.168.1.162:4443) while online, before the runs.

## Method

- Build served from `dist/` with `npx serve` over mkcert HTTPS.
- Page loaded on Wi-Fi.
- One warm-up screening run done online (429 ms, NOT counted) so the lazily loaded geotiff DEFLATE decoder chunk was loaded.
- Airplane mode turned on; page not reloaded.
- Five farm-sized polygons (5–7 vertices, roughly a quarter to half of the visible map area) drawn and saved.
- Value read from the on-screen "Screening time: N ms" line, which shows `Math.round(ScreeningResult.durationMs)`.

## Tile file sizes (measured from `public/tiles/`)

| File | Bytes | Size (KB, bytes / 1024) |
|---|---|---|
| `hansen_kintamani.tif` | 172497 | 168.5 |
| `jrc_kintamani.tif` | 549329 | 536.5 |

## Timing measurements (`ScreeningResult.durationMs`, plot save → result)

Requirement 6 threshold: each run ≤ 3000 ms.

| Run | durationMs | Under 3000 ms? |
|---|---|---|
| 1 | 445 | Yes |
| 2 | 386 | Yes |
| 3 | 488 | Yes |
| 4 | 285 | Yes |
| 5 | 565 | Yes |

Summary: min 285 ms, max 565 ms, mean 433.8 ms. All five runs were under 3000 ms.
All five returned "Potential forest loss detected after 2020" (synthetic demo polygons).

## Fallback (only if any run exceeds 3000 ms)

N/A — no run exceeded 3000 ms.

## Known issue (to fix later)

- The service worker (`public/sw.js`) caches only the two tiles, not the app shell or the lazily loaded geotiff decoder chunks (e.g. `deflate-*.js`, pako).
- An earlier attempt at 2:11 pm, after the certificate had been removed, showed the red "Forest screening unavailable — please connect to Wi-Fi to download data" message although tiles were cached. The likely cause (unconfirmed, no console log captured) is the decoder chunk failing to load.
- `src/index.ts` shows the "unavailable" text for any exception thrown by screening, which is misleading.
- Hence the warm-up step in the method above.
- A fully cold offline load has not been verified.

## Cold offline launch (task 16A)

**Status: COMPLETE — PASS (measured on device)**

Code fix made (verified on device, see below): `public/sw.js` now precaches the app shell and all lazy decoder chunks listed in the build-generated `/precache-manifest.json`; tiles are served from cache only; caches bumped to `plot-passport-tiles-v3` / `plot-passport-shell-v3`. `src/index.ts` shows "Forest screening unavailable — please connect to Wi-Fi to download data" only when tiles are not cached; any other screening exception shows "Screening failed — please reload the app" and is logged.

Steps:
1. `npx vite build`, serve `dist/` over mkcert HTTPS (see tech.md Secure-Context Rule), open on the iPhone in Safari on Wi-Fi.
2. Wait for "Offline satellite data ready". Do NOT run any screening (no warm-up).
3. Fully close Safari (swipe away the app), turn on airplane mode.
4. Reopen the page URL, draw a farm-sized polygon, save it.
5. Record the "Screening time: N ms" value and whether a result appeared.
6. Remove the mkcert root CA from the iPhone afterwards (mandatory).

| Field | Value |
|---|---|
| Result (pass/fail) | PASS — result shown, no error text, airplane mode on, no online warm-up |
| durationMs | 1594 (under the 3000 ms threshold; includes cold decoder chunk load) |
| Date / device | iPhone 15 Pro, Safari, screenshot time 3:35 pm (date not shown) |

## mkcert root CA removal (task 10.3)

Removed from the iPhone on 3 Dec 2026 after the final test session (confirmed by the user). It was also removed after the first session the same day and re-installed for the timing run.

## First load with satellite overlay (geo overlay) — iPhone, not measured
Status: NOT MEASURED. The iPhone first-load decode time (the rasters decoding with the overlay) was not measured. No iPhone figure is given here and none has been estimated. The procedure below is kept for a later measurement; the cells stay "not measured" until the user fills them in on the real iPhone.

Procedure:
1. Load the app once online over Wi-Fi and wait for "Offline satellite data ready". Close Safari fully.
2. Turn on airplane mode and reopen the page.
3. Tap "Plot near forest loss", then draw a farm-sized polygon.
4. Measure the time from the tap on "Plot near forest loss" until the satellite overlay is visible.
5. Tap Close boundary, then Save & screen. Record the "Screening time: N ms" value and when the result appeared.
6. Record device and iOS version. Remove the mkcert root CA afterwards (mandatory).

| Field | Value |
|---|---|
| Device / iOS version | not measured |
| Tap "Plot near forest loss" → overlay visible | not measured |
| Screening time (ms, as displayed) | not measured |
| Tap Save & screen → result visible | not measured |
| Result (pass/fail) | not measured |

Desktop reference only (headless Chromium on the development Mac, NOT an iPhone, not comparable): the displayed "Screening time" for the 1.13 ha demo plots in the production build was 18 ms and 19 ms (single runs, 2 Dec 2026 session scripts `scripts/geo-shots.mjs`/`scripts/sheet-check.mjs`). Overlay render time was not measured.
