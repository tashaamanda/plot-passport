# Implementation Plan: Plot Passport

## Overview

Implement Plot Passport as a static TypeScript SPA (Vite build, `index.html` + `verify.html`) that runs locally in a mobile browser. Build in foundation-first order: project scaffold and config → git init → steering files → canonical JSON → crypto adapter → tile pipeline → tile clipping → forest screener → timing and Whisp evidence → checkpoint → QR module → index.html UI → verifier + verify.html UI → property-based tests → evidence collection. All code is TypeScript; tests use Vitest + fast-check.

## Tasks

- [x] 1. Scaffold project structure and configuration
  - Initialise a Vite + TypeScript project. Configure `vite.config.ts` with two entry points: `index.html` and `verify.html`.
  - Install runtime dependencies: `leaflet`, `leaflet-draw`, `geotiff`, `@turf/kinks`, `@turf/boolean-intersects`, `@turf/bbox`, `@noble/ed25519`, `qrcode`, `html5-qrcode`.
  - Install dev dependencies: `vitest`, `fast-check`, `@types/leaflet`, `@types/qrcode`.
  - Create `src/config/datasets.ts` exporting the `DATASETS` constant with `hansen` (`version: "GFC-2024-v1.12"`, `localPath: "public/tiles/hansen_kintamani.tif"`, `cacheKey: "hansen-kintamani-GFC-2024-v1.12"`) and `jrc` (`version: "JRC/GFC2020/V4"`, `localPath: "public/tiles/jrc_kintamani.tif"`, `cacheKey: "jrc-kintamani-GFC2020-V4"`) entries.
  - Create `src/config/knownKeys.ts` exporting `KNOWN_KEYS: string[]` with one placeholder base64url entry; this will be replaced after the demo key is generated.
  - Create `public/tiles/` directory (placeholder). Create `scripts/clip-tiles.sh` with the GDAL `gdal_translate` commands to clip both source rasters to the Kintamani bbox (`ulx=114.8 uly=-8.0 lrx=115.6 lry=-8.5`), including the pinned Hansen source URL and a placeholder for the JRC source URL.
  - Create `src/test/` directory. Add `vitest.config.ts` configured to use `happy-dom` as the test environment.
  - _Requirements: 1.1, 2.6, 3.1_

- [x] 2. Initialise git repository
  - Run `git init` in the project root.
  - Create a `.gitignore` that ignores `node_modules/`, `dist/`, `*.pem`, and `*-key.pem` (TLS certificates and private keys must never be committed). The `.kiro/` directory must NOT be listed in `.gitignore` — the .kiro directory and all spec files must be tracked.
  - Stage all scaffolded files from task 1 and commit with message `"chore: initial scaffold"`.
  - _Requirements: 3.2, 3.5_

