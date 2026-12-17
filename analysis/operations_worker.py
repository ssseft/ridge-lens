"""Run versioned RidgeLens intake and analysis jobs outside HTTP transactions."""
import csv
import importlib.util
import io
import json
import math
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
from uuid import UUID, uuid4

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
import rasterio
from pyproj import Transformer
from shapely.geometry import Point, box, shape
from shapely.ops import transform

from .ndvi_audit import inspect_asset
from .daily_sunlight_cog import prepare as prepare_daily_sunlight_cog
from .refresh_season import prepare_selected as prepare_selected_ndvi
from .segment_stats import compute
from .terrain_input import build_areas, sha256, write_json


ROOT = Path(os.environ.get("RIDGELENS_OPERATIONS_DIR", "/var/lib/ridgelens/operations"))
RASTERS = Path(os.environ.get("RIDGELENS_RASTER_DIR", "/var/lib/ridgelens/rasters"))
TRAIL_HASH = "md5(string_agg(id::text || ':' || source_version || ':' || ST_AsEWKB(geom)::text, ',' ORDER BY id))"


def connect():
    return psycopg.connect(row_factory=dict_row)


def claim(db):
    with db.transaction():
        job = db.execute("""
            SELECT id,attempt,state FROM analysis_jobs
            WHERE state='QUEUED' OR (state='RUNNING' AND lease_until < now())
            ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1
            """).fetchone()
        if not job:
            return None
        if job["state"] == "RUNNING":
            db.execute("UPDATE analysis_attempts SET finished_at=now(),outcome='EXPIRED' WHERE job_id=%s AND attempt=%s",
                       (job["id"], job["attempt"]))
        token = uuid4()
        db.execute("""
            UPDATE analysis_jobs SET state='RUNNING', attempt=attempt+1, token=%s, lease_until=now()+interval '45 seconds',updated_at=now()
            WHERE id=%s
            """, (token, job["id"]))
        db.execute("INSERT INTO analysis_attempts(job_id,attempt,token) VALUES(%s,%s,%s)",
                   (job["id"], job["attempt"] + 1, token))
        return job["id"], token


def renew(db, job_id, token):
    with db.transaction():
        return db.execute("""
            UPDATE analysis_jobs SET lease_until=now()+interval '45 seconds', updated_at=now()
            WHERE id=%s AND state='RUNNING' AND token=%s AND lease_until >= now()
            """, (job_id, token)).rowcount == 1


def finish(db, job_id, token, result, error):
    state = "FAILED" if error else "SUCCEEDED"
    with db.transaction():
        changed = db.execute("""
            UPDATE analysis_jobs SET state=%s,result=%s,error=%s,lease_until=NULL,updated_at=now()
            WHERE id=%s AND state='RUNNING' AND token=%s AND lease_until >= now()
            """, (state, Jsonb(result) if result else None, error, job_id, token)).rowcount
        if changed:
            db.execute("UPDATE analysis_attempts SET finished_at=now(),outcome=%s WHERE job_id=%s AND token=%s",
                       (state, job_id, token))
        return changed == 1


def trail_snapshot(db, mountain):
    db.execute("LOCK TABLE trail_segments IN SHARE MODE")
    return db.execute(f"""
        SELECT {TRAIL_HASH} AS digest, COALESCE(jsonb_agg(jsonb_build_object(
            'id',id::text,'geometry',ST_AsGeoJSON(geom,17)::jsonb,'sourceDataset',source_dataset,'sourceVersion',source_version
          ) ORDER BY id),'[]'::jsonb) AS features FROM trail_segments WHERE mountain_id=%s
        """, (mountain,)).fetchone()


def source(db, file_id):
    file_id = UUID(file_id)
    registered = db.execute("SELECT trim(sha256) AS sha256 FROM source_files WHERE id=%s", (file_id,)).fetchone()
    path = ROOT / "sources" / str(file_id)
    if not registered or not path.is_file() or sha256(path) != registered["sha256"]:
        raise ValueError("Uploaded source is missing or does not match its checksum")
    return path, registered["sha256"]


