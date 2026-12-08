"""Compute buffer-based NDVI statistics for trail segments."""

import argparse
import csv
import hashlib
import io
import json
import math
import subprocess
from pathlib import Path
from uuid import UUID

import numpy as np
import rasterio
from pyproj import CRS, Transformer
from rasterio.features import geometry_mask, geometry_window
from shapely import transform
from shapely.geometry import mapping, shape


ALGORITHM_VERSION = "ndvi-buffer-v3"
SNAPSHOT_SQL = """
WITH snapshot AS (
    SELECT jsonb_build_object(
        'assetId', a.asset_id, 'assetSha256', trim(a.sha256),
        'assetVersion', a.version, 'observedOn', a.observed_on,
        'assetQualityStatus', a.quality_status,
        'features', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', t.id::text, 'sourceDataset', t.source_dataset,
                'sourceVersion', t.source_version, 'geometry', ST_AsGeoJSON(t.geom, 17)::jsonb
            ) ORDER BY t.id)
            FROM trail_segments t WHERE t.mountain_id = m.mountain_id
        ), '[]'::jsonb)
    ) AS payload
    FROM raster_assets a JOIN mountain_raster_assets m USING (asset_id)
    WHERE a.asset_id = :'asset_id'::uuid AND m.mountain_id = :'mountain_id'
      AND a.dataset_key = 'NDVI'
)
"""


def segment_pixels(src, projected_line, buffer_m):
    buffered = projected_line.buffer(buffer_m)
    window = geometry_window(src, [mapping(buffered)], boundless=True)
    boundless = (window.row_off < 0 or window.col_off < 0 or
                 window.row_off + window.height > src.height or
                 window.col_off + window.width > src.width)
    band = src.read(1, window=window, boundless=boundless, masked=True)
    values = band.data
    target = geometry_mask(
        [mapping(buffered)], values.shape, src.window_transform(window),
        invert=True, all_touched=False,
    )
    row, col = np.indices(values.shape)
    row += int(window.row_off)
    col += int(window.col_off)
    inside = target & (row >= 0) & (row < src.height) & (col >= 0) & (col < src.width)
    return window, band, target, inside


def summarize_segment(src, projected_line, buffer_m, quality_mask=None, *, quality_applied=False):
    _, band, target, inside = segment_pixels(src, projected_line, buffer_m)
    values = band.data
    numeric = inside & ~np.ma.getmaskarray(band) & np.isfinite(values)
    if src.nodata is not None:
        numeric &= values != src.nodata
    n_numeric = int(numeric.sum())
    if ((values[numeric] < -1) | (values[numeric] > 1)).any():
        raise ValueError("Numeric NDVI values must be in [-1, 1]")
    if quality_mask is None:
        valid = n_numeric if quality_applied else None
        mean_values = values[numeric]
    else:
        qa = np.asarray(quality_mask, dtype=bool)
        if qa.shape != values.shape:
            raise ValueError("quality_mask must match the cropped raster window")
        usable = numeric & qa
        valid = int(usable.sum())
        mean_values = values[usable]
    status = "unknown" if valid is None else "verified"
    mean_status = "provisional" if valid is None else "verified"
    total = int(target.sum())
    n_inside = int(inside.sum())
    missing_reason = None
    if not mean_values.size:
        if not total:
            missing_reason = "no_target_pixels"
        elif not n_inside:
            missing_reason = "outside_raster"
        elif not n_numeric:
            missing_reason = "no_numeric_pixels"
        else:
            missing_reason = "no_qa_passed_pixels"
    return {
        "nTarget": total,
        "nInside": n_inside,
        "nNumeric": n_numeric,
        "nValid": valid,
        "numericCoverage": n_numeric / total if total else None,
        "validCoverage": valid / total if valid is not None and total else None,
        "mean": float(mean_values.mean(dtype=np.float64)) if mean_values.size else None,
        "qualityMaskStatus": status,
        "meanStatus": "unavailable" if missing_reason else mean_status,
        "missingReason": missing_reason,
    }