- [x] 3. Create steering files and agent hook
  - [x] 3.1 Create `.kiro/steering/product.md`
    - Document that Plot Passport is a Phase 1 hackathon SPA for offline plot capture, forest-loss screening, and signed passport creation.
    - State the demo-data-only rule: all plots are synthetic; always label cooperative data "Koperasi Kopi Demo Kintamani — demo data"; never store real farmer names or real plot identifiers.
    - Record the exact text of the four mandatory UI labels: `File_Integrity_Label` ("File integrity — unchanged since signed" only when the signature is valid; otherwise "File integrity — could not verify integrity"), `Satellite_Risk_Label` ("Satellite risk screening — pre-check only, not proof"), `EUDR_Compliance_Label` ("EUDR compliance — NOT claimed"), and `KnownKey_Label` ("Key provenance — known cooperative demo key" / "Key provenance — unknown signer").
    - State the rule: never claim EUDR compliance under any circumstances.
    - _Requirements: 1.7, 4.6, 8.2_

  - [x] 3.2 Create `.kiro/steering/tech.md`
    - Document the full stack: Vite + TypeScript SPA, Leaflet + Leaflet.draw (no base layer of any kind — plain `#f0ede8` background only), geotiff.js v2, Turf.js (`kinks`, `booleanIntersects`, `bbox`), Web Crypto / `@noble/ed25519` (`CryptoAdapter` with capability detection), `qrcode`, `html5-qrcode`, Vitest + fast-check.
    - State the offline rule: the app must function with no network connection once tiles are cached; no external API calls are permitted during screening.
    - State the secure-context rule: Web Crypto and Service Workers require HTTPS or `localhost`; phone testing uses mkcert local HTTPS for iPhone — no public tunnels (no ngrok, no Cloudflare Tunnel).
    - _Requirements: 1.1, 1.2, 2.6_

  - [x] 3.3 Create `.kiro/steering/data-rules.md`
    - Record that dataset versions are pinned in `src/config/datasets.ts`: Hansen GFC-2024-v1.12 (source tile `00N_110E`) and JRC GFC2020 V4.
    - State that both rasters must be pre-clipped to the Kintamani bbox (8.5°S–8.0°S, 114.8°E–115.6°E) via `scripts/clip-tiles.sh` before the tiles are committed.
    - State that the Whisp comparison uses 20 synthetic plots only; no real cadastral data may be used.
    - _Requirements: 2.6, 5.5_

  - [x] 3.4 Create `.kiro/hooks/vitest-on-save.json`
    - Create a valid hook JSON file at `.kiro/hooks/vitest-on-save.json` with the following structure: `version: "v1"`, a `hooks` array containing one hook with `name: "Run Vitest on src save"`, `trigger: "PostFileSave"`, `matcher: "src/"`, and `action: { "type": "command", "command": "npx vitest --run" }`.
    - _Requirements: 7.1_

- [x] 4. Implement CanonicalJSON module
  - [x] 4.1 Create `src/canonicalJSON.ts` implementing `canonicalise(obj: unknown): string`
    - Recursively sort all object keys in Unicode code-point order.
    - Strip all insignificant whitespace.
    - Return a deterministic UTF-8 string; throw on `undefined` or circular input.
    - Export `canonicalise` as the single named export.
    - _Requirements: 3.1, 3.2_

  - [x] 4.2 Write property tests for CanonicalJSON (Property 5)
    - **Property 5: Canonical JSON round-trip and determinism**
    - **Validates: Requirements 3.1, 3.2**
    - Use `arbitraryPlotPassportData()` from `src/test/arbitraries.ts` (stub out if not yet created).
    - Assert `canonicalise(data) === canonicalise(data)` and `deepEqual(data, JSON.parse(canonicalise(data)))`.
    - _Requirements: 3.1, 3.2_

