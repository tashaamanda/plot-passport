# Plot Passport — Data Rules Steering

## Pinned Dataset Versions

Dataset versions are pinned in `src/config/datasets.ts`. Do not upgrade dataset versions without updating that file and re-running the clip pipeline.

| Dataset | Version / Source |
|---|---|
| Hansen Global Forest Change | GFC-2024-v1.13, source tile `00N_110E` |
| JRC Global Forest Cover 2020 | GFC2020 V1 |

## Pre-Clip Requirement

Both rasters must be pre-clipped to the Kintamani bounding box before the tiles are committed to the repository:

- **Bounding box:** 8.5°S–8.0°S latitude, 114.8°E–115.6°E longitude
- **Script:** `scripts/clip-tiles.sh`

Clipped tiles are placed in `public/tiles/`. The `.gitkeep` file in that directory holds the folder in git; actual `.tif` tiles must be generated locally and are not committed (they are listed in `.gitignore`).

## Synthetic Plot Data Rule

The Whisp comparison run uses **20 synthetic plots only**. No real cadastral data may be used in development, testing, or demo contexts.

## Requirements Coverage

Requirements: 2.6, 5.5
