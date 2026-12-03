# Design Document: Plot Passport

## Overview

Plot Passport is a single-page web application (SPA) that runs locally in a mobile browser — no server, no paid services, no accounts. A field officer of a coffee cooperative draws a farm plot polygon on a map, the app screens the polygon against two cached satellite forest-loss datasets (JRC GFC 2020 and Hansen GFW v1.12), and then produces a cryptographically signed JSON "passport" that a buyer can verify has not been tampered with. All data is fictional and labelled "Koperasi Kopi Demo Kintamani — demo data".

The app is delivered as a static HTML/JS bundle, served from `localhost` via a local HTTP server (e.g. `npx serve dist`) during development and hosted as static files on GitHub Pages (sub-path `/plot-passport/`) for judging. Two HTML pages are included: `index.html` (capture → screen → sign → QR) and `verify.html` (signature verification). Both pages must function with no network connection once the initial tile cache has been populated.

### Technology choices

| Concern | Choice | Rationale |
|---|---|---|
| Map rendering | [Leaflet.js](https://leafletjs.com/) + [Leaflet.draw](https://github.com/Leaflet/Leaflet.draw) | Lightweight (~39 KB gzip), no API key, solid touch support, familiar OSM-heritage |
| Map style (offline) | Plain CSS colour `#f0ede8` background only — no base map or tile service of any kind (overlays drawn locally from the cached Hansen/JRC tiles are allowed) | No raster, no vector, no external tile source; works fully offline with zero caching |
| Raster tile reading | [geotiff.js](https://github.com/geotiffjs/geotiff.js) v2 | Pure-JS GeoTIFF parser usable in browser and Node; reads raw pixel arrays; no server needed |
| Offline tile storage | Cache API (Service Worker) for GeoTIFF files; IndexedDB for key-value metadata | Cache API handles large binary files naturally; IndexedDB for key material and passport records |
| Cryptographic signing | Web Crypto API — `Ed25519` via `crypto.subtle` (primary) | Native browser API, no dependency, non-extractable private key stored in IndexedDB via `CryptoKey` serialisation |
| Crypto fallback | [@noble/ed25519](https://github.com/paulmillr/noble-ed25519) | Pure-JS Ed25519 implementation; used when `crypto.subtle.Ed25519` is unavailable (older Chrome/Safari, non-HTTPS dev context) |
| QR code generation | [qrcode](https://www.npmjs.com/package/qrcode) (npm) | Widely used, supports canvas and SVG output, handles up to ~2.9 KB at error-correction level L |
| QR code scanning | [html5-qrcode](https://github.com/mebjas/html5-qrcode) | Camera-based scan for the verifier page, no login, MIT licence |
| Property-based tests | [fast-check](https://fast-check.dev/) | The standard PBT library for JavaScript/TypeScript |
| Unit / integration tests | [Vitest](https://vitest.dev/) | Fast, ESM-native, compatible with fast-check |
| Polygon validation | [Turf.js](https://turfjs.org/) — `kinks()` for self-intersection | Small modular functions; usable in browser and test runner |
| Canonical JSON | Custom deterministic serialiser (sorted keys, no whitespace) | No dependency; straightforward to verify independently |

---

## Architecture

The app has two runtime pages and a background Service Worker.

```mermaid
graph TD
    SW["Service Worker\n(sw.js)"]
    CacheAPI["Cache API\n(GeoTIFF tiles)"]
    IDB["IndexedDB\n(Ed25519 keys, passports)"]

    subgraph index_html["index.html — Field Officer"]
        Map["MapModule\n(Leaflet + draw)"]
        FS["ForestScreener\n(geotiff.js)"]
        Signer["Signer\n(Web Crypto Ed25519 / noble fallback)"]
        QR["QRModule\n(qrcode)"]
    end

    subgraph verify_html["verify.html — Buyer / Auditor"]
        QRScan["QRScanner\n(html5-qrcode)"]
        Verifier["Verifier\n(Web Crypto Ed25519 / noble fallback)"]
        Labels["LabelDisplay\n(4 distinct labels)"]
    end

    SW <-->|fetch intercept| CacheAPI
    Map -->|GeoJSON polygon| FS
    FS <-->|read raster| CacheAPI
    FS -->|ScreeningResult| Signer
    Signer <-->|store / load key| IDB
    Signer -->|PlotPassport JSON| QR
    Signer -->|store passport| IDB

    QRScan -->|JSON string| Verifier
    Verifier -->|display| Labels
```

### Startup sequence

```mermaid
sequenceDiagram
    participant Browser
    participant SW as Service Worker
    participant Cache as Cache API
    participant Disk as Local Files (public/tiles/)

    Browser->>SW: register sw.js
    SW->>Disk: fetch hansen_kintamani.tif (pre-clipped, bundled)
    SW->>Disk: fetch jrc_kintamani.tif (pre-clipped, bundled)
    Disk-->>SW: GeoTIFF binary
    SW->>Cache: store tile
    SW-->>Browser: "tiles ready" message
    Browser->>Browser: enable Draw button
```

After initial caching, all fetches for the two GeoTIFF files are served from the Cache API (offline-first).

---

## Components and Interfaces

### 1. MapModule

**Responsibilities:** Render the map, manage polygon draw/edit, and emit validated GeoJSON to downstream modules.

**Interface:**

```typescript
interface MapModule {
  /** Initialise Leaflet map in given container. No base layer of any kind. */
  init(containerId: string): void;

  /** Enable polygon draw mode. */
  startDraw(): void;

  /** Programmatically close the polygon (connects last vertex to first). */
  closePolygon(): void;

  /** Returns the current polygon or null if fewer than 3 vertices. */
  getCurrentPolygon(): GeoJSONPolygon | null;

  /** Subscribe to polygon change events (vertex add, move, delete). */
  onPolygonChange(callback: (polygon: GeoJSONPolygon | null) => void): void;

  /** Clear all drawn features. */
  reset(): void;
}
```

**Polygon validation rules** (checked before save, not during draw):
- Minimum 3 vertices: if fewer, display "A plot must have at least 3 points" and block save.
- No self-intersection: checked via `turf.kinks(polygon)`; if any kinks exist, display "Plot boundary must not cross itself" and block save.

**Map style:** Leaflet is initialised with no `TileLayer` and no vector base layer. A plain `#f0ede8` background CSS colour on the map container is the only visual base — no raster tiles, no vector tiles, no external tile source of any kind. The only additions are overlays drawn locally to a canvas from the cached Hansen and JRC tiles (JRC 2020 forest, loss since 2021, dashed coverage outline) at zoom >= 14. All cooperative labels are injected via a Leaflet `DivOverlay` using the string "Koperasi Kopi Demo Kintamani — demo data".

### 2. TileManager

**Responsibilities:** Serve the two pre-clipped GeoTIFF tiles needed for forest screening from the local bundle. Notify the UI of cache status.

```typescript
interface TileSpec {
  id: "hansen" | "jrc";
  localPath: string;   // path within public/tiles/, e.g. "public/tiles/hansen_kintamani.tif"
  version: string;     // e.g. "GFC-2024-v1.12" or "JRC/GFC2020/V4"
  cacheKey: string;    // Cache API key
}

interface TileManager {
  /** Load and cache both pre-clipped tiles from the local bundle. */
  loadTiles(): Promise<void>;

  /** Returns true if both tiles are in Cache API. */
  tilesReady(): Promise<boolean>;

  /** Open cached tile as an ArrayBuffer for geotiff.js. */
  getTileBuffer(id: "hansen" | "jrc"): Promise<ArrayBuffer>;

  /** Metadata about cached tile versions (stored in IndexedDB). */
  getTileVersions(): Promise<Record<string, string>>;
}
```

#### Tile Pre-processing

Both rasters **must** be pre-clipped to the Kintamani bounding box before they are committed to the repository. No large remote GeoTIFFs are fetched at runtime. The clipped files are committed to `public/tiles/` and served as static assets.

**Kintamani bounding box:** approximately 8.5°S–8.0°S, 114.8°E–115.6°E (i.e. `ulx=114.8 uly=-8.0 lrx=115.6 lry=-8.5` in GDAL convention).

**Source tile for Hansen:** `Hansen_GFC-2024-v1.12_lossyear_00N_110E.tif`  
(Tile `00N_110E` covers 0°–10°S, 110°E–120°E; Kintamani at ~8°S 115°E falls within this tile.)

**Source URL:**
```
https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.12/Hansen_GFC-2024-v1.12_lossyear_00N_110E.tif
```

**Output filenames:**
- `public/tiles/hansen_kintamani.tif` — clipped Hansen lossyear tile
- `public/tiles/jrc_kintamani.tif` — clipped JRC GFC2020 V4 tile

**Clip script:** `scripts/clip-tiles.sh` — committed to the repository, reproducible, with pinned source URLs and exact bbox. Example content:

```bash
#!/usr/bin/env bash
# scripts/clip-tiles.sh
# Pre-clips Hansen GFC-2024-v1.12 and JRC GFC2020 V4 to Kintamani bbox.
# Requires GDAL (gdal_translate). Run once before committing tiles.

BBOX="-projwin 114.8 -8.0 115.6 -8.5 -projwin_srs EPSG:4326"

# Hansen lossyear
HANSEN_SRC="https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.12/Hansen_GFC-2024-v1.12_lossyear_00N_110E.tif"
gdal_translate $BBOX \
  -of GTiff \
  /vsicurl/$HANSEN_SRC \
  public/tiles/hansen_kintamani.tif

# JRC GFC2020 V4 — resolve exact URL from https://forobs.jrc.ec.europa.eu/GFC
# and substitute below before running
JRC_SRC="<JRC_TILE_URL>"
gdal_translate $BBOX \
  -of GTiff \
  /vsicurl/$JRC_SRC \
  public/tiles/jrc_kintamani.tif
```

**Dataset version identifiers** are stored in `src/config/datasets.ts` and embedded in every `PlotPassport` under `screening_datasets`. The filenames (`hansen_kintamani.tif`, `jrc_kintamani.tif`) retain the version via the config constant, not the filename alone.

```typescript
// src/config/datasets.ts
export const DATASETS = {
  hansen: {
    version: "GFC-2024-v1.12",
    localPath: "public/tiles/hansen_kintamani.tif",
    cacheKey: "hansen-kintamani-GFC-2024-v1.12",
  },
  jrc: {
    version: "JRC/GFC2020/V4",
    localPath: "public/tiles/jrc_kintamani.tif",
    cacheKey: "jrc-kintamani-GFC2020-V4",
  },
} as const;
```

### 3. ForestScreener

**Responsibilities:** Determine whether a given polygon overlaps any pixel that is simultaneously forest in the JRC 2020 baseline AND has a Hansen loss year ≥ 21 (year-of-loss encoding: values 1–24 represent 2001–2024; value 21 = 2021). Return pixel counts and area fraction.

```typescript
type ScreeningResult = {
  status: "no_loss" | "loss_detected" | "unavailable";
  /** Human-readable label shown in the UI. */
  label: string;
  /** Dataset versions used, written to PlotPassport. */
  datasets: {
    hansen: string;   // e.g. "GFC-2024-v1.12"
    jrc: string;      // e.g. "JRC/GFC2020/V4"
  };
  /** Number of pixels classified as post-2020 loss pixels that intersect the polygon. */
  loss_pixel_count: number;
  /** Total number of pixels whose footprint intersects the polygon. */
  total_pixel_count: number;
  /**
   * loss_pixel_count / total_pixel_count, rounded to 4 decimal places.
   * 0 if total_pixel_count === 0.
   */
  loss_area_fraction: number;
  /** Milliseconds elapsed for the computation. */
  durationMs: number;
};

interface ForestScreener {
  screen(polygon: GeoJSONPolygon): Promise<ScreeningResult>;
}
```

**Algorithm:**

1. Load both pre-clipped GeoTIFFs from the local bundle via `geotiff.js` `fromArrayBuffer()`.
2. Compute the bounding box of the polygon in geographic coordinates (WGS-84).
3. Use `geotiff.js` `readRasters({ bbox, bbox_crs: 4326 })` to read only the pixels within the bounding box for both rasters.
4. For each pixel position `(i, j)` in the bounding box:
   - Compute the pixel's geographic footprint rectangle (the axis-aligned bounding box of the pixel, determined from the raster's geotransform).
   - A pixel **intersects** the polygon if any part of that pixel's bounding rectangle overlaps the polygon, checked using `turf.booleanIntersects(pixelRect, polygon)`.
   - If the pixel footprint intersects the polygon, increment `total_pixel_count`.
   - `jrc_val = jrcRaster[i][j]` — value 1 = forest in 2020.
   - `hansen_val = hansenRaster[i][j]` — values 21–24 = loss year 2021–2024.
   - `is_loss_pixel = (jrc_val === 1) && (hansen_val >= 21)`.
   - If `is_loss_pixel` is true, increment `loss_pixel_count`.
5. Compute `loss_area_fraction = total_pixel_count > 0 ? Math.round((loss_pixel_count / total_pixel_count) * 10000) / 10000 : 0`.
6. If `loss_pixel_count > 0`, return `status: "loss_detected"`. Otherwise, `status: "no_loss"`.
7. Timing is measured with `performance.now()` around steps 3–5.

**Performance target:** Under 3 000 ms on a mid-range mobile device (the per-band bounding-box read of a small farm polygon over the pre-clipped tile is typically a few thousand pixels; this should complete well inside the target).

### 4. Signer

**Responsibilities:** Generate and persist an Ed25519 key pair; produce a Canonical_JSON payload; sign it; return a `PlotPassport`. Uses `crypto.subtle` when available, with a silent fallback to `@noble/ed25519`.

#### Ed25519 Capability Detection

At startup the Signer executes the following capability check:

```typescript
let cryptoBackend: "subtle" | "noble";

async function detectCryptoBackend(): Promise<void> {
  try {
    await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
    cryptoBackend = "subtle";
  } catch {
    cryptoBackend = "noble";
  }
}
```

All subsequent sign and verify calls are routed through a thin adapter:

```typescript
interface CryptoAdapter {
  generateKeyPair(): Promise<{ privateKey: CryptoKeyOrBytes; publicKeyB64: string }>;
  sign(privateKey: CryptoKeyOrBytes, payload: Uint8Array): Promise<Uint8Array>;
  verify(publicKeyBytes: Uint8Array, signature: Uint8Array, payload: Uint8Array): Promise<boolean>;
}
```

- **Web Crypto path (`cryptoBackend === "subtle"`):** Uses `crypto.subtle.generateKey`, `crypto.subtle.sign`, `crypto.subtle.verify`. The private key is a non-extractable `CryptoKey` stored directly in IndexedDB via the structured-clone algorithm.
- **Noble fallback path (`cryptoBackend === "noble"`):** Uses `@noble/ed25519`. The private key is a 32-byte `Uint8Array` stored in IndexedDB as raw bytes. **Demo-only caveat:** storing raw private key bytes in IndexedDB without encryption is acceptable only because this is a demo app with no real assets at stake. A production implementation would derive a wrapping key from a user credential before storing.

The key representation, signature bytes, and `PlotPassport` JSON format are **identical** regardless of which backend is used. The fallback is transparent to the rest of the app.

Both backends produce and verify 64-byte Ed25519 signatures over the same canonical payload.

A small UI indicator "Using software crypto fallback" may be shown in the app header when the noble path is active, but signing is **not** blocked.

```typescript
interface PlotPassport {
  id: string;                    // UUIDv4
  geometry: GeoJSONPolygon;
  screening_result: "no_loss" | "loss_detected" | "unavailable";
  screening_label: string;       // human-readable
  screening_datasets: {
    hansen: string;
    jrc: string;
  };
  screening_area: {
    loss_pixel_count: number;
    total_pixel_count: number;
    loss_area_fraction: number;
  };
  timestamp: string;             // ISO 8601 UTC, e.g. "2026-11-15T08:23:00Z"
  cooperative: string;           // "Koperasi Kopi Demo Kintamani — demo data"
  signer_label: string;          // "Koperasi Kopi Demo Kintamani — demo key"
  public_key: string;            // base64url-encoded raw 32 bytes
  signature: string;             // base64url-encoded 64-byte Ed25519 signature
}

interface Signer {
  /** Generates key pair if not present, then signs and stores. */
  sign(
    polygon: GeoJSONPolygon,
    screening: ScreeningResult
  ): Promise<PlotPassport>;

  /** Returns the stored public key (base64url). */
  getPublicKey(): Promise<string>;
}
```

**Canonical JSON serialisation:**

1. Build the passport object without the `signature` field.
2. Serialise with `JSON.stringify(obj, sortedReplacer)` where `sortedReplacer` recursively sorts object keys alphabetically and strips all insignificant whitespace.
3. Encode the resulting UTF-8 string as a `Uint8Array` for signing.
4. Sign via the active `CryptoAdapter`.
5. Base64url-encode the 64-byte signature and add it as `signature`.

**Key storage:**

- **Web Crypto path:** `crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign"])` — private key is non-extractable. The `CryptoKey` object is stored directly in IndexedDB (browsers serialise `CryptoKey` via the structured-clone algorithm). The raw public key bytes are exported with `crypto.subtle.exportKey("raw", publicKey)` and stored as a base64url string alongside the `CryptoKey`.
- **Noble fallback path:** A cryptographically random 32-byte private key is generated with `crypto.getRandomValues`. The private key `Uint8Array` and the base64url public key string are stored in the same IndexedDB object store under the `"ed25519"` key.

**Passport storage:**

Each `PlotPassport` is stored in an IndexedDB object store keyed by `id` (UUID). The app lists all passports for a "My Passports" screen.

### 5. QRModule

**Responsibilities:** Attempt to encode a `PlotPassport` as a QR code; fall back to text + download if too large.

```typescript
interface QRModule {
  /** Renders QR to a canvas element, or null if payload too large. */
  tryRenderQR(passport: PlotPassport, canvasEl: HTMLCanvasElement): boolean;

  /** Returns the canonical JSON string for display/download fallback. */
  toJSON(passport: PlotPassport): string;

  /** Triggers a file download of passport JSON. */
  downloadJSON(passport: PlotPassport): void;
}
```

**Capacity decision:** The QR library is asked to encode the full canonical JSON (including signature). QR Version 40, error-correction L, holds up to 2 953 bytes of binary data. A typical `PlotPassport` for a 4-vertex polygon is approximately 700–900 bytes. For polygons with many vertices the payload grows; above ~2 800 bytes the QR generation is skipped. The threshold check uses `TextEncoder.encode(json).length > 2800`.

### 6. Verifier

**Responsibilities:** Accept a `PlotPassport` via QR scan, text paste, or JSON file upload; re-derive the canonical payload; verify the Ed25519 signature; check whether the public key is in the `knownKeys` list; display results with all four required labels.

```typescript
type VerificationResult = {
  valid: boolean;
  passport: PlotPassport | null;
  errorMessage: string | null;
  /** true if passport.public_key is found in the knownKeys list */
  knownKeyResult: boolean | null;
};

interface Verifier {
  /** List of base64url-encoded public keys representing known demo cooperative keys. */
  knownKeys: string[];

  verify(json: string): Promise<VerificationResult>;
}
```

**Known cooperative keys list (`knownKeys`):**

`verify.html` includes a hardcoded array of base64url-encoded public keys representing known demo cooperative keys. For Phase 1 this list contains exactly one entry: the Ed25519 public key generated by the app's own Signer (the "demo key"). The list is pinned at build time in `src/config/knownKeys.ts`:

```typescript
// src/config/knownKeys.ts
export const KNOWN_KEYS: string[] = [
  // Phase 1 demo key — replace with the actual generated public key before distribution
  "<base64url-encoded-demo-public-key>",
];
```

After signature verification, the Verifier checks whether `passport.public_key` is present in `knownKeys` and sets `knownKeyResult` accordingly.

**Verification algorithm:**

1. Parse the JSON string into a `PlotPassport` object.
2. Extract and base64url-decode `public_key` (32 bytes) and `signature` (64 bytes).
3. Reconstruct the signed payload: build the passport object without the `signature` field and serialise using the same `sortedReplacer` function as the Signer.
4. Verify the signature via the active `CryptoAdapter` (Web Crypto or noble, same detection logic as the Signer).
5. Check whether `passport.public_key` is in `knownKeys`; set `knownKeyResult`.
6. Display result with all four labels regardless of outcome.

**Four mandatory labels** (always shown together on the verify page):

| Label constant | Exact UI text |
|---|---|
| `File_Integrity_Label` | "File integrity — unchanged since signed" (ONLY when `valid === true`); otherwise "File integrity — could not verify integrity" (invalid signature, unreadable input, or before any input) |
| `Satellite_Risk_Label` | "Satellite risk screening — pre-check only, not proof" |
| `EUDR_Compliance_Label` | "EUDR compliance — NOT claimed" |
| `KnownKey_Label` | When the signature is valid: "Key provenance — known cooperative demo key" (if `knownKeyResult === true`) or "Key provenance — unknown signer" (if `knownKeyResult === false`). When the signature is invalid: "Key provenance — not established, signature invalid". For unreadable input or before any input: "Key provenance — unknown signer". |

Verify page layout (Task 19 UX pass): the result is shown above the import panel with the headline "Signature valid — file unchanged since signed", "Signature invalid — this record may have been altered", or "Couldn't read passport"; labels are grouped as "About the file" (File_Integrity_Label, KnownKey_Label) and "About the land" (Satellite_Risk_Label, EUDR_Compliance_Label), each still a separate element. For an invalid record the claimed signer, key match and screening result are not shown as trusted; raw JSON, signer label and public key sit under a collapsed "Technical details" section, labelled unverified when invalid. Unreadable input shows no claimed data. The four labels are displayed as visually distinct, separately labelled UI elements and are never merged. The disclaimer "A valid signature confirms the file has not changed. It does not prove the land data or forest screening result are true." is rendered unconditionally below the result.

### 7. CanonicalJSON

A standalone utility module shared by Signer and Verifier:

```typescript
function canonicalise(obj: unknown): string;
```

Sorts all object keys recursively in Unicode code-point order, removes all whitespace outside string values, and returns a deterministic UTF-8 string. This module is the single source of truth for both signing and verification.

---

## Data Models

### GeoJSON Polygon (input)

The standard GeoJSON representation. Coordinates are WGS-84 `[longitude, latitude]` pairs. The polygon ring must be closed (last coordinate equals first).

```json
{
  "type": "Polygon",
  "coordinates": [
    [
      [115.1234, -8.4321],
      [115.1256, -8.4310],
      [115.1248, -8.4290],
      [115.1234, -8.4321]
    ]
  ]
}
```

### PlotPassport (stored + transmitted)

```json
{
  "cooperative": "Koperasi Kopi Demo Kintamani — demo data",
  "geometry": { "type": "Polygon", "coordinates": [[...]] },
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "public_key": "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo",
  "screening_area": {
    "loss_area_fraction": 0.0312,
    "loss_pixel_count": 14,
    "total_pixel_count": 449
  },
  "screening_datasets": {
    "hansen": "GFC-2024-v1.12",
    "jrc": "JRC/GFC2020/V4"
  },
  "screening_label": "No recent forest loss detected",
  "screening_result": "no_loss",
  "signature": "...(base64url 64 bytes)...",
  "signer_label": "Koperasi Kopi Demo Kintamani — demo key",
  "timestamp": "2026-11-15T08:23:00.000Z"
}
```

Keys are sorted alphabetically in the canonical form used for signing and verification.

### IndexedDB schema

| Object store | Key | Value |
|---|---|---|
| `keys` | `"ed25519"` | Web Crypto path: `{ privateKey: CryptoKey, publicKeyB64: string }` / Noble path: `{ privateKeyBytes: Uint8Array, publicKeyB64: string }` |
| `passports` | passport `id` (UUID) | Full `PlotPassport` object |
| `tile_meta` | `"hansen"` / `"jrc"` | `{ version: string, cachedAt: string }` |

### Cache API

| Cache name | Entries |
|---|---|
| `plot-passport-tiles-v2` | `public/tiles/hansen_kintamani.tif`, `public/tiles/jrc_kintamani.tif` (keyed by local path) |

### Known Keys config (`src/config/knownKeys.ts`)

| Export | Type | Content |
|---|---|---|
| `KNOWN_KEYS` | `string[]` | Array of base64url-encoded Ed25519 public keys for known demo cooperative signers (Phase 1: one entry) |

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Tampered passport fails verification

*For any* `PlotPassport` produced by the Signer, mutating any single field (any coordinate value, screening result, timestamp, cooperative label, signer label, or public key) before passing the result to the Verifier SHALL cause `verify()` to return `valid: false`.

**Validates: Requirements 4.2, 7.3, 7.4**

### Property 2: Sign-then-verify round trip

*For any* valid `GeoJSONPolygon` and any `ScreeningResult`, signing with `Signer.sign()` and immediately verifying the resulting `PlotPassport` with `Verifier.verify()` SHALL return `valid: true`.

**Validates: Requirements 3.2, 4.2, 7.2**

### Property 3: Passport structural completeness

*For any* valid polygon and screening result, the `PlotPassport` produced by `Signer.sign()` SHALL contain all required fields: `id`, `geometry`, `screening_result`, `screening_label`, `screening_datasets` (with both `hansen` and `jrc` version strings), `screening_area` (with `loss_pixel_count`, `total_pixel_count`, and `loss_area_fraction`), `timestamp`, `cooperative`, `signer_label`, `public_key`, and `signature`, each with the correct type and format.

**Validates: Requirements 3.1, 2.6**

### Property 4: Valid polygons accepted, invalid polygons rejected

*For any* polygon with fewer than three vertices, the validator SHALL reject it. *For any* polygon that `turf.kinks()` identifies as self-intersecting, the validator SHALL reject it. *For any* polygon with three or more non-collinear vertices and no self-intersections, the validator SHALL accept it.

**Validates: Requirements 1.5, 1.6, 7.5**

### Property 5: Canonical JSON round-trip and determinism

*For any* `PlotPassport` object, calling `canonicalise()` SHALL produce the same string on every invocation (no random element), and parsing that string with `JSON.parse()` SHALL produce a deep-equal object (all fields preserved, no data loss or reordering).

**Validates: Requirements 3.1, 3.2**

### Property 6: Forest loss pixel classification and area fraction

*For any* pair of raster pixel values `(jrc_val, hansen_val)`, the `ForestScreener` pixel classifier SHALL flag the pixel as a loss pixel if and only if `jrc_val === 1` (forest in JRC 2020 baseline) AND `hansen_val >= 21` (Hansen loss year 2021 or later). Any pixel where either condition is false SHALL NOT be flagged as a loss pixel. Furthermore, for a known synthetic raster with a predetermined set of loss and non-loss pixels whose footprints intersect a given polygon, the computed `loss_area_fraction` SHALL equal `loss_pixel_count / total_pixel_count` rounded to 4 decimal places, matching the expected value.

**Validates: Requirements 2.1**

### Property 7: Passport persistence round trip

*For any* `PlotPassport` object stored to IndexedDB, retrieving it by its `id` SHALL return a deep-equal object (all fields, including geometry coordinates and `screening_area`, preserved without modification).

**Validates: Requirements 3.4**

### Property 8: Known-key check correctness

*For any* `PlotPassport` whose `public_key` matches a key in `KNOWN_KEYS`, the Verifier SHALL return `knownKeyResult: true`. *For any* `PlotPassport` whose `public_key` does not appear in `KNOWN_KEYS`, the Verifier SHALL return `knownKeyResult: false`.

**Validates: Requirements 4.2, 4.8**

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| Tile not cached when screening requested | Display "Forest screening unavailable — please connect to Wi-Fi to download data"; set `screening_result: "unavailable"`; allow saving passport with unavailable status |
| Polygon save with < 3 vertices | Display "A plot must have at least 3 points"; block save |
| Polygon save with self-intersection | Display "Plot boundary must not cross itself"; block save |
| JSON payload > 2 800 bytes (QR overflow) | Skip QR render; display copyable JSON text; show "Download passport (.json)" button with explanation |
| Verifier receives invalid JSON | Display "Could not parse passport — please check the input" |
| Verifier receives JSON with missing fields | Display "Passport record is incomplete — missing required fields" |
| Verifier signature check fails | Display "Signature invalid — this record may have been altered" |
| `crypto.subtle.Ed25519` unavailable (older browser or non-HTTPS dev context) | Silently fall back to `@noble/ed25519`; signing and verification continue normally. A small "Using software crypto fallback" indicator is shown in the app header. The app is **not** blocked. |
| IndexedDB unavailable | Fall back to `localStorage` for passport list (key material cannot be generated; show error) |
| Tile fetch fails (error loading pre-clipped local file) | Display "Tile load failed — the application bundle may be incomplete" |

All four label elements (`File_Integrity_Label`, `Satellite_Risk_Label`, `EUDR_Compliance_Label`, `KnownKey_Label`) remain visible in the DOM regardless of error state; they are never conditionally hidden.

---

## Development and Testing

### Phone Testing

Web Crypto (`crypto.subtle`) and Service Workers both require a **secure context** — either HTTPS or `localhost`. When testing on a physical mobile device, use the following approaches instead of public tunnels (ngrok, Cloudflare Tunnel, etc. are explicitly excluded).

#### Android — Chrome USB port-forwarding

1. Enable Developer Options and USB debugging on the Android device.
2. Connect the device to the development machine via USB.
3. Open `chrome://inspect` on the development machine.
4. Under **Port forwarding**, add a rule: device port `8080` → `localhost:8080`.
5. Start the dev server on `localhost:8080` (e.g. `npx serve dist --listen 8080`).
6. Open `http://localhost:8080` in Chrome on the Android device.

The phone sees `localhost`, which is a secure context. Web Crypto and Service Workers work without any tunnel or certificate.

#### iPhone — local HTTPS with mkcert

1. Install [mkcert](https://github.com/FiloSottile/mkcert) on the development machine.
2. Run `mkcert -install` to create and trust the local CA on the development machine.
3. Run `mkcert <machine-local-IP>` (e.g. `mkcert 192.168.1.42`) to generate a certificate for the machine's LAN IP.
4. Start the dev server with the generated certificate (e.g. `npx serve dist --ssl-cert 192.168.1.42.pem --ssl-key 192.168.1.42-key.pem --listen 8080`).
5. On the iPhone, navigate to `http://your-machine-ip:8080/rootCA.pem` (or AirDrop the mkcert root CA `.pem` to the device) and install it via **Settings → General → VPN & Device Management → install certificate**, then trust it under **Settings → General → About → Certificate Trust Settings**.
6. Open `https://192.168.1.42:8080` in Safari on the iPhone.

The iPhone trusts the locally signed certificate, so Safari treats the page as a secure context. Web Crypto and Service Workers work without any public tunnel.

> **No public tunnels:** ngrok, Cloudflare Tunnel, and similar services that expose the dev server to the public internet are not used. All testing is on the local network or USB.

---

## Testing Strategy

### Unit tests (Vitest, example-based)

| Test | What it covers |
|---|---|
| `canonicalise()` sorts keys correctly | Key ordering in nested objects |
| `canonicalise()` produces identical output for two calls | Determinism |
| Verifier returns `valid: true` for a freshly signed passport | Happy-path flow (Req 7.2) |
| Verifier returns `valid: false` after mutating one coordinate | Single-field tamper (Req 7.3) |
| Polygon validator rejects < 3 vertices | Req 1.5 |
| Polygon validator rejects self-intersecting polygon | Req 1.6 |
| Polygon validator accepts valid 3-vertex polygon | Req 1.5 |
| `ForestScreener` returns `"unavailable"` when tiles absent | Req 2.5 |
| `QRModule.tryRenderQR` returns `false` for payload > 2 800 bytes | Req 3.3 |
| Label elements (all 4) are present in Verifier DOM | Req 4.5–4.8, Req 8.1 |
| Verifier `knownKeyResult` is `true` for a passport signed with the demo key | Property 8 |
| Verifier `knownKeyResult` is `false` for a passport with an unknown key | Property 8 |
| `ScreeningResult.loss_area_fraction` is 0 when no pixels intersect polygon | Edge case |
| `ScreeningResult.loss_area_fraction` rounds to 4 decimal places | Property 6 |

### Property-based tests (fast-check, minimum 100 iterations each)

Property tests are run with `fc.assert(fc.asyncProperty(...), { numRuns: 100 })`.

**Property 1 — Tampered passport fails verification**

```
// Feature: plot-passport, Property 1: tampered passport fails verification
fc.asyncProperty(
  arbitraryValidPassport(),           // generates a fresh signed PlotPassport
  arbitraryMutation(),                // picks a random non-signature field and mutates it
  async (passport, mutate) => {
    const tampered = mutate(passport);
    const result = await verifier.verify(JSON.stringify(tampered));
    return result.valid === false;
  }
)
```

**Property 2 — Sign-then-verify round trip**

```
// Feature: plot-passport, Property 2: sign-then-verify round trip
fc.asyncProperty(
  arbitraryValidPolygon(),
  arbitraryScreeningResult(),
  async (polygon, screening) => {
    const passport = await signer.sign(polygon, screening);
    const result = await verifier.verify(JSON.stringify(passport));
    return result.valid === true;
  }
)
```

**Property 3 — Passport structural completeness**

```
// Feature: plot-passport, Property 3: passport structural completeness
fc.asyncProperty(
  arbitraryValidPolygon(),
  arbitraryScreeningResult(),
  async (polygon, screening) => {
    const passport = await signer.sign(polygon, screening);
    return hasAllRequiredFields(passport);
    // checks id, geometry, screening_result, screening_datasets,
    // screening_area (loss_pixel_count, total_pixel_count, loss_area_fraction),
    // timestamp, cooperative, signer_label, public_key, signature
  }
)
```

**Property 4 — Valid polygons accepted, invalid polygons rejected**

```
// Feature: plot-passport, Property 4: polygon validation correctness
fc.property(
  fc.oneof(arbitraryValidPolygon(), arbitraryInvalidPolygon()),
  (input) => {
    const result = validatePolygon(input.polygon);
    return result.valid === input.expectedValid;
  }
)
```

**Property 5 — Canonical JSON round-trip and determinism**

```
// Feature: plot-passport, Property 5: canonical JSON round-trip and determinism
fc.property(
  arbitraryPlotPassportData(),
  (data) => {
    const json1 = canonicalise(data);
    const json2 = canonicalise(data);
    const parsed = JSON.parse(json1);
    return json1 === json2 && deepEqual(data, parsed);
  }
)
```

**Property 6 — Forest loss pixel classification and area fraction**

```
// Feature: plot-passport, Property 6: forest loss pixel classification and area fraction
fc.property(
  fc.integer({ min: 0, max: 1 }),   // jrc_val: 0 = non-forest, 1 = forest
  fc.integer({ min: 0, max: 24 }),  // hansen_val: 0 = no loss, 1-24 = year 2001-2024
  (jrcVal, hansenVal) => {
    const isLoss = classifyPixel(jrcVal, hansenVal);
    const expected = jrcVal === 1 && hansenVal >= 21;
    return isLoss === expected;
  }
)

// Area fraction correctness — synthetic raster with known pixel counts
fc.property(
  arbitrarySyntheticRasterScenario(), // generates {lossPixels, totalPixels, polygon}
  (scenario) => {
    const fraction = computeLossAreaFraction(scenario);
    const expected =
      scenario.totalPixels > 0
        ? Math.round((scenario.lossPixels / scenario.totalPixels) * 10000) / 10000
        : 0;
    return fraction === expected;
  }
)
```

**Property 7 — Passport persistence round trip**

```
// Feature: plot-passport, Property 7: passport persistence round trip
fc.asyncProperty(
  arbitraryValidPassport(),
  async (passport) => {
    await storage.save(passport);
    const retrieved = await storage.get(passport.id);
    return deepEqual(passport, retrieved);
  }
)
```

**Property 8 — Known-key check correctness**

```
// Feature: plot-passport, Property 8: known-key check correctness
fc.asyncProperty(
  fc.boolean(),                     // true = use demo key; false = generate a different key
  async (useKnownKey) => {
    const passport = useKnownKey
      ? await signWithDemoKey(arbitraryValidPolygon())
      : await signWithFreshKey(arbitraryValidPolygon());
    const result = await verifier.verify(JSON.stringify(passport));
    return result.knownKeyResult === useKnownKey;
  }
)
```

### End-to-end (automated smoke test, Req 7.1–7.3)

A single Vitest integration test drives the full flow in a `jsdom` or `happy-dom` environment with mocked `crypto.subtle` (or real Web Crypto in Node ≥ 20):

1. Create a synthetic Kintamani polygon.
2. Run `ForestScreener` with mock tile data returning a known result (including `loss_pixel_count`, `total_pixel_count`, `loss_area_fraction`).
3. Call `Signer.sign()`.
4. Confirm `Verifier.verify()` returns `valid: true`.
5. Mutate one coordinate; confirm `valid: false`.

### Evidence folder

| File | Content |
|---|---|
| `evidence/whisp-comparison.md` | 20 synthetic plots: plot id, app result, Whisp result, app `loss_area_fraction`, Whisp `loss_area_fraction`, agree (yes/no), explanation, App datasets used, Whisp datasets used (Req 5) |
| `evidence/timing-log.md` | Device model, OS, tile sizes, 5 × pre-check timing in ms (Req 6) |
| `evidence/flow-screenshots/` | Screenshot per step of capture → screen → sign → QR → verify |

### PBT library configuration

- Library: **fast-check** (TypeScript, `npm install --save-dev fast-check`)
- Each property test uses a tagged comment in the format `// Feature: plot-passport, Property N: <property_text>` immediately above the `fc.assert(...)` call.
- `numRuns: 100` minimum for all property tests.
- Arbitrary generators are defined in `src/test/arbitraries.ts`.
