# Data Rules

## Dataset Versions

Dataset versions are pinned in `src/config/datasets.ts`:

- **Hansen GFC-2024-v1.12** — source tile `00N_110E` (covers 0°–10°S, 110°E–120°E). The year-of-loss band is used; values 21–24 represent loss years 2021–2024.
- **JRC GFC2020 V4** — JRC Global Forest Cover 2020, version `JRC/GFC2020/V4`. Value 1 = forest in the 2020 baseline.

Do not upgrade either dataset version without updating `src/config/datasets.ts` and re-running the clip script. The version strings are embedded in every `PlotPassport` under `screening_datasets` and must remain consistent with the cached tiles.

## Raster Pre-Clipping

Both rasters must be pre-clipped to the Kintamani bounding box before the tiles are committed to the repository:

- **Bounding box:** 8.5°S–8.0°S, 114.8°E–115.6°E (GDAL: `ulx=114.8 uly=-8.0 lrx=115.6 lry=-8.5`)
- **Script:** `scripts/clip-tiles.sh` — run this script once before committing. It uses `gdal_translate` with `/vsicurl/` to fetch the source tiles remotely and write the clipped outputs to `public/tiles/`.
- **Output files:** `public/tiles/hansen_kintamani.tif` and `public/tiles/jrc_kintamani.tif`

No large remote GeoTIFFs are fetched at runtime. The clipped files are committed as static assets and served locally. Do not commit un-clipped source tiles.

## Synthetic Plot Data

The Whisp comparison uses 20 synthetic plots only. No real cadastral data, real farmer names, or real plot identifiers may be used at any point.

- All plot geometries are fictional polygons spread across the Kintamani bbox.
- Each plot is identified by a sequential UUID label (`plot-001` through `plot-020`).
- The top-level `name` property of `evidence/synthetic-plots.geojson` must be `"Koperasi Kopi Demo Kintamani — demo data"`.
- This rule applies to all evidence files, all app UI, and all stored `PlotPassport` records.
