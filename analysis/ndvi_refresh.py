"""Core Sentinel-2 NDVI calculations; inputs are already aligned to one grid."""

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.enums import Resampling
from rasterio.vrt import WarpedVRT
from rasterio.warp import reproject, transform_geom
from rasterio.windows import from_bounds, transform as window_transform, Window
from rasterio.io import MemoryFile
from rasterio.shutil import copy as copy_raster
from datetime import datetime
import math
import os
import json
import tempfile
from pathlib import Path

# Sentinel-2 SCL: vegetation, bare soil and water are usable observations.
VALID_SCL = (4, 5, 6)


def align_quality_mask(source, source_transform, source_crs, shape, transform, crs):
    """Align categorical SCL values; zero is the SCL NoData class."""
    output = np.zeros(shape, dtype=source.dtype)
    reproject(source, output, src_transform=source_transform, src_crs=source_crs,
              dst_transform=transform, dst_crs=crs, resampling=Resampling.nearest,
              src_nodata=0, dst_nodata=0)
    return output


def compute_ndvi(red, nir, valid, eps=1e-10):
    red = np.asarray(red, dtype=np.float64)
    nir = np.asarray(nir, dtype=np.float64)
    valid = np.asarray(valid, dtype=bool)
    if red.shape != nir.shape or red.shape != valid.shape:
        raise ValueError("Band and mask shapes must match")
    denominator = nir + red
    usable = valid & np.isfinite(red) & np.isfinite(nir) & (np.abs(denominator) > eps)
    result = np.full(red.shape, np.nan, dtype=np.float64)
    np.divide(nir - red, denominator, out=result, where=usable)
    return result


def evaluate(red, nir, scl, aoi, red_valid, nir_valid, red_scale, red_offset, nir_scale, nir_offset):
    """Report quality against every AOI pixel, including pixels outside the source."""
    arrays = [np.asarray(x) for x in (red, nir, scl, aoi, red_valid, nir_valid)]
    if len({x.shape for x in arrays}) != 1:
        raise ValueError("All inputs must use the same grid")
    red, nir, scl, aoi, red_valid, nir_valid = arrays
    aoi = aoi.astype(bool)
    target = int(aoi.sum())
    if not target:
        raise ValueError("AOI contains no target pixels")
    observed = aoi & red_valid.astype(bool) & nir_valid.astype(bool) & (scl != 0)
    quality = observed & np.isin(scl, VALID_SCL)
    result = compute_ndvi(red.astype(float) * red_scale + red_offset,
                          nir.astype(float) * nir_scale + nir_offset, quality)
    finite = np.isfinite(result)
    outside = finite & ((result < -1) | (result > 1))
    return result, {"aoi_pixels": target, "observed_pixels": int(observed.sum()),
                    "quality_pixels": int(quality.sum()), "ndvi_pixels": int(finite.sum()),
                    "quality_ratio": int(quality.sum()) / target,
                    "ndvi_ratio": int(finite.sum()) / target,
                    "out_of_range_pixels": int(outside.sum()),
                    "scl_valid_classes": list(VALID_SCL)}


def process_candidate(item, aoi):
    """Read an entire AOI on the B04 grid, retaining cells outside the source."""
    assets = item["assets"]
    red_asset, nir_asset, scl_asset = (assets[name] for name in ("red", "nir", "scl"))
    red_band, nir_band = red_asset["raster:bands"][0], nir_asset["raster:bands"][0]
    red_offset, nir_offset = red_band["offset"], nir_band["offset"]
    if (item.get("_ridge_provider") == "earth-search"
            and item.get("properties", {}).get("earthsearch:boa_offset_applied") is True):
        # Earth Search COGs may be harmonized while raster:bands still advertises -0.1.
        red_offset = nir_offset = 0.0
    scales = [red_band["scale"], red_offset, nir_band["scale"], nir_offset]
    if not all(math.isfinite(float(v)) for v in scales):
        raise ValueError("Invalid reflectance scale or offset")
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), rasterio.open(red_asset["href"]) as red:
        if not red.crs or not red.crs.is_projected or red.transform.b != 0 or red.transform.d != 0:
            raise ValueError("Expected a north-up projected B04 grid")
        geom = transform_geom("EPSG:4326", red.crs, aoi)
        from rasterio.features import bounds
        window = from_bounds(*bounds(geom), transform=red.transform)
        col, row = math.floor(window.col_off), math.floor(window.row_off)
        width = math.ceil(window.col_off + window.width) - col
        height = math.ceil(window.row_off + window.height) - row
        if width < 1 or height < 1 or width * height > 20_000_000:
            raise ValueError("Invalid or excessively large AOI grid")
        window = Window(col, row, width, height)
        transform = window_transform(window, red.transform)
        target = geometry_mask([geom], (height, width), transform, invert=True)
        red_values = red.read(1, window=window, boundless=True, masked=True)
        with rasterio.open(nir_asset["href"]) as nir, rasterio.open(scl_asset["href"]) as scl:
            options = dict(crs=red.crs, transform=transform, width=width, height=height,
                           resampling=Resampling.nearest, nodata=0)
            with WarpedVRT(nir, **options) as nv, WarpedVRT(scl, **options) as sv:
                nir_values = nv.read(1, masked=True)
                scl_values = sv.read(1, masked=True).filled(0)
        ndvi, report = evaluate(red_values.filled(0), nir_values.filled(0), scl_values, target,
                                ~np.ma.getmaskarray(red_values), ~np.ma.getmaskarray(nir_values), *scales)
        return ndvi, report, red.crs, transform


