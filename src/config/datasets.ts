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

/**
 * Geographic extent of the pre-clipped tiles (EPSG:4326). Matches the GDAL clip in
 * scripts/clip-tiles.sh (ulx=114.8 uly=-8.0 lrx=115.6 lry=-8.5) and the geotransform
 * of both committed GeoTIFFs (origin 114.8, -8.0; 0.8° x 0.5°).
 */
export const COVERAGE_BBOX = {
  west: 114.8,
  east: 115.6,
  south: -8.5,
  north: -8.0,
} as const;

/** JRC GFC2020 value meaning "forest in the 2020 baseline". */
export const JRC_FOREST_VALUE = 1;
/** Hansen loss-year value (2000 = 0) from which loss counts: 21 = 2021 (values 21–24). */
export const HANSEN_LOSS_MIN_YEAR = 21;
/** Map zoom from which the satellite overlay is drawn. */
export const OVERLAY_MIN_ZOOM = 14;