- [x] 5. Implement CryptoAdapter and Signer
  - [x] 5.1 Create `src/crypto/adapter.ts` implementing the `CryptoAdapter` interface
    - Implement `detectCryptoBackend()`: attempt `crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])`; set `cryptoBackend = "subtle"` on success, `"noble"` on catch.
    - Implement the **Web Crypto path**: `generateKeyPair` via `crypto.subtle.generateKey`, `sign` via `crypto.subtle.sign`, `verify` via `crypto.subtle.verify`. Export the raw 32-byte public key with `exportKey("raw", publicKey)` and encode as base64url.
    - Implement the **Noble fallback path**: generate a 32-byte private key with `crypto.getRandomValues`; use `@noble/ed25519` for `sign` and `verify`.
    - Export `getCryptoAdapter(): Promise<CryptoAdapter>` which calls `detectCryptoBackend()` and returns the appropriate implementation.
    - _Requirements: 3.2, 3.5_

  - [x] 5.2 Create `src/signer.ts` implementing the `Signer` interface
    - Open (or create) an IndexedDB database `plot-passport-db` with two object stores: `keys` and `passports`.
    - On first call to `sign()`, check for an existing `"ed25519"` key in the `keys` store; if absent, generate one via `getCryptoAdapter().generateKeyPair()` and persist it.
    - In `sign(polygon, screening)`: build the `PlotPassport` object (all fields from the design, including `screening_area` with `loss_pixel_count`, `total_pixel_count`, `loss_area_fraction`; cooperative `"Koperasi Kopi Demo Kintamani — demo data"`; signer_label `"Koperasi Kopi Demo Kintamani — demo key"`), excluding `signature`; call `canonicalise()` on it; sign the UTF-8 bytes; base64url-encode the 64-byte signature; attach as `passport.signature`.
    - Persist the completed `PlotPassport` in the `passports` object store keyed by `id`.
    - Expose `getPublicKey(): Promise<string>`.
    - _Requirements: 3.1, 3.2, 3.4, 3.5_

  - [x] 5.3 Write property tests for Signer (Properties 2, 3, 7)
    - **Property 2: Sign-then-verify round trip**
    - **Validates: Requirements 3.2, 4.2, 7.2**
    - **Property 3: Passport structural completeness**
    - **Validates: Requirements 3.1, 2.6**
    - **Property 7: Passport persistence round trip**
    - **Validates: Requirements 3.4**
    - Add `arbitraryValidPolygon()`, `arbitraryScreeningResult()`, and `arbitraryValidPassport()` generators to `src/test/arbitraries.ts`.
    - _Requirements: 3.1, 3.2, 3.4_

- [x] 6. Checkpoint — core crypto passes tests
  - Ensure all tests pass for tasks 4 and 5. Run `npx vitest --run`. Ask the user if any test failures arise before continuing.

- [x] 7. Implement TileManager and Service Worker
  - [x] 7.1 Create `src/tileManager.ts` implementing the `TileManager` interface
    - Implement `loadTiles()`: for each tile in `DATASETS`, attempt `fetch(localPath)` and store the response in the Cache API under cache name `"plot-passport-tiles-v2"` using `cacheKey` as the entry key. Store version metadata (`{ version, cachedAt }`) in the `tile_meta` IndexedDB object store.
    - Implement `tilesReady(): Promise<boolean>`: open the cache and check that both `cacheKey` entries exist.
    - Implement `getTileBuffer(id)`: open the cache, fetch the entry, return `response.arrayBuffer()`.
    - Implement `getTileVersions()`: read both `tile_meta` entries from IndexedDB.
    - _Requirements: 1.1, 1.2, 2.5_

  - [x] 7.2 Create `public/sw.js` Service Worker
    - On `install`: call `loadTiles()` logic (or message the page to trigger it); skip waiting.
    - On `fetch`: intercept requests for `hansen_kintamani.tif` and `jrc_kintamani.tif`; serve from Cache API; fall through to network only if not cached.
    - Post a `"tiles-ready"` message to all clients once both tiles are confirmed in cache.
    - _Requirements: 1.1, 1.2_

- [x] 8. Resolve JRC URL and clip raster tiles
  - [x] 8.1 Resolve the exact JRC GFC2020 V4 download URL
    - Visit https://forobs.jrc.ec.europa.eu/GFC to find the direct download URL for the 10×10° GeoTIFF tile covering Kintamani (approximately the tile covering 10°S–0°, 110°E–120°E).
    - Confirm the URL requires no login or account. If it requires a login or API key, **STOP immediately** and report the blocker to the user before proceeding further.
    - Record the confirmed URL in `scripts/clip-tiles.sh` by replacing the `<JRC_TILE_URL>` placeholder.
    - _Requirements: 2.1, 2.6_

  - [x] 8.2 Install GDAL and clip both tiles
    - Install GDAL on macOS: `brew install gdal`.
    - Run `bash scripts/clip-tiles.sh` to clip both source rasters to the Kintamani bbox.
    - Verify the output files exist: `public/tiles/hansen_kintamani.tif` and `public/tiles/jrc_kintamani.tif`.
    - Record the actual source URLs, dataset version identifiers (`GFC-2024-v1.12`, `JRC/GFC2020/V4`), and clipped file sizes in kilobytes in a comment block at the top of `scripts/clip-tiles.sh`.
    - _Requirements: 2.1, 2.6_

  - [x] 8.3 Commit the clipped tiles
    - Stage and commit `public/tiles/hansen_kintamani.tif`, `public/tiles/jrc_kintamani.tif`, and the updated `scripts/clip-tiles.sh`.
    - Commit message: `"data: add pre-clipped Kintamani raster tiles"`.
    - _Requirements: 2.6_