def rank_candidates(aoi, items, start, end, minimum_quality):
    """Return a ranked list with rejected and failed candidates retained in the report."""
    if not 0 < minimum_quality <= 1:
        raise ValueError("minimum_quality must be in (0, 1]")
    midpoint = start + (end - start) / 2
    reports = []
    best = None
    def order(r):
        return (r["status"] != "accepted", -r.get("ndvi_ratio", r.get("quality_ratio", 0)),
                r.get("distance_seconds", float("inf")), r["provider"] or "",
                r["collection"] or "", r["id"] or "")
    for item in items:
        row = {"id": item.get("id"), "collection": item.get("collection"),
               "provider": item.get("_ridge_provider"), "status": "rejected"}
        try:
            observed = datetime.fromisoformat(item["properties"]["datetime"].replace("Z", "+00:00"))
            if not start <= observed <= end:
                raise ValueError("outside requested period")
            ndvi, quality, crs, transform = process_candidate(item, aoi)
            row.update(quality)
            row["distance_seconds"] = abs((observed - midpoint).total_seconds())
            if quality["ndvi_pixels"] / quality["aoi_pixels"] < minimum_quality:
                row["reason"] = "insufficient AOI quality"
            elif quality["out_of_range_pixels"]:
                row["reason"] = "NDVI outside physical range"
            else:
                row.update(status="accepted", observed=observed.isoformat(),
                           data=(ndvi, crs, transform))
                if best is None or order(row) < order(best):
                    if best is not None:
                        best.pop("data", None)
                    best = row
                else:
                    row.pop("data")
        except (ValueError, KeyError, OSError, rasterio.errors.RasterioError) as error:
            row["reason"] = type(error).__name__
        reports.append(row)
    reports.sort(key=order)
    return reports


def write_cog(path, values, crs, transform):
    """Write numeric float32 NDVI with an explicit NoData value."""
    values = np.where(np.isfinite(values), values, -9999).astype("float32")
    with MemoryFile() as mem:
        with mem.open(driver="GTiff", width=values.shape[1], height=values.shape[0], count=1,
                      dtype="float32", crs=crs, transform=transform, nodata=-9999) as dst:
            dst.write(values, 1)
        with mem.open() as src:
            copy_raster(src, path, driver="COG", compress="DEFLATE", overview_resampling="average")


def refresh_season(aoi, items, start, end, minimum_quality, output):
    """Stage a candidate COG and quality report; never modify a published asset."""
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    ranked = rank_candidates(aoi, items, start, end, minimum_quality)
    winner = next((row for row in ranked if row["status"] == "accepted"), None)
    report = {"start": start.isoformat(), "end": end.isoformat(),
              "minimum_quality": minimum_quality,
              "selected": winner["id"] if winner else None,
              "selected_provider": winner.get("provider") if winner else None,
              "selected_collection": winner.get("collection") if winner else None,
              "candidates": [{k: v for k, v in row.items() if k != "data"} for row in ranked]}
    if winner:
        fd, temporary = tempfile.mkstemp(prefix="ndvi-", suffix=".tif", dir=output)
        os.close(fd)
        try:
            write_cog(temporary, *winner["data"])
            os.replace(temporary, output / "ndvi.tif")
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
    if winner:
        (output / "quality.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    else:
        (output / "quality-failed.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report