def module(name, *args):
    result = subprocess.run([sys.executable, "-m", f"analysis.{name}", *map(str, args)])
    if result.returncode:
        raise ValueError(f"Analysis step {name} failed (exit {result.returncode}); see worker logs")


def terrain_input(dir, mountain, trails, tiles):
    tile_manifest = dir / "tiles.json"
    write_json(tile_manifest, tiles)
    output = dir / "grid"
    module("terrain_input", "--mountain-id", mountain, "--trails", trails, "--tiles", tile_manifest,
           "--crs", "EPSG:5179", "--out", output)
    return output / "grid.json"


def intake(db, mountain, request, snapshot, dir):
    draft = request["draft"]
    exists = db.execute("SELECT 1 FROM mountains WHERE id=%s", (mountain,)).fetchone() is not None
    point = Point(draft["longitude"], draft["latitude"])
    for area_name in ("analysisArea", "stacSearchArea"):
        if draft.get(area_name):
            area = shape(draft[area_name])
            if area.geom_type not in {"Polygon", "MultiPolygon"} or not area.is_valid or not area.covers(point) or not box(-180, -90, 180, 90).covers(area):
                raise ValueError(f"Invalid WGS84 {area_name} or representative point outside it")
    hashes, rows, tiles, tile_metadata = {}, [], [], []
    archives = draft.get("trails") or []
    if archives:
        if snapshot["features"]:
            raise ValueError("Mountain already has a trail snapshot")
        if len({archive["sourceCode"] for archive in archives}) != len(archives):
            raise ValueError("Duplicate trail source code")
        west, south, east, north = draft["bounds"]
        if not -180 <= west < east <= 180 or not -90 <= south < north <= 90 or not box(west, south, east, north).covers(point):
            raise ValueError("Invalid trail manifest bounds")
        importer_path = Path("scripts/import-trails/import_trails.py")
        spec = importlib.util.spec_from_file_location("trail_importer", importer_path)
        importer = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(importer)
        mapping = {}
        for archive in archives:
            file_id = archive["fileId"]
            path, checks = source(db, file_id)
            hashes[file_id] = checks
            mapping[archive["sourceCode"]] = str(path)
        config = {"archives": mapping, "encoding": draft["encoding"]}
        payload = importer.prepare_payload(config, dir)
        rows = [json.loads(line[0]) for line in csv.reader(io.StringIO(payload))]
        if not rows or any(not box(west,south,east,north).covers(shape(row["geometry"])) for row in rows):
            raise ValueError("Trail geometry outside manifest bounds")
        write_json(dir / "trails.json", rows)
    for tile in draft.get("dsm") or []:
        path, checks = source(db, tile["fileId"])
        hashes[tile["fileId"]] = checks
        with rasterio.open(path) as src:
            if not src.crs or src.count != 1 or src.units[0] not in (None, "m", "metre", "meter"):
                raise ValueError("Invalid DSM CRS, band count or metre unit")
            geographic = Transformer.from_crs(src.crs, 4326, always_xy=True)
            tile_metadata.append({"id": tile["fileId"], "crs": src.crs.to_string(), "resolution": src.res,
                                  "bounds": tuple(src.bounds), "wgs84Bounds": geographic.transform_bounds(*src.bounds)})
        tiles.append({"path": str(path), "source": tile["source"], "version": tile["version"],
                      "verticalDatum": tile["verticalDatum"], "heightUnit": "m"})
    features = snapshot["features"] or [{"geometry": row["geometry"]} for row in rows]
    footprint = request.get("asset")
    ndvi_coverage = None
    if footprint and features:
        raster = raster_path(footprint)
        meta, polygon = inspect_asset(raster)
        to_wgs84 = Transformer.from_crs(meta["crs"], "EPSG:4326", always_xy=True)
        cover = transform(to_wgs84.transform, polygon)
        lines = [shape(f["geometry"]) for f in features]
        ndvi_coverage = {"full": sum(cover.covers(line) for line in lines),
                         "partial": sum(cover.intersects(line) and not cover.covers(line) for line in lines),
                         "total": len(lines), "crs": meta["crs"], "resolution": meta["pixel_size"],
                         "qualityStatus": footprint["quality"], "sha256": meta["sha256"]}
    coverage, required = None, []
    if features:
        _, horizon = build_areas([shape(f["geometry"]) for f in features], "EPSG:5179", 30, 10060)
        area = transform(Transformer.from_crs(5179, 4326, always_xy=True).transform, horizon)
        west, south, east, north = area.bounds
        footprints = [box(*tile["wgs84Bounds"]) for tile in tile_metadata]
        for lon in range(math.floor(west), math.ceil(east)):
            for lat in range(math.floor(south), math.ceil(north)):
                part = area.intersection(box(lon, lat, lon + 1, lat + 1))
                if not part.is_empty and part.area > 0:
                    required.append({"west": lon, "south": lat,
                                     "hasSourceFootprint": any(f.intersects(part) and f.intersection(part).area > 0 for f in footprints)})
    if features and tiles:
        trails = dir / "preview-trails.geojson"
        write_json(trails, {"type": "FeatureCollection", "features": features})
        manifest = terrain_input(dir, mountain, trails, tiles)
        coverage = json.loads(manifest.read_text())["coverage"]
    report = {"mountainExists": exists, "trailHash": snapshot["digest"], "trailCount": len(rows),
              "existingTrailCount": len(snapshot["features"]), "inputHashes": hashes, "dsmCoverage": coverage,
              "dsmTiles": tile_metadata, "requiredDsmCells": required, "ndviCoverage": ndvi_coverage,
              "missingInputs": [name for name, ready in (("TRAILS", features), ("DSM", coverage and coverage["horizon"]["complete"]),
                                                        ("NDVI", ndvi_coverage and ndvi_coverage["full"] + ndvi_coverage["partial"])) if not ready]}
    write_json(dir / "intake.json", report)
    return report