- [x] 9. Implement ForestScreener
  - [x] 9.1 Create `src/forestScreener.ts` implementing the `ForestScreener` interface
    - Import `fromArrayBuffer` from `geotiff.js`.
    - In `screen(polygon)`: call `tileManager.tilesReady()`; if false, return `{ status: "unavailable", label: "Forest screening unavailable — please connect to Wi-Fi to download data", ... }`.
    - Load both tile buffers; parse with `fromArrayBuffer`; call `readRasters({ bbox, bbox_crs: 4326 })` with the polygon's bounding box.
    - For each pixel in the bounding box: compute the pixel's geographic rectangle from the raster's geotransform; check `turf.booleanIntersects(pixelRect, polygon)`; if true, increment `total_pixel_count`; apply `is_loss_pixel = (jrc_val === 1) && (hansen_val >= 21)`; if true, increment `loss_pixel_count`.
    - Compute `loss_area_fraction = total_pixel_count > 0 ? Math.round((loss_pixel_count / total_pixel_count) * 10000) / 10000 : 0`.
    - Return `ScreeningResult` with `status`, `label`, `datasets` (from `DATASETS` config), `loss_pixel_count`, `total_pixel_count`, `loss_area_fraction`, and `durationMs` (measured with `performance.now()`).
    - Export a standalone `classifyPixel(jrcVal: number, hansenVal: number): boolean` function (pure, no I/O) for use in property tests.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x] 9.2 Write property tests for ForestScreener (Property 6)
    - **Property 6: Forest loss pixel classification and area fraction**
    - **Validates: Requirements 2.1**
    - Use `fc.integer({ min: 0, max: 1 })` for `jrcVal` and `fc.integer({ min: 0, max: 24 })` for `hansenVal`; assert `classifyPixel(jrcVal, hansenVal) === (jrcVal === 1 && hansenVal >= 21)`.
    - Add `arbitrarySyntheticRasterScenario()` generator to `src/test/arbitraries.ts`; assert `loss_area_fraction` matches the formula rounded to 4 decimal places.
    - _Requirements: 2.1_

- [x] 10. Collect phone-speed evidence (timing-log.md)
  - [x] 10.1 Set up iPhone Safari testing via mkcert local HTTPS
    - Install mkcert on the development machine: `brew install mkcert nss` (macOS).
    - Run `mkcert -install` to create and trust the local CA on the development machine.
    - Find the machine's LAN IP (e.g. `192.168.1.42`).
    - Run `mkcert 192.168.1.42` to generate `192.168.1.42.pem` and `192.168.1.42-key.pem` in the current directory.
    - Build the app: `npx vite build`.
    - Start the local HTTPS dev server: `npx serve dist --ssl-cert 192.168.1.42.pem --ssl-key 192.168.1.42-key.pem --listen 8080`.
    - Run `mkcert -CAROOT` on the development machine to find the directory containing the root CA files. AirDrop the `rootCA.pem` file from that directory to the iPhone. On the iPhone, open the AirDropped file; iOS will prompt to install the profile via **Settings → General → VPN & Device Management → install certificate**. Trust the certificate: **Settings → General → About → Certificate Trust Settings → enable full trust for the mkcert root CA**.
    - Open `https://192.168.1.42:8080` in Safari on the iPhone.
    - _Requirements: 6.1, 6.2_

  - [x] 10.2 Run pre-check timing measurements and record results
    - Ensure both `hansen_kintamani.tif` and `jrc_kintamani.tif` are cached (tiles are ready indicator shown).
    - Turn off Wi-Fi on the iPhone (airplane mode or toggle Wi-Fi off) to confirm offline operation.
    - Draw a synthetic Kintamani polygon and save it five times, noting the time from Plot save to result display for each run. Use the `durationMs` value returned in the `ScreeningResult` for precision.
    - Create `evidence/timing-log.md` with: device model and OS version, `hansen_kintamani.tif` file size in KB, `jrc_kintamani.tif` file size in KB, and all five timing measurements in milliseconds. If any run exceeds 3000 ms, record the failed timings, the alternative data approach tested, and the timings for the alternative approach.
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

  - [x] 10.3 Remove mkcert root certificate from the iPhone after testing
    - **Security hygiene — this step is mandatory.** After all phone testing is complete, remove the mkcert root CA from the iPhone: **Settings → General → VPN & Device Management → select the mkcert certificate → Remove Certificate**.
    - Confirm the certificate no longer appears under VPN & Device Management.
    - Record in `evidence/timing-log.md` (or a note at the bottom) that the mkcert root certificate was removed from the test device on the date testing concluded.
    - _Requirements: 6.1_

