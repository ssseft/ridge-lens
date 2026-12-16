"""Simulate geometric direct sunlight on a cached terrain grid."""

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd
import pvlib
import rasterio
from affine import Affine

from .terrain_input import sha256, write_json


TIMEZONE = "Asia/Seoul"


def make_steps(start, end, step_minutes):
    if not (start.tzinfo and end.tzinfo and start < end and step_minutes > 0):
        raise ValueError("Use increasing timezone-aware times and positive step minutes")
    edges = list(pd.date_range(start, end, freq=f"{step_minutes}min", inclusive="left")) + [end]
    pairs = list(zip(edges, edges[1:]))
    return (pd.DatetimeIndex([a + (b - a) / 2 for a, b in pairs]),
            [(b - a).total_seconds() / 60 for a, b in pairs])


def solar_angles(midpoints, lat, lon, altitude_m):
    return pvlib.solarposition.get_solarposition(
        midpoints, latitude=lat, longitude=lon, altitude=altitude_m, method="nrel_numpy"
    )[["azimuth", "elevation", "zenith"]]


def interpolate_horizon(cube, grid_az_deg):
    index = (grid_az_deg % 360) * len(cube) / 360
    lower = int(index)
    fraction = index - lower
    if not fraction:
        return cube[lower]
    return (1 - fraction) * cube[lower] + fraction * cube[(lower + 1) % len(cube)]


def sunlit_minutes(terrain, angles, durations):
    z, tilt, aspect, cube, gamma = terrain
    has_dsm = np.isfinite(z)
    confirmed = np.zeros(z.shape, dtype=np.float64)
    valid = np.zeros_like(confirmed)
    for (azimuth, elevation, zenith), duration in zip(angles, durations, strict=True):
        if elevation <= 0:
            valid[has_dsm] += duration
            continue
        grid_az = (azimuth + gamma) % 360
        horizon = interpolate_horizon(cube, grid_az)
        projection = pvlib.irradiance.aoi_projection(tilt, aspect, zenith, grid_az)
        known = has_dsm & np.isfinite(horizon) & np.isfinite(projection)
        valid[known] += duration
        confirmed[known & (elevation > horizon) & (projection > 0)] += duration
    return confirmed, valid