def compute(raster_path, trails, buffer_m, asset=None):
    if not math.isfinite(buffer_m) or buffer_m <= 0:
        raise ValueError("Buffer must be positive and finite")
    with raster_path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if asset and digest != asset["assetSha256"]:
        raise ValueError("TIFF checksum does not match the registered asset")
    features = trails["features"]
    quality_applied = asset is not None and asset.get("assetQualityStatus") == "APPLIED"
    if not features:
        raise ValueError("No trail segments to analyze")
    config = json.dumps(
        {
            "bufferM": buffer_m,
            "algorithmVersion": ALGORITHM_VERSION,
            "qualityApplied": quality_applied,
            "trailSnapshot": hashlib.sha256(
                json.dumps(features, sort_keys=True, separators=(",", ":")).encode()
            ).hexdigest(),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    config_hash = hashlib.sha256(config.encode()).hexdigest()
    # Use only metadata and masks stored in the checksummed TIFF.
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), rasterio.open(raster_path) as src:
        crs = CRS.from_wkt(src.crs.to_wkt()) if src.crs else None
        if not crs or not crs.is_projected or any(
            axis.unit_conversion_factor != 1 for axis in crs.axis_info[:2]
        ):
            raise ValueError("Raster CRS must be projected in meters")
        to_raster = Transformer.from_crs("EPSG:4326", src.crs, always_xy=True)
        rows = []
        seen = set()
        for feature in features:
            segment_id = feature.get("id") or feature.get("properties", {}).get("id")
            if segment_id is None or str(segment_id) in seen:
                raise ValueError("Every trail feature needs a unique stable id")
            seen.add(str(segment_id))
            geometry = shape(feature["geometry"])
            if (
                geometry.is_empty
                or not geometry.is_valid
                or geometry.geom_type not in {"LineString", "MultiLineString"}
            ):
                raise ValueError(f"Invalid trail geometry for segment {segment_id}")
            line = transform(
                geometry,
                lambda coordinates: np.column_stack(
                    to_raster.transform(coordinates[:, 0], coordinates[:, 1])
                ),
            )
            stats = summarize_segment(src, line, buffer_m, quality_applied=quality_applied)
            rows.append(
                {
                    "segmentId": str(segment_id),
                    "assetId": asset["assetId"] if asset else None,
                    "observedOn": asset["observedOn"] if asset else None,
                    "assetVersion": asset["assetVersion"] if asset else None,
                    "assetSha256": digest,
                    "trailSourceDataset": feature.get("sourceDataset"),
                    "trailSourceVersion": feature.get("sourceVersion"),
                    "bufferM": buffer_m,
                    "algorithmVersion": ALGORITHM_VERSION,
                    "configHash": config_hash,
                    **stats,
                }
            )
    return rows


def run_psql(args, sql, *, capture=False, **variables):
    command = [
        "docker", "compose", "exec", "-T", "db", "sh", "-c",
        'export PGCLIENTENCODING=UTF8; exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"',
        "sh", "-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1", "-f", "-",
    ]
    for name, value in {
        "mountain_id": args.mountain_id, "asset_id": getattr(args, "asset_id", None), **variables,
    }.items():
        command.extend(["-v", f"{name}={value}"])
    result = subprocess.run(
        command, input=sql.encode(), stdout=subprocess.PIPE if capture else None, check=True
    )
    return result.stdout.decode() if capture else None


def load_snapshot(args):
    output = run_psql(
        args,
        SNAPSHOT_SQL + "SELECT jsonb_build_array(payload, md5(payload::text)) FROM snapshot;",
        capture=True,
    )
    if not output.strip():
        raise ValueError("NDVI asset is not registered for the selected mountain")
    return json.loads(output)


def store_stats(args, rows, snapshot_hash, *, activate=False):
    payload = io.StringIO(newline="")
    fields = (
        "segmentId", "assetId", "algorithmVersion", "configHash",
        "nTarget", "nInside", "nNumeric", "nValid", "numericCoverage", "validCoverage",
        "mean", "qualityMaskStatus", "meanStatus",
    )
    writer = csv.writer(payload, lineterminator="\n")
    writer.writerows([row[field] for field in fields] for row in rows)
    sql = (
        "BEGIN;\n"
        "LOCK TABLE trail_segments, raster_assets, mountain_raster_assets IN SHARE MODE;\n"
        + SNAPSHOT_SQL
        + """
SELECT EXISTS (SELECT 1 FROM snapshot WHERE md5(payload::text) = :'snapshot_hash') AS unchanged
\\gset
\\if :unchanged
CREATE TEMP TABLE stats_batch (LIKE segment_ndvi_stats INCLUDING DEFAULTS) ON COMMIT DROP;
COPY stats_batch (
    segment_id, asset_id, algorithm_version, config_hash, n_target, n_inside,
    n_numeric, n_valid, numeric_coverage, valid_coverage, mean_ndvi, quality_mask_status, mean_status
) FROM STDIN WITH (FORMAT csv);
"""
        + payload.getvalue()
        + """\\.
INSERT INTO segment_ndvi_stats SELECT * FROM stats_batch
ON CONFLICT (segment_id, asset_id, algorithm_version, config_hash) DO NOTHING;
"""
        + ("""
INSERT INTO active_segment_ndvi (mountain_id, asset_id, algorithm_version, config_hash)
SELECT :'mountain_id', asset_id, :'algorithm_version', :'config_hash'
FROM mountain_raster_assets WHERE mountain_id=:'mountain_id' AND asset_id=:'asset_id' AND published
  AND NOT EXISTS (SELECT 1 FROM analysis_publications WHERE scope = 'NDVI/' || mountain_id || '/' || asset_id)
ON CONFLICT (mountain_id, asset_id) DO UPDATE
SET (algorithm_version, config_hash) = (EXCLUDED.algorithm_version, EXCLUDED.config_hash);
""" if activate else "")
        + """
COMMIT;
\\else
DO $$ BEGIN RAISE EXCEPTION 'Registered asset or trail snapshot changed during analysis'; END $$;
\\endif
"""
    )
    run_psql(
        args, sql, snapshot_hash=snapshot_hash,
        algorithm_version=rows[0]["algorithmVersion"], config_hash=rows[0]["configHash"],
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raster", required=True, type=Path)
    parser.add_argument("--trails", type=Path, help="GeoJSON input for offline CSV calculation")
    parser.add_argument("--mountain-id", help="Mountain ID for analysis from PostGIS")
    parser.add_argument("--asset-id", type=UUID, help="Registered NDVI asset UUID")
    parser.add_argument("--activate", action="store_true", help="Select this batch for the segment details API")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--buffer-m", type=float, default=30)
    args = parser.parse_args()
    registered = args.mountain_id is not None and args.asset_id is not None
    if (args.trails and (args.mountain_id or args.asset_id)) or (not args.trails and not registered):
        parser.error("Use --trails for offline calculation or --mountain-id and --asset-id to store results")
    if args.activate and not registered:
        parser.error("--activate requires a registered asset")
    try:
        if registered:
            trails, snapshot_hash = load_snapshot(args)
        else:
            trails = json.loads(args.trails.read_text(encoding="utf-8"))
        rows = compute(args.raster, trails, args.buffer_m, asset=trails if registered else None)
        args.out.mkdir(parents=True, exist_ok=True)
        output = args.out / f"segment-stats-{args.asset_id or args.raster.stem}.csv"
        with output.open("w", newline="", encoding="utf-8") as stream:
            writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)
        if registered:
            store_stats(args, rows, snapshot_hash, activate=args.activate)
        print(f"{len(rows)} segment results: {output}")
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"NDVI statistics failed: {error}\n")


if __name__ == "__main__":
    main()