- [x] 11. Collect Whisp validation evidence (whisp-comparison.md)
  - [x] 11.1 Generate 20 synthetic Kintamani plot geometries
    - Create `evidence/synthetic-plots.geojson` containing 20 fictional GeoJSON polygon features spread across the Kintamani bbox (~8.5°S–8.0°S, 114.8°E–115.6°E). Label each with a sequential UUID (`plot-001` through `plot-020`). Do **not** include any real farmer names or cadastral parcel numbers; label the file `"Koperasi Kopi Demo Kintamani — demo data"` in its top-level `name` property.
    - Distribute plots across areas of likely forest loss (south/west) and no-loss (cultivated upland) so the 20 plots produce a mix of results.
    - _Requirements: 5.1, 5.5_

  - [x] 11.2 Run the App screener on all 20 plots and record results
    - For each of the 20 plots, use the app (or a Node script calling `ForestScreener` directly) to obtain `screening_result`, `loss_area_fraction`, and the dataset versions used (`GFC-2024-v1.12`, `JRC/GFC2020/V4`).
    - _Requirements: 5.1, 5.6_

  - [x] 11.3 Run Whisp on all 20 plots and compare results
    - If Whisp can be run without an account, login, or API key: run it for each of the 20 plots and record its result and dataset versions.
    - If Whisp requires an account or API key: create `evidence/whisp-blocked.md` explaining the blocker; requirement 5 is then deferred rather than failed.
    - Create `evidence/whisp-comparison.md` with a table containing one row per plot and the columns: `plot_id`, `app_result`, `app_loss_area_fraction`, `whisp_result`, `whisp_loss_area_fraction`, `agree` (yes/no), `app_datasets_used`, `whisp_datasets_used`, `explanation`. Record the reason for any disagreement (dataset difference or App bug).
    - Confirm at least 18 of 20 rows have `agree = yes`.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.6_

- [x] 12. Checkpoint — forest screener validated; stop and report results before building UI
  - Present the contents of `evidence/timing-log.md` and `evidence/whisp-comparison.md` (or `evidence/whisp-blocked.md`) to the user. Summarise the five timing measurements and whether all runs are under 3000 ms, the number of Whisp agreements (out of 20), and any disagreements or blockers found.
  - **Wait for explicit user approval before continuing to the UI tasks.** Do not proceed to task 13 until the user confirms the forest screener results are acceptable.
  - Signed off by user (see `evidence/checkpoint-12-signoff.md`): warm-cache timings accepted; Whisp deferred (agreement not measured); cold offline launch unverified.

