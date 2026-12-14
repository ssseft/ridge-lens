# Sentinel-2 NDVI sample verification

This is a calculation sample, not a mountain AOI quality report or a selected seasonal image.
The Earth Search item `S2B_T52SCG_20250426T021532_L2A` in collection
`sentinel-2-c1-l2a` was read from the stored STAC response in
`data/verification/stac-probe.json`. The sample rectangle was WGS84
126.95,37.44 to 126.96,37.45; it is not the registered mountain AOI.

The product's `red` and `nir` assets identify B04 and B08; `nir08` is B8A.
Both sampled bands specify scale 0.0001 and offset -0.1. A pixel with red DN
1587, NIR DN 4220 and SCL 4 gives reflectances 0.0587 and 0.322, so both the
function and independent arithmetic give NDVI 0.6916206987128974.

The sampled red grid was 113 x 91 pixels. SCL was aligned with nearest-neighbour
resampling. Of the rectangle's 10,283 grid cells, 9,990 had both bands and a
nonzero SCL, 9,986 passed the SCL 4/5/6 rule, and 9,986 had finite NDVI. The
quality ratio against all rectangle cells was 0.9711173781970243; no computed
values were outside [-1, 1]. Rounding the source window and using a rectangular
grid here is unsuitable for an AOI acceptance decision.

The same rectangle was rasterized as an AOI with the B04 grid. It contains
9,810 pixel centers, of which 9,806 pass SCL (0.999592252803262). With an
experimental threshold of 0.8, this single candidate was accepted and written
to a temporary 114 x 92 float32 COG. Rasterio reported `LAYOUT=COG`, NoData
-9999, and 9,806 valid pixels. This threshold and sample rectangle do not
establish an operational selection policy or a result for the mountain AOI.

## Isolated Docker integration, actual Gwanaksan data

An isolated Compose project `ridgelens21` used the service AOI generated in
`data/verification/07-terrain/aoi.geojson` and all 291 actual Gwanaksan trail
features in `data/verification/00-base/gwanaksan-trails.geojson`. Five original
Earth Search `sentinel-2-c1-l2a` items from the saved search response were loaded.
An experimental minimum NDVI ratio of 0.7 was used; this is not an established
operational threshold. The reference dates and IDs below are actual scenes.

* 2025-04-26, `S2B_T52SCG_20250426T021532_L2A`: AOI valid ratio
  0.9982778850157072, 291 segment statistics with means; published first.
* 2025-04-11, `S2C_T52SCG_20250411T022342_L2A`: AOI valid ratio
  0.927992884447977, 291 segment statistics with means; registered unpublished,
  then reviewed and published. The first asset became unpublished atomically.
* Restoring revision 1 of the first asset made it visible and hid the second.
* 2025-04-23, `S2A_T52SCG_20250423T022327_L2A`: valid ratio
  5507 / 52842 = 0.10421634306044435; rejected with a test threshold of 0.95.
  An unreachable red-band URL also failed. Both left published flags unchanged.
* Re-registering the first raster returned `alreadyRegistered=true` with zero
  additional raster rows. Synthetic all-cloud and half-coverage samples gave
  valid ratios 0 and 0.5 respectively.

Scripts used for this run are local ignored verification artifacts at
`data/verification/verify21_integration.py` and `verify21_failures.py`.
They populate an isolated database and do not use the normal project volume.
The 2025-04-23 source returned a transient read error on an earlier attempt;
the numbers above are from the subsequent successful read. Comparison with a
manual NDVI derived from the same observation and masks remains unverified.
