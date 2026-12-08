"""Verify seasonal sunlight and replay the winter baseline without cached outputs."""

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import rasterio
from pvlib.solarposition import ephemeris

from .sunlight import TIMEZONE, make_steps, solar_angles
from .terrain_input import sha256, write_json


DATES = {"winter": "2026-01-08", "spring": "2026-03-20",
         "summer": "2026-06-21", "autumn": "2026-09-23"}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def run(module, *args):
    output = subprocess.check_output(
        [sys.executable, "-B", "-m", f"analysis.{module}", *map(str, args)], text=True
    )
    print(output.strip(), flush=True)
    return Path(output.splitlines()[-1])


def raster(path):
    with rasterio.open(path) as src:
        return src.read(), (src.crs, src.transform, src.descriptions, src.units)


def compare_rasters(reference, candidate):
    expected, expected_grid = raster(reference)
    actual, actual_grid = raster(candidate)
    assert actual_grid == expected_grid, candidate
    np.testing.assert_array_equal(actual, expected)


def simulate(terrain, start, end, step, output):
    return run("sunlight", "--terrain-manifest", terrain, "--start", start, "--end", end,
               "--step-minutes", step, "--out", output)


def verify_season(path, terrain_dir):
    m = read(path)
    start, end = map(pd.Timestamp, (m["start"], m["end"]))
    lon, lat = m["centerLonLat"]
    times, durations = make_steps(start, end, m["stepMinutes"])
    solar = solar_angles(times, lat, lon, m["altitudeM"])
    independent = ephemeris(times, lat, lon)
    height_diff = (solar.elevation - independent.elevation).abs().max()
    azimuth_diff = ((solar.azimuth - independent.azimuth + 180) % 360 - 180).abs().max()
    assert height_diff < 0.3 and azimuth_diff < 0.3

    assert len(m["windows"]) == 24 and m["fullDay"]
    total, _ = raster(path.parent / m["total"]["raster"])
    confirmed, valid = np.zeros(total.shape[1:]), np.zeros(total.shape[1:])
    for window in m["windows"]:
        window_start, window_end = map(pd.Timestamp, (window["start"], window["end"]))
        sun = solar.loc[(solar.index >= window_start) & (solar.index < window_end)]
        bands, _ = raster(path.parent / window["raster"])
        confirmed += np.nan_to_num(bands[1])
        valid += bands[2]
        daylight = int((sun.elevation > 0).sum()) * m["stepMinutes"]
        assert np.nanmax(bands[1]) <= daylight
        assert np.nanmax(bands[2]) <= window["requestedMinutes"]
        np.testing.assert_array_equal(bands[0], np.where(bands[2] == 60, bands[1], np.nan))
    np.testing.assert_array_equal(confirmed, np.nan_to_num(total[1]))
    np.testing.assert_array_equal(valid, total[2])

    # Independently calculate incidence and horizon blocking for real DSM cells.
    terrain = read(terrain_dir / "terrain.json")
    cube = np.load(terrain_dir / "horizon.npy", mmap_mode="r")
    slope = np.radians(np.load(terrain_dir / "slope.npy"))
    aspect = np.load(terrain_dir / "aspect.npy")
    slope_sin, slope_cos = np.sin(slope), np.cos(slope)
    expected = np.zeros(total.shape[1:])
    blocked_count = 0
    for (az, elevation, _), duration in zip(solar.to_numpy(), durations, strict=True):
        if elevation <= 0:
            continue
        grid_az = (az + terrain["trueNorthGridAzimuth"]) % 360
        index = grid_az / terrain["azimuthStep"]
        lower, fraction = divmod(index, 1)
        low = cube[int(lower)]
        horizon = low if fraction == 0 else low + fraction * (cube[(int(lower) + 1) % len(cube)] - low)
        e = np.radians(elevation)
        facing = (slope_cos * np.sin(e) +
                  slope_sin * np.cos(e) * np.cos(np.radians(grid_az - aspect))) > 0
        expected[facing & (elevation > horizon)] += duration
        blocked_count += int(np.count_nonzero(facing & (elevation <= horizon)))
    np.testing.assert_array_equal(expected, confirmed)
    assert blocked_count > 0
    return {"date": start.date().isoformat(),
            "maxElevationDeg": float(solar.elevation.max()),
            "daylightMinutes": sum(d for e, d in zip(solar.elevation, durations, strict=True) if e > 0),
            "maxEphemerisElevationDifferenceDeg": float(height_diff),
            "maxEphemerisAzimuthDifferenceDeg": float(azimuth_diff),
            "completeCells": int(np.isfinite(total[0]).sum()),
            "sunMinutesMin": float(np.nanmin(total[0])), "sunMinutesMax": float(np.nanmax(total[0])),
            "sunMinutesMean": float(np.nanmean(total[0], dtype=np.float64)),
            "horizonBlockedCellSteps": blocked_count, "analysisId": m["analysisId"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("tiles", "trails", "baseline-grid", "baseline-terrain", "baseline-sunlight",
                 "baseline-segments", "out"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    args = parser.parse_args()
    baseline_grid = read(args.baseline_grid)
    baseline_sun = read(args.baseline_sunlight)
    args.out.mkdir(parents=True, exist_ok=False)
    grid_dir = args.out / "grid"
    run("terrain_input", "--mountain-id", baseline_grid["mountainId"],
        "--trails", args.trails, "--tiles", args.tiles, "--crs", baseline_grid["crs"], "--out", grid_dir)
    assert sha256(grid_dir / "grid.json") == sha256(args.baseline_grid)
    for filename in ("aoi.geojson", baseline_grid["dsm"]):
        assert sha256(grid_dir / filename) == sha256(args.baseline_grid.parent / filename)
    terrain = run("terrain", "--grid-manifest", grid_dir / "grid.json", "--out", args.out / "terrain")
    assert read(terrain)["version"] == read(args.baseline_terrain)["version"]
    for filename in ("slope.npy", "aspect.npy", "elevation.npy", "horizon.npy"):
        assert sha256(terrain.parent / filename) == sha256(args.baseline_terrain.parent / filename)

    start, end = baseline_sun["start"], baseline_sun["end"]
    step = baseline_sun["stepMinutes"]
    cold = simulate(terrain, start, end, step, args.out / "sunlight")
    warm = simulate(args.baseline_terrain, start, end, step, args.out / "reference-sunlight")
    assert read(cold)["analysisId"] == read(warm)["analysisId"]
    for key in ("windows", "total"):
        assert read(cold)[key] == baseline_sun[key]
    windows = [*baseline_sun["windows"], baseline_sun["total"]]
    for window in windows:
        filename = window["raster"]
        compare_rasters(args.baseline_sunlight.parent / filename, cold.parent / filename)
        compare_rasters(warm.parent / filename, cold.parent / filename)

    segments = run("segment_sunlight", "--sunlight-manifest", cold, "--trails", args.trails,
                   "--out", args.out / "segments")
    old_stats, new_stats = read(args.baseline_segments), read(segments)
    assert new_stats["terrainVersion"] == old_stats["terrainVersion"]
    assert new_stats["rows"] == old_stats["rows"]

    results = {}
    for season, date in DATES.items():
        day = pd.Timestamp(date, tz=TIMEZONE)
        stop = day + pd.Timedelta(days=1)
        path = cold if day == pd.Timestamp(start) and stop == pd.Timestamp(end) else simulate(
            terrain, day.isoformat(), stop.isoformat(), step, args.out / "sunlight")
        results[season] = verify_season(path, terrain.parent)
    for key in ("maxElevationDeg", "daylightMinutes"):
        for transition in ("spring", "autumn"):
            assert results["winter"][key] < results[transition][key] < results["summer"][key]

    report = args.out / "verification.json"
    write_json(report, {"seasons": results, "equalRasters": len(windows),
                        "equalSegmentRows": len(new_stats["rows"]), "coldAnalysisId": read(cold)["analysisId"],
                        "legacyAnalysisId": baseline_sun["analysisId"], "terrainVersion": new_stats["terrainVersion"],
                        "coldTerrainSeconds": read(terrain)["elapsedSeconds"]})
    print(report)


if __name__ == "__main__":
    main()