- [x] 13. Implement QRModule
  - [x] 13.1 Create `src/qrModule.ts` implementing the `QRModule` interface
    - Implement `tryRenderQR(passport, canvasEl)`: call `canonicalise(passport)` to get the JSON string; check `TextEncoder.encode(json).length > 2800`; if over limit, return `false`; otherwise call the `qrcode` npm package's canvas render method with error-correction level `L` and return `true`.
    - Implement `toJSON(passport)`: return `canonicalise(passport)`.
    - Implement `downloadJSON(passport)`: create a `Blob` with `application/json`, create a temporary `<a>` element, trigger `.click()`, revoke the object URL.
    - _Requirements: 3.3_

- [x] 14. Wire `index.html` UI
  - [x] 14.1 Create `src/mapModule.ts` implementing the `MapModule` interface
    - Initialise Leaflet on the given container; set the map's background CSS to `#f0ede8`; add **no** `TileLayer` or base layer of any kind.
    - Add a `Leaflet.draw` toolbar for polygon drawing. On polygon close (or "Close polygon" button click), emit the GeoJSON via `onPolygonChange`.
    - Inject a Leaflet `DivOverlay` with the text `"Koperasi Kopi Demo Kintamani — demo data"` as a fixed corner label.
    - Implement `getCurrentPolygon()`, `startDraw()`, `closePolygon()`, `reset()`.
    - _Requirements: 1.3, 1.4, 1.7_

  - [x] 14.2 Create `index.html` and `src/index.ts` (main UI controller)
    - Register `sw.js` on page load; listen for the `"tiles-ready"` message; enable the Draw button when tiles are ready.
    - On "Save plot" click: call `validatePolygon(polygon)` using `turf.kinks()`; if fewer than 3 vertices, show `"A plot must have at least 3 points"`; if self-intersecting, show `"Plot boundary must not cross itself"`; block save in both cases.
    - On valid save: call `forestScreener.screen(polygon)`; display the screening result and always render the `Satellite_Risk_Label` (`"Satellite risk screening — pre-check only, not proof"`) adjacent to the result.
    - On "Confirm & sign" click: call `signer.sign(polygon, screeningResult)`; call `qrModule.tryRenderQR(passport, canvas)`; if `false`, show the copyable JSON text, the "Download passport (.json)" button, and the note `"The passport JSON is too large to encode as a QR code."`.
    - Display all cooperative labels as `"Koperasi Kopi Demo Kintamani — demo data"`.
    - Show the `"Using software crypto fallback"` indicator in the app header when the noble backend is active.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.3, 2.4, 2.5, 3.2, 3.3_

- [x] 15. Checkpoint — full capture → screen → sign → QR flow works
  - Ensure all tests pass. Verify manually that the draw → screen → sign → QR flow functions in a local browser. Run `npx vitest --run`. Ask the user if anything is unclear before continuing.

