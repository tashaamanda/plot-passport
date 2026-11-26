#!/usr/bin/env bash
# scripts/clip-tiles.sh
# Pre-clips Hansen GFC-2024-v1.13 and JRC GFC2020 V1 rasters to the Kintamani bbox.
# Requires GDAL (gdal_translate). Run once before committing tiles.
#
# Source URLs and clipped file sizes (recorded after running):
#   Hansen: https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.13/Hansen_GFC-2024-v1.13_lossyear_00N_110E.tif
#   JRC:    <JRC_TILE_URL>  (resolve from https://forobs.jrc.ec.europa.eu/GFC)
#   hansen_kintamani.tif size: <SIZE_KB> KB
#   jrc_kintamani.tif size:    <SIZE_KB> KB

set -euo pipefail

BBOX="-projwin 114.8 -8.0 115.6 -8.5 -projwin_srs EPSG:4326"

# Hansen GFC-2024-v1.13 lossyear tile (00N_110E covers 0°–10°S, 110°E–120°E)
HANSEN_SRC="https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.13/Hansen_GFC-2024-v1.13_lossyear_00N_110E.tif"
gdal_translate $BBOX \
  -of GTiff \
  /vsicurl/$HANSEN_SRC \
  public/tiles/hansen_kintamani.tif

# JRC GFC2020 V1 — resolve the exact tile URL from https://forobs.jrc.ec.europa.eu/GFC
# and substitute the placeholder below before running.
JRC_SRC="<JRC_TILE_URL>"
gdal_translate $BBOX \
  -of GTiff \
  /vsicurl/$JRC_SRC \
  public/tiles/jrc_kintamani.tif
