"""Compute buffer-based NDVI statistics for trail segments."""

import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import geometry_mask, geometry_window
from shapely import transform
from shapely.geometry import mapping, shape


def summarize_segment(src, projected_line, buffer_m, quality_mask=None):
    buffered = projected_line.buffer(buffer_m)
    window = geometry_window(src, [mapping(buffered)], boundless=True)
    values = src.read(1, window=window, boundless=True, masked=False)
    target = geometry_mask(
        [mapping(buffered)], values.shape, src.window_transform(window), invert=True
    )
    row, col = np.indices(values.shape)
    row += int(window.row_off)
    col += int(window.col_off)
    inside = target & (row >= 0) & (row < src.height) & (col >= 0) & (col < src.width)
    numeric = inside & np.isfinite(values)
    if src.nodata is not None:
        numeric &= values != src.nodata
    n_numeric = int(numeric.sum())
    if quality_mask is None:
        valid = None
        mean_values = values[numeric]
        status = "unknown"
    else:
        qa = np.asarray(quality_mask, dtype=bool)
        if qa.shape != values.shape:
            raise ValueError("quality_mask must match the cropped raster window")
        numeric &= qa
        valid = int(numeric.sum())
        mean_values = values[numeric]
        status = "verified"
    total = int(target.sum())
    return {
        "nTarget": total,
        "nInside": int(inside.sum()),
        "nNumeric": n_numeric,
        "nValid": valid,
        "numericCoverage": n_numeric / total if total else None,
        "validCoverage": valid / total if valid is not None and total else None,
        "mean": float(mean_values.mean()) if mean_values.size else None,
        "qualityMaskStatus": status,
        "meanStatus": status if valid is not None else "provisional",
    }


def compute(raster_path, trails_path, buffer_m):
    with trails_path.open(encoding="utf-8") as stream:
        trails = json.load(stream)
    digest = hashlib.sha256()
    with raster_path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    with rasterio.open(raster_path) as src:
        if not src.crs or not src.crs.is_projected:
            raise ValueError("Raster CRS must be projected in meters")
        to_raster = Transformer.from_crs("EPSG:4326", src.crs, always_xy=True)
        config = json.dumps(
            {"bufferM": buffer_m, "algorithmVersion": "ndvi-buffer-v1"},
            sort_keys=True,
            separators=(",", ":"),
        )
        rows = []
        for feature in trails["features"]:
            segment_id = feature.get("id") or feature.get("properties", {}).get("id")
            if segment_id is None:
                raise ValueError("Every trail feature needs a stable id")
            line = transform(
                shape(feature["geometry"]),
                lambda coordinates: np.column_stack(
                    to_raster.transform(coordinates[:, 0], coordinates[:, 1])
                ),
            )
            stats = summarize_segment(src, line, buffer_m)
            rows.append(
                {
                    "segmentId": str(segment_id),
                    "assetSha256": digest.hexdigest(),
                    "algorithmVersion": "ndvi-buffer-v1",
                    "configHash": hashlib.sha256(config.encode()).hexdigest(),
                    **stats,
                }
            )
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raster", required=True, type=Path)
    parser.add_argument("--trails", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--buffer-m", type=float, default=30)
    args = parser.parse_args()
    rows = compute(args.raster, args.trails, args.buffer_m)
    args.out.mkdir(parents=True, exist_ok=True)
    output = args.out / f"segment-stats-{args.raster.stem}.csv"
    with output.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    print(output)


if __name__ == "__main__":
    main()
