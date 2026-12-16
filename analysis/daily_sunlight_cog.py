"""Prepare and verify the map raster for a completed daily sunlight run."""

import argparse
from datetime import datetime, timedelta
import json
from pathlib import Path

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.shutil import copy as copy_raster

from .terrain_input import sha256, write_json


BANDS = ("sun_minutes", "confirmed_sun_minutes", "valid_minutes")


def verify_pixels(source, cog, daylight):
    if (cog.tags(ns="IMAGE_STRUCTURE").get("LAYOUT") != "COG"
            or (cog.crs, cog.transform, cog.shape, cog.descriptions, cog.units, cog.dtypes)
            != (source.crs, source.transform, source.shape, source.descriptions, source.units, source.dtypes)
            or not all(value is not None and np.isnan(value) for value in cog.nodatavals)):
        raise ValueError("COG layout or grid differs from the daily GeoTIFF")
    for _, window in cog.block_windows(1):
        values = source.read(window=window)
        if not np.array_equal(values, cog.read(window=window), equal_nan=True):
            raise ValueError("COG pixels differ from the daily GeoTIFF")
        complete, confirmed, valid = values
        if (not np.isfinite(valid).all() or np.any((valid < 0) | (valid > 1440))
                or not np.array_equal(np.isnan(confirmed), valid == 0)
                or not np.array_equal(complete, np.where(valid == 1440, confirmed, np.nan), equal_nan=True)
                or not np.isfinite(confirmed[valid > 0]).all()
                or np.any((confirmed < 0) | (confirmed > daylight) | (confirmed > valid))):
            raise ValueError("Invalid daily sunlight minutes or NoData")


def prepare(manifest_path, output):
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    day = manifest["total"]
    start, end = map(datetime.fromisoformat, (day["start"], day["end"]))
    daylight = manifest["daylightMinutes"]
    if (manifest["timezone"] != "Asia/Seoul" or not manifest["fullDay"]
            or start.utcoffset() != timedelta(hours=9) or end.utcoffset() != start.utcoffset()
            or start.hour or start.minute or start.second or start.microsecond
            or end - start != timedelta(days=1)
            or day["raster"] != "total.tif" or not 0 <= daylight <= 1440):
        raise ValueError("Expected one complete Seoul calendar day")
    original = manifest_path.parent / "total.tif"
    output.mkdir()
    encoded = output / "sunlight.tmp.tif"
    try:
        with rasterio.open(original) as source:
            if (source.descriptions != BANDS or source.units != ("min",) * 3
                    or source.dtypes != ("float32",) * 3
                    or not all(value is not None and np.isnan(value) for value in source.nodatavals)
                    or source.crs != CRS.from_string(manifest["crs"])
                    or list(source.transform)[:6] != manifest["transform"]):
                raise ValueError("Unexpected daily GeoTIFF samples or grid")
            copy_raster(source, encoded, driver="COG", compress="DEFLATE", overviews="NONE")
            with rasterio.open(encoded) as cog:
                verify_pixels(source, cog, daylight)
            record = {key: manifest[key] for key in (
                "analysisId", "mountainId", "terrainVersion", "trailSha256", "dsmSha256",
                "crs", "transform", "daylightMinutes",
            )}
            record.update(simulationDate=start.date().isoformat(), format="COG",
                          originalSha256=sha256(original), sha256=sha256(encoded),
                          sizeBytes=encoded.stat().st_size, width=source.width, height=source.height,
                          extent=list(source.bounds), pixelSize=list(source.res),
                          nodata="NaN", unit="min", bands=BANDS)
        encoded.replace(output / "sunlight.tif")
    finally:
        encoded.unlink(missing_ok=True)
    write_json(output / "raster.json", record)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sunlight-manifest", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    prepare(args.sunlight_manifest, args.out)