def raster_path(asset):
    path = (RASTERS / asset["storageKey"]).resolve()
    if not path.is_relative_to(RASTERS.resolve()) or not path.is_file() or sha256(path) != asset["sha256"]:
        raise ValueError("NDVI file does not match the registered checksum")
    return path


def analyze(db, job, dir):
    mountain, request = job["mountain_id"], job["request"]
    with db.transaction():
        snapshot = trail_snapshot(db, mountain)
    if job["kind"] == "INTAKE":
        return intake(db, mountain, request, snapshot, dir)
    if job["kind"] == "NDVI_REFRESH":
        if snapshot["digest"] != request["trailHash"] or not snapshot["features"]:
            raise ValueError("Trail version changed before NDVI generation")
        scene = request["scene"]
        generated = prepare_selected_ndvi(
            db,
            mountain,
            scene["provider"],
            scene["collection"],
            scene["itemId"],
            dir,
        )
        write_json(
            dir / "result.json",
            {
                "kind": "NDVI_REFRESH",
                "trailHash": snapshot["digest"],
                "scene": scene,
                "qualityThresholdStatus": "UNCONFIRMED",
                "quality": generated["quality"],
            },
        )
        return generated
    if snapshot["digest"] != request["trailHash"] or not snapshot["features"]:
        raise ValueError("Trail version changed since the request")
    if job["kind"] == "NDVI":
        asset = request["asset"]
        record = db.execute("SELECT observed_on,quality_status FROM raster_assets WHERE asset_id=%s", (asset["id"],)).fetchone()
        rows = compute(raster_path(asset), snapshot, 30, {"assetSha256": asset["sha256"],
            "assetId": asset["id"], "assetVersion": asset["version"],
            "observedOn": record["observed_on"].isoformat(), "assetQualityStatus": record["quality_status"]})
        report = {"algorithmVersion": rows[0]["algorithmVersion"], "configHash": rows[0]["configHash"],
                  "rows": rows, "trailHash": snapshot["digest"], "assetSha256": asset["sha256"]}
        summary = {"segmentCount": len(rows), "segmentsWithMean": sum(r["mean"] is not None for r in rows),
                   "qualityStatus": record["quality_status"]}
    else:
        tiles = []
        for tile in request["tiles"]:
            path, checks = source(db, tile["fileId"])
            if checks != tile["sha256"]:
                raise ValueError("DSM version changed since the request")
            tiles.append({**tile, "path": str(path), "heightUnit": "m"})
        trails = dir / "trails.geojson"
        write_json(trails, {"type": "FeatureCollection", "features": snapshot["features"]})
        grid = terrain_input(dir, mountain, trails, tiles)
        module("terrain", "--grid-manifest", grid, "--out", dir / "terrain")
        terrain, = (dir / "terrain").glob("*/terrain.json")
        module("sunlight", "--terrain-manifest", terrain, "--start", request["from"], "--end", request["to"], "--out", dir / "sun")
        sun, = (dir / "sun").glob("*/sunlight.json")
        module("segment_sunlight", "--sunlight-manifest", sun, "--trails", trails, "--out", dir / "segments")
        segments, = (dir / "segments").glob("segment-sunlight-*.json")
        data = json.loads(segments.read_text())
        manifest = json.loads(sun.read_text())
        if request.get("dailyRasterVersion") == 1:
            prepare_daily_sunlight_cog(sun, dir / "daily-raster")
        rows = [{"segmentId": row["segment_id"], "meanSunMinutes": row["mean_sun_minutes"], "coverage": row["coverage"]}
                for row in data["rows"] if row["window_start"] == manifest["total"]["start"] and row["window_end"] == manifest["total"]["end"]]
        report = {"analysisId": data["analysisId"], "terrainVersion": data["terrainVersion"], "rows": rows,
                  "trailHash": snapshot["digest"], "from": request["from"], "to": request["to"]}
        summary = {"segmentCount": len(rows), "segmentsWithMean": sum(r["meanSunMinutes"] is not None for r in rows),
                   "dsmCoverage": json.loads(grid.read_text())["coverage"]}
    write_json(dir / "result.json", report)
    return summary


