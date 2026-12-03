#!/usr/bin/env bash
# scripts/clip-tiles.sh
# Pre-clips Hansen GFC-2024-v1.12 and JRC GFC2020 V4 rasters to the Kintamani bbox.
# Requires GDAL (gdal_translate). Run once before committing tiles.
#
# Source URLs and clipped file sizes (recorded after running):
#   Hansen: https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.12/Hansen_GFC-2024-v1.12_lossyear_00N_110E.tif
#   JRC:    https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/FOREST/GFC2020/LATEST/tiles/JRC_GFC2020_V4_N0_E110.tif  (JRC GFC2020 V4, tile N0_E110, ~258 MB source, no login)
#
# Dataset versions: Hansen GFC-2024-v1.12, JRC/GFC2020/V4
# Note: v1.12 is pinned. A newer release, GFC-2025-v1.13 (loss through 2025), exists, but the demo was built and checked on v1.12.
#
# Clipped file sizes (recorded 2 Dec after running):
#   (both written with -co COMPRESS=DEFLATE, no predictor)
#   hansen_kintamani.tif size: 168 KB  (3200x2000 px)
#   jrc_kintamani.tif size:    537 KB  (9600x6000 px)

set -euo pipefail

BBOX="-projwin 114.8 -8.0 115.6 -8.5 -projwin_srs EPSG:4326"

# Hansen GFC-2024-v1.12 lossyear tile (00N_110E covers 0°–10°S, 110°E–120°E)
HANSEN_SRC="https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.12/Hansen_GFC-2024-v1.12_lossyear_00N_110E.tif"
gdal_translate $BBOX \
  -of GTiff -co COMPRESS=DEFLATE \
  /vsicurl/$HANSEN_SRC \
  public/tiles/hansen_kintamani.tif

# JRC GFC2020 V4, tile N0_E110 (covers 0°–10°S, 110°E–120°E; includes Kintamani).
# JRC tiles are named by their top-left corner: S10_E110 covers 10°S–20°S and does
# NOT include Kintamani (gdal_translate warned the window was outside the extent).
# Why V4 and not V1: the V1 endpoint
# (https://ies-ows.jrc.ec.europa.eu/iforce/gfc2020/download.py?version=v1&type=tile&tile=N0_E110)
# returned HTTP 500 on 2 Dec 2026 (two attempts), the JEODPP FTP hosts only V4,
# and Whisp also uses GFC2020 V4 (forestdatapartnership/whisp layers_description.md).
JRC_SRC="https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/FOREST/GFC2020/LATEST/tiles/JRC_GFC2020_V4_N0_E110.tif"
gdal_translate $BBOX \
  -of GTiff -co COMPRESS=DEFLATE \
  /vsicurl/$JRC_SRC \
  public/tiles/jrc_kintamani.tif
