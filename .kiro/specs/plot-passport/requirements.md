# Requirements Document

## Introduction

Plot Passport is a Phase 1 web application for the Kiroween 2026 hackathon (Frankenstein category, due 4 Dec 2026). It enables a field officer of a coffee cooperative to map a farm plot polygon on a mobile phone — including while offline — run an automatic pre-check of the plot against public satellite forest-loss data, and produce a cryptographically signed "passport" (a JSON record plus QR code) that a buyer can verify has not been tampered with.

This document covers the three core capabilities of Phase 1:
1. Offline-capable plot capture and forest-loss screening using two datasets: the JRC Global Forest Cover 2020 map (forest baseline) and the Hansen Global Forest Watch tree-cover-loss year-of-loss band (loss events 2021 and later), validated against Whisp.
2. Phone-speed performance: the pre-check must complete in under 3 seconds on a mid-range device using downloaded data tiles.
3. The smallest complete flow: capture → screen → sign → QR → verify, with clear label separation between file integrity, satellite risk screening, and EUDR compliance status.

All plots in Phase 1 are synthetic (fictional), all cooperative data is labelled "Koperasi Kopi Demo Kintamani — demo data", and the app runs with no paid services and no accounts. The built app is hosted as static files on GitHub Pages for judging (demo data only, no backend, no user data).

---

## Glossary

- **App**: The Plot Passport single-page web application running locally in a mobile browser.
- **Field_Officer**: The cooperative staff member who captures plot polygons in the field.
- **Plot**: A GeoJSON polygon representing a single farm plot boundary drawn by a Field_Officer.
- **Plot_Passport**: The signed JSON record produced for one Plot, containing its geometry, forest-screening result, timestamp, and cooperative label.
- **Signer**: The module that creates an Ed25519 digital signature over the canonical JSON of a Plot_Passport.
- **Verifier**: The separate browser page that checks an Ed25519 signature against a Plot_Passport.
- **QR_Code**: A QR image encoding the full Plot_Passport Canonical_JSON (including signature) displayed after signing, where the JSON fits within QR code capacity.
- **Forest_Screener**: The module that computes whether a Plot overlaps any pixel that was forest in the JRC Global Forest Cover 2020 baseline AND has a Hansen tree-cover-loss year of 2021 or later, using locally cached tiles.
- **Hansen_Tile**: A raster tile from the Hansen Global Forest Watch tree-cover-loss dataset (year-of-loss band), downloaded over Wi-Fi and cached in the browser.
- **JRC_Tile**: A raster tile from the JRC Global Forest Cover 2020 dataset, downloaded over Wi-Fi and cached in the browser alongside the Hansen_Tile.
- **Whisp**: The UN FAO open tool for forest-screening that the App's screening results are validated against; no account, login, or API key may be created for Whisp.
- **Evidence_Folder**: The `evidence/` directory in the repository containing the Whisp comparison table, timing log, and flow screenshots.
- **Synthetic_Plot**: A fictional polygon in the Kintamani coffee-growing area of Bali, Indonesia, used only for testing; not associated with any real farmer or land parcel.
- **Canonical_JSON**: The deterministic, sorted-key JSON serialisation of a Plot_Passport used as the signed payload.
- **File_Integrity_Label**: The UI label shown on the verify page. Its text depends on the verification outcome (approved change, Task 19 UX pass): "File integrity — unchanged since signed" ONLY when the signature is valid; otherwise "File integrity — could not verify integrity" (signature invalid, input unreadable, or before any input).
- **Satellite_Risk_Label**: The UI label "Satellite risk screening — pre-check only, not proof" shown on the verify page and passport view.
- **EUDR_Compliance_Label**: The UI label "EUDR compliance — NOT claimed" shown on the verify page; the app never claims EUDR compliance.
- **Demo_Cooperative**: The fictional entity "Koperasi Kopi Demo Kintamani — demo data" used in all Plot_Passport records.

---

## Requirements

### Requirement 1: Offline-Capable Map and Plot Capture

**User Story:** As a Field_Officer, I want to draw a plot polygon on a map on my phone while offline, so that I can capture farm boundaries even without a mobile data connection.

#### Acceptance Criteria

1. WHEN the App loads for the first time with an internet connection, THE App SHALL download and cache the Hansen_Tile and JRC_Tile for the Kintamani area. THE App SHALL display the map without a raster base layer (a plain background or vector-only map with no tile provider), so that no base-map tile caching is required. THE App SHALL NOT use any tile service that requires an account, API key, or has a usage policy that prohibits offline caching.
2. WHILE the device has no internet connection and both the Hansen_Tile and JRC_Tile have been cached, THE App SHALL allow the Field_Officer to draw and edit a Plot polygon on the map without any network request.
3. THE App SHALL support drawing a polygon by tapping at least three vertices on the map and closing the polygon by tapping the first vertex again or tapping a "Close polygon" button.
4. WHEN the Field_Officer edits a vertex of an in-progress Plot, THE App SHALL update the displayed polygon in real time.
5. IF the Field_Officer attempts to save a Plot with fewer than three vertices, THEN THE App SHALL display the message "A plot must have at least 3 points" and prevent saving.
6. IF the Field_Officer attempts to save a Plot whose polygon is self-intersecting, THEN THE App SHALL display the message "Plot boundary must not cross itself" and prevent saving.
7. THE App SHALL label all displayed data with "Koperasi Kopi Demo Kintamani — demo data" and SHALL NOT display or store any real farmer names or real plot identifiers.

