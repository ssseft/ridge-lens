"""Inspect a numeric NDVI GeoTIFF and classify trail coverage by its footprint."""

import argparse
import csv
import hashlib
import json
from collections import Counter
from datetime import date
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from shapely import transform
from shapely.geometry import Polygon, shape

COVERAGE_CLASSES = ("full", "partial", "none")
COVERAGE_RULE = (
    "Full includes lines on the footprint boundary. Partial requires a "
    "positive intersection length. An isolated point of contact counts as none."
)


def classify_coverage(line, footprint):
    if footprint.covers(line):
        return "full"
    if line.intersection(footprint).length > 0:
        return "partial"
    return "none"


def read_band(dataset):
    counts = Counter()
    samples = {}
    minimum, maximum = None, None

    for _, window in dataset.block_windows(1):
        values = dataset.read(1, window=window)
        masked = dataset.read_masks(1, window=window) == 0
        nodata = np.zeros(values.shape, dtype=bool)
        if dataset.nodata is not None:
            nodata = (
                np.isnan(values) if np.isnan(dataset.nodata) else values == dataset.nodata
            )
        finite = np.isfinite(values)
        usable = ~(masked | nodata) & finite
        out_of_range = usable & ((values < -1) | (values > 1))
        counts.update(
            total=values.size,
            masked=int(masked.sum()),
            nodata=int(nodata.sum()),
            unmasked_nonfinite=int((~(masked | nodata) & ~finite).sum()),
            numeric=int(usable.sum()),
            outside_ndvi_range=int(out_of_range.sum()),
            valid_zero=int((usable & (values == 0)).sum()),
        )
        if usable.any():
            numeric = values[usable]
            window_min, window_max = float(numeric.min()), float(numeric.max())
            minimum = window_min if minimum is None else min(minimum, window_min)
            maximum = window_max if maximum is None else max(maximum, window_max)

        valid_ndvi = usable & ~out_of_range
        candidates = (
            ("near_zero", valid_ndvi, np.abs(values)),
            ("positive", valid_ndvi & (values > 0), -values),
            ("missing", ~usable, None),
        )
        for label, eligible, rank in candidates:
            if (label == "missing" and label in samples) or not eligible.any():
                continue
            flat = np.flatnonzero(eligible)
            best = flat[0] if rank is None else flat[np.argmin(rank.flat[flat])]
            row, col = np.unravel_index(best, values.shape)
            values_rank = 0 if rank is None else float(rank[row, col])
            cell = (values_rank, int(window.row_off) + int(row), int(window.col_off) + int(col))
            if label not in samples or cell < samples[label]:
                samples[label] = cell

    return dict(counts, minimum=minimum, maximum=maximum), samples