def execute(job_id, token):
    with connect() as db:
        db.autocommit = True
        job = db.execute("SELECT * FROM analysis_jobs WHERE id=%s AND token=%s AND state='RUNNING'", (job_id, token)).fetchone()
        if not job:
            return
        dir = ROOT / "runs" / str(job_id) / str(token)
        dir.mkdir(parents=True, exist_ok=False)
        try:
            summary = analyze(db, job, dir)
            files = {p.relative_to(dir).as_posix(): sha256(p) for p in sorted(dir.rglob("*")) if p.is_file()}
            finish(db, job_id, token, {"summary": summary, "files": files}, None)
        except (ValueError, OSError, KeyError, TypeError, subprocess.CalledProcessError, psycopg.Error) as error:
            message = str(error)[:300] if type(error) is ValueError else type(error).__name__
            finish(db, job_id, token, None, message)


def work():
    with connect() as db:
        while True:
            claimed = claim(db)
            if not claimed:
                time.sleep(2)
                continue
            job_id, token = claimed
            with subprocess.Popen([sys.executable, "-m", __spec__.name, str(job_id), str(token)], start_new_session=True) as child:
                while child.poll() is None:
                    try:
                        child.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        if not renew(db, job_id, token):
                            os.killpg(child.pid, signal.SIGTERM)
                            break
                if child.poll() not in (0, None):
                    finish(db, job_id, token, None, "Analysis process terminated")


if __name__ == "__main__":
    if len(sys.argv) == 3:
        execute(UUID(sys.argv[1]), UUID(sys.argv[2]))
    else:
        work()
