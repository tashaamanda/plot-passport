# Plot Passport — Tech Stack Steering

This document is a standing instruction for any AI agent working on this codebase. Follow these rules as hard constraints, not suggestions.

---

## Full Stack

| Layer | Library / Tool | Notes |
|---|---|---|
| Build | Vite + TypeScript | SPA, no SSR. Two entry points: `index.html` and `verify.html`. |
| Map | Leaflet + Leaflet.draw | **No base map or tile service of any kind.** Plain `#f0ede8` background; the only allowed overlays are drawn locally from the cached Hansen/JRC tiles — see Map Background Rule below. |
| Raster | geotiff.js **v2** | Used to parse Hansen and JRC GeoTIFF tiles via `fromArrayBuffer` and `readRasters`. |
| Geometry | Turf.js | Only the four functions imported from the project: `kinks`, `booleanIntersects`, `bbox`, `area` (`@turf/area`, display-only plot area). Do not add other Turf modules without explicit instruction. |
| Crypto | Web Crypto API / `@noble/ed25519` | Abstracted behind a `CryptoAdapter` interface. `detectCryptoBackend()` tries `crypto.subtle.generateKey({ name: "Ed25519" }, ...)` first; falls back to `@noble/ed25519` if the browser does not support the Ed25519 curve in `SubtleCrypto`. The active backend is exposed so the UI can display a "Using software crypto fallback" indicator when the noble path is active. |
| QR encode | `qrcode` | Renders to a `<canvas>` element at error-correction level L. |
| QR decode | `html5-qrcode` | Used in `verify.html` for camera-based passport scanning. |
| Testing | Vitest + fast-check | Unit tests and property-based tests. Test environment: `happy-dom`. |

---

## Map Background Rule

The map background is a **plain `#f0ede8` CSS colour**. No base map or tile service of any kind. Allowed: overlays drawn locally from the cached Hansen and JRC tiles.

- There is no `TileLayer`, no raster base layer, no OpenStreetMap tiles, no satellite imagery, and no external tile server. This eliminates any dependency on tile-service accounts, usage policies, or caching.
- The permitted overlays are drawn to a canvas from the already-cached Hansen and JRC GeoTIFF buffers (JRC 2020 forest baseline, Hansen loss since 2021) plus the dashed coverage outline. They read the same cached buffers as `ForestScreener` (read-only) and need no network.

**Do not add a base layer.** This rule must not be overridden by any refactor or "improvement".

---

## Offline Rule

**The app must function with no network connection once tiles are cached.**

- All raster data (Hansen and JRC tiles) is downloaded once over Wi-Fi and stored in the browser Cache API.
- No external API calls are permitted during screening. The `ForestScreener` reads only from cached tile buffers. The map overlay likewise draws only from those cached buffers.
- The Service Worker intercepts tile requests and serves them from cache; it must not fall through to the network for tile fetches.
- If tiles are not cached, the app shows "Forest screening unavailable — please connect to Wi-Fi to download data" and blocks screening — it does not attempt a live fetch.

Requirements: 1.1, 1.2

---

## Secure-Context Rule

Web Crypto (`crypto.subtle`) and Service Workers require a **secure context** — either HTTPS or `localhost`.

### Hosting
The built app is hosted as static files on GitHub Pages for judging (demo data only, no backend, no user data). Public tunnels from a local machine stay prohibited. GitHub Pages serves HTTPS, so the secure-context requirement holds there. The Pages build uses base `/plot-passport/` (`vite.config.ts`; override with `VITE_BASE=/` for a root-served local build).

### Local development (desktop)
`localhost` is a secure context. The Vite dev server on `localhost` is sufficient for desktop development and testing.

### On-device testing (iPhone Safari)
iPhone testing requires a valid HTTPS certificate served from the local network. The mandated approach is **mkcert**:

1. `brew install mkcert nss` — install mkcert on the development machine.
2. `mkcert -install` — create and trust the local CA on the development machine.
3. `mkcert <LAN_IP>` — generate a certificate for the machine's LAN IP address (e.g. `192.168.1.42`).
4. Build the app (`npx vite build`) and serve `dist/` with the generated certificate.
5. Install the mkcert root CA on the iPhone: AirDrop `rootCA.pem` from the directory reported by `mkcert -CAROOT`, then trust it via **Settings → General → About → Certificate Trust Settings**.
6. After testing, remove the root CA from the iPhone: **Settings → General → VPN & Device Management → select certificate → Remove Certificate**. This step is mandatory.

**Public tunnels are not permitted.** Do not use ngrok, Cloudflare Tunnel, or any other service that exposes the local server to the internet. These are explicitly prohibited regardless of convenience.

Requirements: 1.1, 1.2, 2.6

---

## Requirements Coverage

| Requirement | Rule covered |
|---|---|
| 1.1 | Offline rule — tiles cached before field use; no external API during screening |
| 1.2 | Offline rule — no network connection required once tiles are cached |
| 2.6 | Secure-context rule — mkcert local HTTPS for iPhone; no public tunnels |