- [x] 16. Implement Verifier and wire `verify.html` UI
  - [x] 16.1 Create `src/verifier.ts` implementing the `Verifier` interface
    - Import `KNOWN_KEYS` from `src/config/knownKeys.ts`.
    - In `verify(json)`:
      1. Parse JSON; on failure return `{ valid: false, errorMessage: "Could not parse passport — please check the input", ... }`.
      2. Check all required fields are present; on failure return `{ valid: false, errorMessage: "Passport record is incomplete — missing required fields", ... }`.
      3. Base64url-decode `public_key` (32 bytes) and `signature` (64 bytes).
      4. Reconstruct the signed payload: build passport object without `signature`, call `canonicalise()`, encode as UTF-8 `Uint8Array`.
      5. Verify via `getCryptoAdapter().verify(publicKeyBytes, signatureBytes, payload)`.
      6. Set `knownKeyResult = KNOWN_KEYS.includes(passport.public_key)`.
      7. Return `VerificationResult`.
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

  - [x] 16.2 Create `verify.html` and `src/verify.ts` (verifier UI controller)
    - Accept a `PlotPassport` via: (a) QR camera scan using `html5-qrcode`; (b) paste into a `<textarea>`; (c) `<input type="file" accept=".json">` file upload.
    - On submission, call `verifier.verify(json)`.
    - **Always** display all four label elements as distinct, separately labelled UI elements regardless of verification outcome or error state:
      - `File_Integrity_Label`: `"File integrity — unchanged since signed"` only when valid; otherwise `"File integrity — could not verify integrity"`
      - `Satellite_Risk_Label`: `"Satellite risk screening — pre-check only, not proof"`
      - `EUDR_Compliance_Label`: `"EUDR compliance — NOT claimed"`
      - `KnownKey_Label`: `"Key provenance — known cooperative demo key"` (if `knownKeyResult === true`) or `"Key provenance — unknown signer"` (if `knownKeyResult === false`)
    - **Always** render the disclaimer `"A valid signature confirms the file has not changed. It does not prove the land data or forest screening result are true."` unconditionally below the result, never hidden.
    - When `valid === true`: show `"Signature valid — file unchanged since signed"` with `File_Integrity_Label`.
    - When `valid === false`: show `"Signature invalid — this record may have been altered"` with `File_Integrity_Label` ("could not verify integrity"). Unreadable input: headline `"Couldn't read passport"`.
    - Display the `signer_label` and full `public_key` from the passport alongside the result.
    - Never display text claiming or implying EUDR compliance.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 8.1, 8.2, 8.3_

  - [x] 16.3 Write property tests for Verifier (Properties 1, 8)
    - **Property 1: Tampered passport fails verification**
    - **Validates: Requirements 4.2, 7.3, 7.4**
    - **Property 8: Known-key check correctness**
    - **Validates: Requirements 4.2, 4.8**
    - Add `arbitraryMutation()` generator to `src/test/arbitraries.ts` (mutates one non-signature field: a coordinate, screening_result, timestamp, cooperative, or signer_label).
    - For Property 8: test both `useKnownKey = true` (sign with demo key, check `knownKeyResult === true`) and `useKnownKey = false` (sign with a fresh key not in `KNOWN_KEYS`, check `knownKeyResult === false`).
    - _Requirements: 4.2, 4.8, 7.3, 7.4_

- [x] 16A. Fix offline app-shell caching and misleading screening error
  - Extend `public/sw.js` to precache the app shell (`index.html`, `verify.html`, built JS/CSS assets) and all lazily loaded geotiff decoder chunks (e.g. `deflate-*.js` / pako) so a cold offline launch works without an online screening warm-up. Tile fetches must still be served from cache only (no network fallthrough for tiles, per tech.md Offline Rule). Bump the cache version.
  - In `src/index.ts`, only show "Forest screening unavailable — please connect to Wi-Fi to download data" when tiles are genuinely not cached (`tilesReady()` false / status `unavailable`). For any other exception during screening, show a distinct error message (e.g. "Screening failed — please reload the app") and log the error.
  - Add/adjust unit tests for the error-message branching.
  - Manual test: open the app online once to cache it, close it fully, turn on airplane mode, reopen and screen a plot without any online screening warm-up. Record the result (pass/fail, durationMs) in `evidence/timing-log.md` under a "Cold offline launch" section.
  - Do this after task 16 (signing and verification) works and before recording the demo.
  - _Requirements: 1.1, 1.2, 2.5_

