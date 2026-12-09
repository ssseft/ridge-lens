"""Prepare a seasonal NDVI candidate and enqueue the existing analysis worker."""
import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import Request
from zoneinfo import ZoneInfo

import psycopg

from .ndvi_audit import inspect_asset
from .ndvi_refresh import refresh_season
from .register_raster import login, register, validate


def season_of(observed):
    day = datetime.fromisoformat(observed.replace("Z", "+00:00")).astimezone(ZoneInfo("Asia/Seoul"))
    month = day.month
    season = "spring" if 3 <= month <= 5 else "summer" if 6 <= month <= 8 else "autumn" if 9 <= month <= 11 else "winter"
    return season, day.year + (month == 12), day.date().isoformat()


def load_candidates(db, mountain, start, end):
    area = db.execute("SELECT ST_AsGeoJSON(analysis_area)::json FROM mountains WHERE id=%s", (mountain,)).fetchone()
    if area is None or area[0] is None:
        raise ValueError("Mountain or registered analysis AOI is missing")
    rows = db.execute("""
        SELECT i.provider, i.item FROM stac_items i JOIN mountain_stac_items m USING(provider,collection,item_id)
        WHERE m.mountain_id=%s AND i.datetime >= %s AND i.datetime < %s
        ORDER BY i.datetime, i.provider, i.collection, i.item_id
        """, (mountain, start, end)).fetchall()
    return area[0], [{**item, "_ridge_provider": provider} for provider, item in rows]


def prepare(db, mountain, season, year, start, end, threshold, output):
    if start.tzinfo is None or end.tzinfo is None or start >= end:
        raise ValueError("Start and end must be increasing timestamps with time zones")
    aoi, items = load_candidates(db, mountain, start, end)
    items = [item for item in items if season_of(item["properties"]["datetime"])[:2] == (season, year)]
    report = refresh_season(aoi, items, start, end, threshold, output)
    if report["selected"] is None:
        return report, None
    chosen = next(item for item in items if item["id"] == report["selected"]
                  and item.get("collection") == report["selected_collection"]
                  and item.get("_ridge_provider") == report["selected_provider"])
    report["source"] = {"provider": chosen["_ridge_provider"], "collection": chosen.get("collection"),
                        "item_id": chosen["id"], "updated": chosen["properties"].get("updated"),
                        "bands": {key: chosen["assets"][key].get("raster:bands")
                                  for key in ("red", "nir", "scl")}}
    report["scl_policy"] = {"accepted": [4, 5, 6], "excluded": {
        "0": "no data", "1": "saturated or defective", "2": "dark area",
        "3": "cloud shadow", "7": "unclassified", "8": "cloud medium probability",
        "9": "cloud high probability", "10": "cirrus", "11": "snow or ice"}}
    report["denominator"] = "pixel centers in full mountain AOI on the B04 grid"
    (Path(output) / "quality.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    _, _, observed = season_of(chosen["properties"]["datetime"])
    path = Path(output) / "ndvi.tif"
    metadata, _ = inspect_asset(path)
    source_key = hashlib.sha256(json.dumps([chosen["_ridge_provider"], chosen.get("collection"),
                                            chosen["id"]], separators=(",", ":")).encode()).hexdigest()
    manifest = {**metadata, "mountain_id": mountain, "observed_on": observed,
                "season": season, "season_year": year,
                "asset_id": source_key, "source_version": "sentinel2-ndvi-v1-" + metadata["sha256"],
                "source_label": "Sentinel-2 " + chosen["id"], "quality_mask_status": "applied"}
    manifest_path = Path(output) / "asset.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return report, validate(manifest_path, path)


def enqueue(session, base_url, mountain, asset_id):
    opener, csrf = session
    request = Request(urljoin(base_url, "admin/jobs"),
                      data=json.dumps({"kind": "NDVI", "mountainId": mountain, "assetId": asset_id}).encode(),
                      headers={"Content-Type": "application/json", "X-RidgeLens-CSRF": csrf}, method="POST")
    with opener.open(request) as response:
        return json.load(response)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mountain-id", required=True)
    parser.add_argument("--season", choices=("spring", "summer", "autumn", "winter"), required=True)
    parser.add_argument("--season-year", type=int, required=True)
    parser.add_argument("--start", required=True, help="inclusive ISO timestamp with offset")
    parser.add_argument("--end", required=True, help="exclusive ISO timestamp with offset")
    parser.add_argument("--minimum-quality", type=float, required=True, help="minimum AOI quality fraction")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--api", default="http://localhost:5173/api/")
    parser.add_argument("--admin", required=True)
    args = parser.parse_args()
    start = datetime.fromisoformat(args.start.replace("Z", "+00:00"))
    end = datetime.fromisoformat(args.end.replace("Z", "+00:00"))
    with psycopg.connect() as db:
        report, manifest = prepare(db, args.mountain_id, args.season, args.season_year,
                                   start, end, args.minimum_quality, args.out)
    if manifest is None:
        print(json.dumps(report))
        return
    base_url = args.api.rstrip("/") + "/"
    session = login(urljoin(base_url, "raster-assets"), args.admin)
    registered = register(manifest, args.out / "ndvi.tif", urljoin(base_url, "raster-assets"), session=session)
    job = enqueue(session, base_url, args.mountain_id, registered["assetId"])
    print(json.dumps({"quality": report, "registration": registered, "job": job}))


if __name__ == "__main__":
    main()