def inspect_asset(path):
    with path.open("rb") as source:
        checksum = hashlib.file_digest(source, "sha256").hexdigest()
    with rasterio.open(path) as dataset:
        if dataset.count != 1 or dataset.crs is None:
            raise ValueError(f"{path.name}: expected a single band with a declared CRS")

        width, height = dataset.width, dataset.height
        affine = dataset.transform
        footprint = Polygon(
            [affine * pixel for pixel in ((0, 0), (width, 0), (width, height), (0, height))]
        )
        if footprint.is_empty or not footprint.is_valid or footprint.area == 0:
            raise ValueError(f"{path.name}: invalid affine footprint")

        to_wgs84 = Transformer.from_crs(dataset.crs, "EPSG:4326", always_xy=True)
        stats, sample_cells = read_band(dataset)
        sample_cells["outside"] = (0, height, width // 2)
        samples = {}
        for label, (_, row, col) in sample_cells.items():
            x, y = dataset.xy(row, col)
            sample = {
                "row": row,
                "column": col,
                "xy": [x, y],
                "longitude_latitude": to_wgs84.transform(x, y),
                "value": None,
            }
            if label != "outside":
                sample_window = rasterio.windows.Window(col, row, 1, 1)
                raw_value = float(dataset.read(1, window=sample_window)[0, 0])
                sample["raw_value"] = raw_value if np.isfinite(raw_value) else str(raw_value)
                if label != "missing":
                    sample["value"] = raw_value
            samples[label] = sample

        nodata = dataset.nodata
        if nodata is not None and not np.isfinite(nodata):
            nodata = str(nodata)
        metadata = {
            "filename": path.name,
            "sha256": checksum,
            "crs": dataset.crs.to_string(),
            "crs_wkt": dataset.crs.to_wkt(),
            "affine": list(affine)[:6],
            "affine_order": ["a", "b", "c", "d", "e", "f"],
            "shape": [height, width],
            "width": width,
            "height": height,
            "pixel_size": list(dataset.res),
            "sensor_resolution": None,
            "band_count": dataset.count,
            "dtypes": dataset.dtypes,
            "nodata": nodata,
            "mask_flags": [flag.name for flag in dataset.mask_flag_enums[0]],
            "quality_mask_status": "unknown",
            "quality_mask_evidence": None,
            "footprint": footprint.__geo_interface__,
            "band_stats": stats,
            "samples": samples,
        }
        return metadata, footprint


def read_trails(path, mountain_id):
    with path.open(encoding="utf-8-sig") as source:
        collection = json.load(source)
    if collection.get("type") != "FeatureCollection":
        raise ValueError("Trails must be a WGS84 GeoJSON FeatureCollection")

    trails = {}
    mountains = set()
    for feature in collection["features"]:
        segment_id = feature.get("id")
        if not isinstance(segment_id, str) or not segment_id or segment_id in trails:
            raise ValueError(f"Missing, non-string or duplicate segment ID: {segment_id!r}")
        line = shape(feature["geometry"])
        if line.geom_type not in ("LineString", "MultiLineString") or line.is_empty or not line.is_valid:
            raise ValueError(f"Invalid trail geometry: {segment_id}")
        west, south, east, north = line.bounds
        if not (-180 <= west <= east <= 180 and -90 <= south <= north <= 90):
            raise ValueError(f"Trail geometry must use WGS84 longitude/latitude: {segment_id}")
        trails[segment_id] = line
        if feature.get("properties", {}).get("mountainId"):
            mountains.add(feature["properties"]["mountainId"])
    if not trails or len(mountains) > 1 or (mountains and mountain_id not in mountains):
        raise ValueError("Trail features must describe one requested mountain")
    return trails


def write_json(path, document):
    with path.open("w", encoding="utf-8") as output:
        json.dump(document, output, indent=2, ensure_ascii=False, allow_nan=False)
        output.write("\n")


def audit(
    rasters,
    observed_on,
    trails_path,
    mountain_id,
    source_version,
    out,
    quality_mask_status,
    quality_mask_evidence,
    source_label=None,
    season=None,
    season_year=None,
):
    trails = read_trails(trails_path, mountain_id)
    results = {}
    common_full = set(trails)
    all_none = set(trails)
    for path, observed in zip(rasters, observed_on, strict=True):
        metadata, footprint = inspect_asset(path)
        asset_id = f"ndvi-{observed}-{metadata['sha256'][:16]}"
        if asset_id in results:
            raise ValueError(f"Duplicate input asset: {asset_id}")
        project = Transformer.from_crs("EPSG:4326", metadata["crs_wkt"], always_xy=True)
        by_class = {label: [] for label in COVERAGE_CLASSES}
        directory = out if len(rasters) == 1 else out / asset_id
        directory.mkdir(parents=True, exist_ok=True)
        with (directory / "segment-coverage.csv").open("w", encoding="utf-8", newline="") as output:
            csv_writer = csv.writer(output)
            csv_writer.writerow(("asset_id", "segment_id", "coverage_class", "source_version"))
            for segment_id, line in trails.items():
                projected = transform(line, project.transform, interleaved=False)
                coverage = classify_coverage(projected, footprint)
                by_class[coverage].append(segment_id)
                csv_writer.writerow((asset_id, segment_id, coverage, source_version))

        counts = {label: len(ids) for label, ids in by_class.items()}
        metadata.update(
            asset_id=asset_id,
            observed_on=observed.isoformat(),
            mountain_id=mountain_id,
            source_version=source_version,
            quality_mask_status=quality_mask_status,
            quality_mask_evidence=quality_mask_evidence,
            coverage_counts=counts,
        )
        if source_label:
            metadata["source_label"] = source_label
        if season is not None:
            metadata["season"] = season
        if season_year is not None:
            metadata["season_year"] = season_year
        write_json(directory / "asset.json", metadata)
        results[asset_id] = {"counts": counts, "ids": by_class}
        common_full.intersection_update(by_class["full"])
        all_none.intersection_update(by_class["none"])

    summary = {
        "mountain_id": mountain_id,
        "source_version": source_version,
        "segment_count": len(trails),
        "coverage_rule": COVERAGE_RULE,
        "assets": results,
        "full_in_every_asset": [key for key in trails if key in common_full],
        "not_full_in_at_least_one_asset": [key for key in trails if key not in common_full],
        "none_in_every_asset": [key for key in trails if key in all_none],
    }
    write_json(out / "coverage-summary.json", summary)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raster", type=Path, action="append", required=True)
    parser.add_argument("--observed-on", type=date.fromisoformat, action="append", required=True)
    parser.add_argument("--trails", type=Path, required=True)
    parser.add_argument("--mountain-id", required=True)
    parser.add_argument("--source-version")
    parser.add_argument("--source-label", help="Public name of the source shown in RidgeLens")
    parser.add_argument("--season", choices=("spring", "summer", "autumn", "winter"))
    parser.add_argument("--season-year", type=int, metavar="YEAR")
    parser.add_argument(
        "--quality-mask-status",
        choices=("unknown", "not_applied", "applied"),
        default="unknown",
    )
    parser.add_argument("--quality-mask-evidence")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if len(args.raster) != len(args.observed_on):
        parser.error("provide one --observed-on per --raster in the same order")
    if args.season_year is not None and not 1 <= args.season_year <= 9999:
        parser.error("--season-year must be between 1 and 9999")
    try:
        summary = audit(
            args.raster,
            args.observed_on,
            args.trails,
            args.mountain_id,
            args.source_version,
            args.out,
            args.quality_mask_status,
            args.quality_mask_evidence,
            args.source_label,
            args.season,
            args.season_year,
        )
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, f"NDVI audit failed: {error}\n")
    for asset_id, result in summary["assets"].items():
        print(f"{asset_id}: {result['counts']}")
    outside_common_full = len(summary["not_full_in_at_least_one_asset"])
    print(f"Not fully covered by every asset: {outside_common_full}/{summary['segment_count']}")


if __name__ == "__main__":
    main()