- [x] 17. Write end-to-end smoke test and polygon validation property tests
  - [x] 17.1 Write end-to-end integration test (Requirements 7.1–7.3)
    - In `src/test/e2e.test.ts`: create a synthetic Kintamani polygon; run `ForestScreener` with mock tile data returning a known `ScreeningResult` (including `loss_pixel_count`, `total_pixel_count`, `loss_area_fraction`); call `Signer.sign()`; call `Verifier.verify()` and assert `valid === true`; mutate one coordinate; call `Verifier.verify()` again and assert `valid === false`.
    - Use real Web Crypto (Node ≥ 20) or mock `crypto.subtle` where unavailable.
    - _Requirements: 7.1, 7.2, 7.3_

  - [x] 17.2 Write property tests for polygon validation (Property 4)
    - **Property 4: Valid polygons accepted, invalid polygons rejected**
    - **Validates: Requirements 1.5, 1.6, 7.5**
    - Add `arbitraryValidPolygon()` and `arbitraryInvalidPolygon()` generators to `src/test/arbitraries.ts` (covering < 3 vertices and self-intersecting cases).
    - Use `validatePolygon()` extracted from `MapModule` as a pure function.
    - _Requirements: 1.5, 1.6, 7.5_

- [x] 18. Checkpoint — all tests pass end to end
  - Run `npx vitest --run`. Confirm the full test suite passes (unit, property, and integration tests). Ask the user if any failures arise before proceeding to the final checkpoint.

- [-] 19. Final checkpoint — complete and ready for submission
  - Run `npx vitest --run`; confirm all tests pass.
  - Confirm `evidence/whisp-comparison.md` (or `evidence/whisp-blocked.md`) and `evidence/timing-log.md` are present and complete.
  - Confirm `evidence/timing-log.md` notes that the mkcert root certificate was removed from the test device.
  - Confirm `knownKeys.ts` has been updated with the actual generated demo public key.
  - Confirm `scripts/clip-tiles.sh` has the actual JRC source URL filled in and both `public/tiles/*.tif` files are committed.
  - Ask the user if there are any remaining questions before the submission deadline.

## Notes

- Each task references specific requirements for traceability.
- Checkpoints (tasks 6, 15, 18, 19) validate incremental progress. Task 12 is a mid-build checkpoint that requires explicit user sign-off on forest screener results before the UI tasks begin.
- Property tests validate universal correctness properties; unit tests validate specific examples and edge cases. Both are defined in the design's Testing Strategy section. All property-based tests are required.
- Phone testing uses **iPhone Safari via mkcert local HTTPS** (not Chrome USB port-forwarding). Task 10.3 (remove mkcert root CA) is a mandatory security hygiene step.
- The `KNOWN_KEYS` list in `src/config/knownKeys.ts` must be updated with the real generated public key before the app is distributed or submitted.
- The `JRC_SRC` placeholder in `scripts/clip-tiles.sh` must be resolved from the JRC GFC2020 distribution page before the tile-clipping script is run (task 8.1). If the URL requires a login or API key, stop and report to the user immediately.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3.1", "3.2", "3.3", "3.4"] },
    { "id": 3, "tasks": ["4.1", "5.1", "8.1"] },
    { "id": 4, "tasks": ["4.2", "5.2", "8.2"] },
    { "id": 5, "tasks": ["5.3", "7.1", "8.3"] },
    { "id": 6, "tasks": ["7.2"] },
    { "id": 7, "tasks": ["6"] },
    { "id": 8, "tasks": ["9.1"] },
    { "id": 9, "tasks": ["9.2"] },
    { "id": 10, "tasks": ["10.1"] },
    { "id": 11, "tasks": ["10.2"] },
    { "id": 12, "tasks": ["10.3", "11.1"] },
    { "id": 13, "tasks": ["11.2"] },
    { "id": 14, "tasks": ["11.3"] },
    { "id": 15, "tasks": ["12"] },
    { "id": 16, "tasks": ["13.1"] },
    { "id": 17, "tasks": ["14.1"] },
    { "id": 18, "tasks": ["14.2"] },
    { "id": 19, "tasks": ["15"] },
    { "id": 20, "tasks": ["16.1"] },
    { "id": 21, "tasks": ["16.2"] },
    { "id": 22, "tasks": ["16.3", "17.1"] },
    { "id": 23, "tasks": ["16A"] },
    { "id": 24, "tasks": ["17.2"] },
    { "id": 25, "tasks": ["18"] },
    { "id": 26, "tasks": ["19"] }
  ]
}
```
