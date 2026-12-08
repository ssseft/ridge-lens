"""Aggregate simulated sunlight windows into versioned trail segment statistics."""

import argparse
import json
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from shapely import transform
from shapely.geometry import shape

from .segment_stats import run_psql, segment_pixels
from .terrain_input import sha256, write_json


def summarize_sunlight(src, line, buffer_m):
    _, band, target, inside = segment_pixels(src, line, buffer_m)
    usable = inside & ~np.ma.getmaskarray(band) & np.isfinite(band.data)
    count = int(target.sum())
    values = band.data[usable]
    return {
        "mean_sun_minutes": float(values.mean(dtype=np.float64)) if values.size else None,
        "coverage": values.size / count if count else None,
    }


def store(args, manifest, rows, features):
    batch = [{**row, "geometry": features[row["segment_id"]]["geometry"]} for row in rows]
    # COPY avoids Windows command-line limits. JSON is escaped once for PostgreSQL text COPY.
    payload = json.dumps({"rows": batch}, ensure_ascii=True).replace("\\", "\\\\")
    run_psql(args, """
BEGIN;
LOCK TABLE trail_segments IN SHARE MODE;
CREATE TEMP TABLE sunlight_payload (data jsonb) ON COMMIT DROP;
COPY sunlight_payload FROM STDIN;
""" + payload + r"""
\.
CREATE TEMP TABLE sunlight_batch ON COMMIT DROP AS
SELECT x.* FROM sunlight_payload p CROSS JOIN LATERAL jsonb_to_recordset(p.data->'rows') AS x (
    segment_id bigint, window_start timestamptz, window_end timestamptz,
    mean_sun_minutes double precision, coverage double precision, geometry jsonb
);
SELECT count(*) = (
    SELECT count(*) FROM trail_segments WHERE mountain_id = :'mountain_id'
) AND count(*) = (SELECT count(DISTINCT segment_id) FROM sunlight_batch) AS valid
FROM (
    SELECT DISTINCT t.id
    FROM trail_segments t JOIN sunlight_batch b ON b.segment_id = t.id
    WHERE t.mountain_id = :'mountain_id'
      AND ST_HausdorffDistance(t.geom, ST_GeomFromGeoJSON(b.geometry)) < 1e-12
) matched
\gset
\if :valid
INSERT INTO segment_sunlight (
    analysis_id, segment_id, window_start, window_end, mean_sun_minutes,
    coverage, terrain_version, trail_signature
)
SELECT :'analysis_id', b.segment_id, b.window_start, b.window_end, b.mean_sun_minutes,
       b.coverage, :'terrain_version', md5(t.source_version || ST_AsEWKB(t.geom)::text)
FROM sunlight_batch b JOIN trail_segments t ON t.id = b.segment_id
ON CONFLICT DO NOTHING;
COMMIT;
\else
ROLLBACK;
DO $$ BEGIN RAISE EXCEPTION 'Trail snapshot differs from PostGIS'; END $$;
\endif
""", analysis_id=manifest["analysisId"], terrain_version=manifest["terrainVersion"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sunlight-manifest", required=True, type=Path)
    parser.add_argument("--trails", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--store", action="store_true")
    args = parser.parse_args()
    m = json.loads(args.sunlight_manifest.read_text(encoding="utf-8"))
    args.mountain_id = m["mountainId"]
    if sha256(args.trails) != m["trailSha256"]:
        parser.error("Trail snapshot must match the terrain input")
    trails = json.loads(args.trails.read_text(encoding="utf-8-sig"))["features"]
    features = {str(f["id"]): f for f in trails}
    if not features or len(trails) != len(features):
        parser.error("Expected unique trail IDs")
    project = Transformer.from_crs(4326, m["crs"], always_xy=True)
    lines = {key: transform(shape(f["geometry"]), project.transform, interleaved=False)
             for key, f in features.items()}
    rows = []
    windows = {(window["start"], window["end"]): window for window in [*m["windows"], m["total"]]}
    for (start, end), window in windows.items():
        with rasterio.open(args.sunlight_manifest.parent / window["raster"]) as src:
            for key, line in lines.items():
                rows.append({"segment_id": key, "window_start": start, "window_end": end,
                             **summarize_sunlight(src, line, m["bufferM"])})
    args.out.mkdir(parents=True, exist_ok=True)
    file = args.out / f"segment-sunlight-{m['analysisId']}.json"
    write_json(file, {"analysisId": m["analysisId"], "terrainVersion": m["terrainVersion"], "rows": rows})
    if args.store:
        store(args, m, rows, features)
    print(file)


if __name__ == "__main__":
    main()