def save_result(path, confirmed, valid, requested, terrain):
    complete = np.isclose(valid, requested, rtol=0, atol=1e-8)
    with rasterio.open(path, "w", driver="GTiff", count=3, dtype="float32", nodata=np.nan,
                       crs=terrain["crs"], transform=Affine(*terrain["transform"]),
                       height=valid.shape[0], width=valid.shape[1], compress="deflate") as dst:
        for i, (name, values) in enumerate((
            ("sun_minutes", np.where(complete, confirmed, np.nan)),
            ("confirmed_sun_minutes", np.where(valid > 0, confirmed, np.nan)),
            ("valid_minutes", valid),
        ), 1):
            dst.write(values.astype("float32"), i)
            dst.set_band_description(i, name)
            dst.set_band_unit(i, "min")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--terrain-manifest", required=True, type=Path)
    parser.add_argument("--start", required=True, type=pd.Timestamp)
    parser.add_argument("--end", required=True, type=pd.Timestamp)
    parser.add_argument("--step-minutes", type=int, default=5)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    if not (args.start.tzinfo and args.end.tzinfo and args.start < args.end and args.step_minutes > 0):
        parser.error("Use increasing timezone-aware times and positive step minutes")
    start, end = (value.tz_convert(TIMEZONE) for value in (args.start, args.end))
    if end > start.normalize() + pd.Timedelta(days=1):
        parser.error("Run each local date separately")

    t = json.loads(args.terrain_manifest.read_text(encoding="utf-8"))
    if t["azimuthBins"] != list(range(0, 360, t["azimuthStep"])):
        parser.error("Terrain bins must be evenly spaced from grid north")
    parent = args.terrain_manifest.parent
    z, tilt, aspect, cube = [np.load(parent / f"{name}.npy", mmap_mode="r")
                             for name in ("elevation", "slope", "aspect", "horizon")]
    if not np.isfinite(z).any():
        parser.error("Terrain service AOI has no elevation samples")
    altitude = float(np.nanmedian(z))
    lon, lat = t["center"]
    # Cache build duration varies between runs with identical terrain.
    terrain_config = {key: value for key, value in t.items() if key != "elapsedSeconds"}
    terrain_hash = hashlib.sha256(json.dumps(terrain_config, sort_keys=True).encode()).hexdigest()
    config = {"version": "potential-direct-sun-v1", "timezone": TIMEZONE, "pvlib": pvlib.__version__,
              "terrainVersion": t["version"], "terrainSha256": terrain_hash,
              "dsmSha256": t["dsmSha256"], "trailSha256": t["trailSha256"],
              "mountainId": t["mountainId"], "bufferM": t["bufferM"],
              "start": start.isoformat(), "end": end.isoformat(), "stepMinutes": args.step_minutes,
              "centerLonLat": [lon, lat], "altitudeM": altitude, "cornersLonLat": t["corners"],
              "trueNorthGridAzimuth": t["trueNorthGridAzimuth"], "crs": t["crs"],
              "transform": t["transform"]}
    analysis_id = hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()
    out = args.out / analysis_id
    out.mkdir(parents=True, exist_ok=True)
    manifest = out / "sunlight.json"
    if manifest.exists():
        print(manifest)
        return

    boundaries = [start, *pd.date_range(start.ceil("h"), end, freq="h", inclusive="left"), end]
    boundaries = sorted(set(boundaries))
    total_sun, total_valid = np.zeros(z.shape), np.zeros(z.shape)
    buckets = []
    daylight_minutes = 0.0
    max_direction_error = 0.0
    for index, (left, right) in enumerate(zip(boundaries, boundaries[1:])):
        midpoints, durations = make_steps(left, right, args.step_minutes)
        angles = solar_angles(midpoints, lat, lon, altitude).to_numpy()
        daylight_minutes += math.fsum(
            duration for (_, elevation, _), duration in zip(angles, durations, strict=True)
            if elevation > 0
        )
        for corner_lon, corner_lat in t["corners"]:
            corner = solar_angles(midpoints, corner_lat, corner_lon, altitude).to_numpy()
            az_diff = np.radians(corner[:, 0] - angles[:, 0])
            e1, e2 = np.radians(corner[:, 1]), np.radians(angles[:, 1])
            dot = np.sin(e1) * np.sin(e2) + np.cos(e1) * np.cos(e2) * np.cos(az_diff)
            max_direction_error = max(max_direction_error, float(np.degrees(
                np.arccos(np.clip(dot, -1, 1))).max()))
        if max_direction_error > 0.5:
            parser.error("Solar direction varies by more than 0.5 degrees across the service grid")
        confirmed, valid = sunlit_minutes((z, tilt, aspect, cube, t["trueNorthGridAzimuth"]),
                                         angles, durations)
        total_sun += confirmed
        total_valid += valid
        requested = math.fsum(durations)
        name = f"window-{index:02}.tif"
        save_result(out / name, confirmed, valid, requested, t)
        buckets.append({"start": left.isoformat(), "end": right.isoformat(),
                        "requestedMinutes": requested, "raster": name})
    requested = (end - start).total_seconds() / 60
    save_result(out / "total.tif", total_sun, total_valid, requested, t)
    write_json(manifest, {**config, "analysisId": analysis_id, "windows": buckets,
                          "daylightMinutes": daylight_minutes,
                          "terrainManifestSha256": sha256(args.terrain_manifest),
                          "maxSolarDirectionDifferenceDeg": max_direction_error,
                          "maxAllowedSolarDirectionDifferenceDeg": 0.5,
                          "total": {"start": start.isoformat(), "end": end.isoformat(),
                                    "requestedMinutes": requested, "raster": "total.tif"},
                          "fullDay": requested == 1440})
    print(manifest)


if __name__ == "__main__":
    main()