### Requirement 2: Forest-Loss Pre-Check

**User Story:** As a Field_Officer, I want the app to automatically screen my captured plot against satellite forest-loss data, so that I know before submitting whether the plot overlaps recently deforested land.

#### Acceptance Criteria

1. WHEN a Plot is saved, THE Forest_Screener SHALL compute forest loss by combining two datasets: (a) the JRC Global Forest Cover 2020 map (forest baseline, to identify pixels that were forest at end of 2020) and (b) the Hansen Global Forest Watch tree-cover-loss dataset year-of-loss band (loss years 2021 and later). A pixel SHALL be counted as a post-2020 forest-loss pixel only if it appears as forest in the JRC 2020 baseline AND has a Hansen loss year of 2021 or later. The computation SHALL use only locally cached tiles.
2. WHEN the Forest_Screener computation completes, THE App SHALL display the result within 3 seconds of the Plot being saved on a mid-range mobile device (offline, tile already cached).
3. THE App SHALL display the screening result as one of two states: "No recent forest loss detected" or "Potential forest loss detected after 2020".
4. THE App SHALL display the label "Satellite risk screening — pre-check only, not proof" adjacent to every screening result, in every view where the result appears.
5. IF either the Hansen_Tile or the JRC_Tile for the Plot's area is not cached, THEN THE App SHALL display "Forest screening unavailable — please connect to Wi-Fi to download data" and SHALL NOT display a screening result.
6. THE Forest_Screener SHALL use only the JRC Global Forest Cover 2020 dataset (version: JRC/GFC2020/V4) and the newest available version of the Hansen Global Forest Watch tree-cover-loss dataset (year-of-loss band) at the time the tiles are downloaded. THE App SHALL NOT call any external API during screening. The exact version of each dataset used SHALL be recorded in the Plot_Passport Canonical_JSON under the field "screening_datasets" and SHALL also be recorded in the Evidence_Folder timing log and whisp-comparison table.

### Requirement 3: Signed Plot Passport Creation

**User Story:** As a Field_Officer, I want the app to produce a signed passport for a screened plot, so that any buyer can later verify the record has not been changed.

#### Acceptance Criteria

1. WHEN the Field_Officer confirms a Plot after screening, THE Signer SHALL produce a Canonical_JSON object containing: plot id (UUID), geometry (GeoJSON polygon), forest-screening result, screening dataset names and versions, timestamp (ISO 8601 UTC), cooperative label ("Koperasi Kopi Demo Kintamani — demo data"), the full Ed25519 public key (raw bytes encoded as base64url, not a fingerprint), and a signer label "Koperasi Kopi Demo Kintamani — demo key".
2. THE Signer SHALL sign the Canonical_JSON using an Ed25519 key pair generated and stored locally in the browser (IndexedDB or Web Crypto), and SHALL attach the base64url-encoded signature to produce the Plot_Passport.
3. WHEN the Plot_Passport is created, THE App SHALL attempt to encode the full Canonical_JSON (including signature) into a single QR_Code. IF the Canonical_JSON is small enough to fit in a QR code at a readable size (≤ ~2 KB of data), THE App SHALL display that QR_Code. IF the Canonical_JSON exceeds the QR code capacity, THE App SHALL display the full JSON as copyable text and offer a "Download passport (.json)" button, with a note explaining why the QR code was not generated. THE App SHALL NOT encode a hosted reference URL in the QR code or in any passport output in Phase 1.
4. THE App SHALL store the Plot_Passport in browser storage so that it persists across page reloads.
5. IF the Ed25519 key pair does not exist in browser storage, THEN THE App SHALL generate a new key pair before signing and SHALL NOT require any user account or external service.

### Requirement 4: Passport Verification

**User Story:** As a buyer or auditor, I want to scan or paste a plot passport and verify it has not been changed, so that I can trust the record I received.

#### Acceptance Criteria

