# Plot Passport — Tech Stack Steering

## Stack

| Layer | Library / Tool |
|---|---|
| Build | Vite + TypeScript (SPA, no SSR) |
| Map | Leaflet + Leaflet.draw |
| Raster | geotiff.js v2 |
| Geometry | Turf.js — `kinks`, `booleanIntersects`, `bbox` |
| Crypto | Web Crypto API + `@noble/ed25519`, abstracted behind a `CryptoAdapter` with runtime capability detection |
| QR encode | `qrcode` |
| QR decode | `html5-qrcode` |
| Testing | Vitest + fast-check |

### Map Background Rule

The map uses a **plain `#f0ede8` background only**. There is no tile base layer of any kind — no OpenStreetMap, no satellite imagery, no external tile server. This is intentional and must not be changed.

## Offline Rule

The app must function with **no network connection** once tiles are cached. No external API calls are permitted during screening. All raster data must be bundled or pre-cached locally before field use.

## Secure-Context Rule

Web Crypto and Service Workers require a secure context (HTTPS or `localhost`).

- Local development: `localhost` is fine.
- iPhone / on-device testing: use **mkcert** to create a local HTTPS certificate. Do not use public tunnels such as ngrok or Cloudflare Tunnel — they expose the local server to the internet and are not permitted.

## Requirements Coverage

Requirements: 1.1, 1.2, 2.6
