// src/config/datasets.ts
export const DATASETS = {
  hansen: {
    version: "GFC-2024-v1.13",
    localPath: "public/tiles/hansen_kintamani.tif",
    cacheKey: "hansen-kintamani-GFC-2024-v1.13",
  },
  jrc: {
    version: "JRC/GFC2020/V1",
    localPath: "public/tiles/jrc_kintamani.tif",
    cacheKey: "jrc-kintamani-GFC2020-V1",
  },
} as const;
