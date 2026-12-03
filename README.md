# Plot Passport

https://tashaamanda.com/plot-passport/

**Map a farm plot offline, pre-check it against real satellite forest data, and hand the buyer a signed passport they can verify.**

Kiroween 2026 · Frankenstein category · built with Kiro

> **About this demo.** Plot Passport is built for any farm, anywhere. For this demo we chose Kintamani, a coffee-growing highland in Bali, Indonesia, and a fictional co-op, "Koperasi Kopi Demo Kintamani". The co-op, its plots and its signing key are demo data. The map coordinates and the satellite data are real.
>
> The two forest datasets the app uses, Hansen Global Forest Change and JRC Global Forest Cover 2020, cover the whole world. The demo carries one region (central and north Bali) so it fits on a phone and works offline. A co-op in Colombia, Ethiopia or Vietnam would clip its own region with the same script, after changing the map box and the source tiles. Nothing else changes: the same drawing, screening, signing and verifying work everywhere.
>
> Plot Passport gives a pre-check, not proof, and it does not claim EUDR compliance.

## Why

From 30 December 2026, large and medium companies placing coffee, cocoa, palm oil, soy, cattle, rubber or wood on the EU market must show where it was grown, down to the plot, and that the land was not deforested after 2020 (EU Deforestation Regulation, as amended by Regulation (EU) 2025/2650; the smallest companies follow from 30 June 2027). The data has to start with the farm. Smallholder coffee farms are often on hillsides with weak or no signal, and the co-op field officer is the person who can map them.

## What it does

1. **Draw.** The field officer draws the plot boundary on the phone. The map shows farm-scale distance, the plot's area in hectares and its centre coordinates.
2. **Screen.** The app checks the plot against forest-loss data stored on the phone: forest in 2020 (JRC GFC2020) and loss in 2021 or later (Hansen GFC v1.12). The forest and loss pixels are drawn on the map, so you can see why a plot was flagged. It runs with no network. On an iPhone 15 Pro in airplane mode, the screening step took 285 to 565 ms over five runs, measured on 3 Dec before the map overlay was added (evidence/timing-log.md).
3. **Sign.** The officer confirms, and the app signs the record with an Ed25519 key that never leaves the device. The passport is a JSON file and a QR code.
4. **Verify.** The buyer opens the verify page, scans the QR or loads the file, and sees four separate answers:
   - **File integrity:** unchanged since signed, or could not verify.
   - **Key provenance:** a known co-op key, an unknown signer, or not established.
   - **Satellite risk screening:** a pre-check only, not proof.
   - **EUDR compliance:** not claimed.

   A valid signature proves the file has not changed. It does not prove the land data is true, and the app says so.

## Try it

1. Open the capture page. Draw a plot, tap **Save & screen**, then **Confirm & sign**, then download the passport.
2. Open the verify page and load that file, or scan its QR.
3. On the verify page, **Try a sample passport** loads a signed demo passport and **Try a tampered passport** loads one that has been altered, so you can see both outcomes.

On the hosted site every browser creates its own signing key, so only the sample passport shows "known cooperative demo key". A passport you sign yourself shows "unknown signer", because the co-op's published key list doesn't include your browser's key.

## Why Frankenstein

Plot Passport stitches together parts that were never built to meet. Satellite forest data made for scientists, decoded on a phone in a field with no signal. Digital signatures from software security, in the hands of a co-op field officer. EU trade law, turned into one JSON file and a QR code. Each part is ordinary on its own. Stitched together, they give a buyer one small file they can trust as far as it deserves, and no further.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173 (capture) and /verify.html
npx vitest --run     # unit, property-based and full-flow integration tests
npm run build        # production build in dist/
```

Web Crypto and service workers need a secure context: localhost on a computer, or HTTPS on a phone. For an iPhone on the local network, see the mkcert steps in `.kiro/steering/tech.md`.

## Data

| Dataset | Version | Used for |
|---|---|---|
| Hansen Global Forest Change | GFC-2024-v1.12, loss year | Loss in 2021 or later |
| JRC Global Forest Cover 2020 | V4 | Forest in 2020 baseline |

Both are global. `scripts/clip-tiles.sh` clips them to one box (here 114.8–115.6° E, 8.0–8.5° S) so the phone stores about 700 KB. A pixel counts as loss when JRC shows forest in 2020 and Hansen shows loss in 2021 or later (`src/forestScreener.ts`).

## How Kiro was used

The whole build ran through Kiro. Everything is in [`/.kiro`](.kiro):

- **Spec-driven development:** `requirements.md` (8 requirements in EARS form), `design.md` and `tasks.md` (19 tasks plus one follow-up fix task, 16A, with checkpoints at 6, 12, 15, 18 and 19). Task 12 stopped the build until the forest screener's results were signed off, before any UI was written.
- **Steering:** `product.md` (demo-data rule, the four fixed labels), `tech.md` (stack, offline, secure-context and no-base-map rules), `data-rules.md` (pinned dataset versions, clipping, synthetic plots only).
- **Agent hook:** `hooks/vitest-on-save.json` runs the test suite every time a file under `src/` is saved.
- **Property-based tests** with fast-check, derived from the requirements, alongside unit and end-to-end tests.

See the Devpost write-up for the full story.

## Honest limits

- The co-op, plots and key are fictional. Coordinates and satellite data are real.
- The planned cross-check against Whisp (FAO's open-source Open Foris screening tool) was not run: it needs credentials we did not have (evidence/whisp-blocked.md).
- Satellite screening at 10 to 30 m misses small clearings and can flag shade trees. It is a pre-check to prompt a closer look, not a verdict.
- Walking the boundary with GPS, key registration for co-ops and multi-region downloads are next.

## License

[LICENSE](LICENSE)