1. THE Verifier page SHALL accept a Plot_Passport JSON by: (a) QR code scan from camera, (b) paste into a text field, or (c) file upload (.json). THE Verifier SHALL NOT require a hosted URL or remote lookup to retrieve the passport.
2. WHEN a Plot_Passport is submitted to the Verifier, THE Verifier SHALL recompute the Canonical_JSON from the passport fields (excluding the signature) and verify the Ed25519 signature.
3. WHEN the signature is valid, THE Verifier SHALL display "Signature valid — file unchanged since signed" alongside the File_Integrity_Label "File integrity — unchanged since signed". WHEN the signature is invalid or the input cannot be read, THE Verifier SHALL display the File_Integrity_Label as "File integrity — could not verify integrity" and SHALL NOT display "unchanged since signed".
4. WHEN the signature is invalid or the JSON has been modified, THE Verifier SHALL display "Signature invalid — this record may have been altered". WHEN the input cannot be parsed or is missing required fields, THE Verifier SHALL display the headline "Couldn't read passport" together with the existing error message, and SHALL display no claimed passport data. WHEN the signature is invalid, THE Verifier SHALL NOT present the claimed signer, key provenance match or screening result as trusted: key provenance is shown as "Key provenance — not established, signature invalid", and claimed values appear only under a collapsed "Technical details" section labelled unverified.
5. THE Verifier SHALL display the sentence "A valid signature confirms the file has not changed. It does not prove the land data or forest screening result are true." on every verification result, regardless of outcome.
6. THE Verifier SHALL display the EUDR_Compliance_Label "EUDR compliance — NOT claimed" on every verification result.
7. THE Verifier SHALL display the Satellite_Risk_Label "Satellite risk screening — pre-check only, not proof" adjacent to any screening result shown on the verify page.
8. THE Verifier SHALL display the signer label from the passport and the full Ed25519 public key alongside the verification result, so that the verifier can see who signed the passport.

### Requirement 5: Whisp Validation Evidence

**User Story:** As a hackathon judge, I want to see that the App's forest screening agrees with the Whisp tool for synthetic test plots, so that I can trust the screening logic is correct.

#### Acceptance Criteria

1. THE Evidence_Folder SHALL contain a file `whisp-comparison.md` with a table of 20 Synthetic_Plots in the Kintamani area, each row containing: plot id, App forest-loss result, Whisp result, agree (yes/no), and explanation of any disagreement.
2. FOR ALL 20 Synthetic_Plots, the App result and the Whisp result SHALL agree for at least 18 of the 20 plots.
3. FOR every row where agree = "no", THE Evidence_Folder file SHALL record whether the disagreement is caused by a dataset difference or a bug in the App code.
4. IF Whisp requires an account, login, or API key to run, THE Evidence_Folder SHALL contain a file `whisp-blocked.md` explaining the blocker, and requirement 5 SHALL be considered deferred rather than failed.
5. THE Synthetic_Plot geometries used in the comparison SHALL be clearly labelled as fictional and SHALL NOT include any real farmer identities or real cadastral parcel numbers.
6. THE whisp-comparison.md table SHALL include a column "App datasets used" and a column "Whisp datasets used", recording the dataset names and versions each side used for every row, so that any disagreement caused by dataset differences is immediately visible.

### Requirement 6: Phone-Speed Evidence

**User Story:** As a hackathon judge, I want to see timing evidence that the forest pre-check runs within 3 seconds on a mid-range phone, so that I know the app is usable in the field.

#### Acceptance Criteria

1. THE Evidence_Folder SHALL contain a file `timing-log.md` recording: device model and OS version, Hansen_Tile and JRC_Tile file sizes in kilobytes, and five individual pre-check timing measurements in milliseconds.
2. THE Forest_Screener SHALL complete the pre-check in under 3000 milliseconds for all five runs recorded in the timing log, measured from Plot save to result display, on a mid-range mobile device with the tile cached and no network connection.
3. IF any timing run exceeds 3000 milliseconds, THE Evidence_Folder file SHALL record the failed timings and the alternative data approach tested (e.g. smaller tiles, pre-processed tiles), along with the timings for the alternative approach.
4. THE timing log SHALL record whether the alternative approach achieved the under-3000-millisecond target and SHALL note any remaining uncertainty.

### Requirement 7: Smallest Complete Flow Test

**User Story:** As a developer, I want an automated test of the full capture → screen → sign → QR → verify flow, so that I can confirm the system works end to end and that tampering is detected.

#### Acceptance Criteria

1. THE App SHALL include an automated test that: draws a Synthetic_Plot, runs the Forest_Screener, calls the Signer, renders the QR_Code, and passes the resulting Plot_Passport to the Verifier.
2. WHEN the automated test runs the complete flow with a valid Plot_Passport, THE Verifier SHALL return a valid-signature result.
3. WHEN the automated test modifies any single coordinate of the Plot polygon in a Plot_Passport and passes it to the Verifier, THE Verifier SHALL return an invalid-signature result.
4. THE App SHALL include a property-based test that generates arbitrary Plot_Passport objects, mutates one or more fields, and asserts that THE Verifier returns an invalid-signature result for every mutated object.
5. THE App SHALL include a property-based test that generates arbitrary polygon vertex sets and asserts that THE App correctly identifies valid polygons (at least 3 non-collinear vertices, no self-intersection) and invalid polygons.

### Requirement 8: Label Separation

**User Story:** As a Field_Officer or buyer, I want clear separate labels for file integrity, satellite screening, and EUDR compliance, so that I am never misled about what the passport proves.

#### Acceptance Criteria

1. THE App SHALL display the File_Integrity_Label, the Satellite_Risk_Label, and the EUDR_Compliance_Label as three distinct, separately labelled UI elements and SHALL NOT merge or combine them into a single status.
2. THE App SHALL NEVER display any text claiming or implying EUDR compliance for any plot.
3. THE App SHALL display the disclaimer "A valid signature confirms the file has not changed. It does not prove the land data or forest screening result are true." on the verify page at all times, not only when a signature is invalid.
