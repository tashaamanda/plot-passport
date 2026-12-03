# Localhost sign → verify → tamper check

- **Date:** 2026-12-03 (run via `node scripts/e2e-localhost.mjs`; re-runnable)
- **Browser:** Chromium 159.0.8154.6, Playwright headless (not iPhone Safari)
- **URL:** http://localhost:5173 (`npx vite`, dev server; stopped afterwards)
- **Cooperative:** Koperasi Kopi Demo Kintamani — demo data
- **Passport id (synthetic):** 732f1cc7-c4c6-41e4-9462-bde4c0ff968a
- **Flow:** waited for "Offline satellite data ready" → Draw → 5 real map clicks near 8.25°S, 115.2°E → Close polygon → Save plot (screening: "Potential forest loss detected after 2020") → Confirm & sign → QR rendered → "Download passport (.json)" → upload in /verify.html.

## Results
| Case | Result |
|---|---|
| Original file | "Signature valid — file unchanged since signed" |
| Tampered (one coordinate changed, JSON still valid, ring still closed) | "Signature invalid — this record may have been altered" |

- **Coordinate changed:** `geometry.coordinates[0][1][0]` (longitude of vertex 1): 115.2410888671875 → 115.242089 (+0.001).
- **Key provenance shown (both cases):** "Key provenance — unknown signer" (expected; KNOWN_KEYS is a placeholder).
- All four labels and the verbatim disclaimer were present in both cases.
- Note: on the tampered record the fixed label "File integrity — unchanged since signed" is still displayed, as the product rules mandate fixed text. The status line is the authoritative outcome.

## QR fit (canvas bounding box, inside viewport, no horizontal scroll)
| Viewport | left | right | width | scrollWidth |
|---|---|---|---|---|
| 390 | 12 | 378 | 366 | 390 |
| 375 | 12 | 363 | 351 | 375 |
| 320 | 12 | 308 | 296 | 320 |

The canvas intrinsic size is 436 px, so it is scaled down by CSS. The quiet-zone margin is part of the canvas and is not clipped. Download button was visible with QR rendered.

Screenshots: `evidence/screenshots/qr-mobile-390.png`, `verify-valid.png`, `verify-tampered.png`.

## Not tested
- **Camera scanning: untested.**
- Real iPhone Safari: untested (desktop Chromium emulating a 390×844 viewport only).
- Whether a phone camera can decode the QR when scaled to ~300 px was not tested.
