"""Cache slope, downhill aspect and directional horizon angles on the service grid."""

import argparse
import hashlib
import json
import math
from pathlib import Path
from time import perf_counter

import numpy as np
import rasterio
from pyproj import Geod, Transformer
from rasterio.features import geometry_mask, geometry_window
from rasterio.warp import transform_geom

from .terrain_input import sha256, whole_metres, write_json


def derive_slope_aspect(z, dx, dy):
    south, east = np.gradient(z, dy, dx)
    tilt = np.degrees(np.arctan(np.hypot(east, south)))
    aspect = np.degrees(np.arctan2(-east, south)) % 360
    tilt[~np.isfinite(z)] = np.nan
    aspect[~np.isfinite(tilt)] = np.nan
    aspect[tilt == 0] = 0
    return tilt, aspect


def ray_offsets(dx, dy, az_deg, radius_m):
    angle = math.radians(az_deg)
    east, south = math.sin(angle), -math.cos(angle)
    col_step, row_step = int(np.sign(east)), int(np.sign(south))
    col_interval = dx / abs(east) if abs(east) > 1e-12 else math.inf
    row_interval = dy / abs(south) if abs(south) > 1e-12 else math.inf
    col_edge, row_edge = col_interval / 2, row_interval / 2
    row = col = 0
    while min(col_edge, row_edge) <= radius_m:
        corner = math.isclose(col_edge, row_edge, rel_tol=1e-12)
        crosses_row = row_edge < col_edge or corner
        if col_edge < row_edge or corner:
            col += col_step
            col_edge += col_interval
        if crosses_row:
            row += row_step
            row_edge += row_interval
        distance = math.hypot(row * dy, col * dx)
        if distance <= radius_m:
            yield row, col, distance


def trace_horizon(dsm, cell, az_deg, radius_m, bounds=None):
    dx, dy = cell
    r0, r1, c0, c1 = bounds or (0, dsm.shape[0], 0, dsm.shape[1])
    base = dsm[r0:r1, c0:c1]
    known = np.isfinite(base)
    horizon = np.zeros_like(base, dtype=np.float32)
    for row, col, distance in ray_offsets(dx, dy, az_deg, radius_m):
        top, bottom = max(r0, -row), min(r1, dsm.shape[0] - row)
        left, right = max(c0, -col), min(c1, dsm.shape[1] - col)
        if top >= bottom or left >= right:
            return np.full_like(horizon, np.nan)
        dest = np.s_[top-r0:bottom-r0, left-c0:right-c0]
        sample = dsm[top+row:bottom+row, left+col:right+col]
        known[dest] &= np.isfinite(sample)
        known[:top-r0] = known[bottom-r0:] = False
        known[:, :left-c0] = known[:, right-c0:] = False
        np.maximum(horizon[dest], np.degrees(np.arctan2(sample - base[dest], distance)),
                   out=horizon[dest])
    horizon[~known] = np.nan
    return horizon


def build_horizon_tiles(z, dx, dy, bounds, mask, bins, radius, output):
    r0, r1, c0, c1 = bounds
    tilt, aspect = derive_slope_aspect(z, dx, dy)
    for name, data in (("slope", tilt), ("aspect", aspect), ("elevation", z)):
        np.save(output / f"{name}.npy", np.where(mask, data[r0:r1, c0:c1], np.nan))
    cube = np.lib.format.open_memmap(output / "horizon.npy", mode="w+", dtype="float32",
                                     shape=(len(bins), *mask.shape))
    for index, az in enumerate(bins):
        for row in range(r0, r1, 128):
            for col in range(c0, c1, 128):
                end_row, end_col = min(row + 128, r1), min(col + 128, c1)
                dst = np.s_[row-r0:end_row-r0, col-c0:end_col-c0]
                cube[index][dst] = np.where(
                    mask[dst], trace_horizon(z, (dx, dy), az, radius,
                                             (row, end_row, col, end_col)), np.nan)
    cube.flush()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--grid-manifest", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--radius-m", type=float)
    parser.add_argument("--azimuth-step", type=int, default=2)
    args = parser.parse_args()
    source = args.grid_manifest.parent
    grid = json.loads(args.grid_manifest.read_text(encoding="utf-8"))
    if not grid["ready"]:
        parser.error("DSM does not cover the horizon AOI")
    radius = args.radius_m if args.radius_m is not None else grid["radiusM"]
    if not (0 < radius <= grid["radiusM"]) or args.azimuth_step <= 0 or 360 % args.azimuth_step:
        parser.error("Radius must fit the DSM halo and azimuth step must divide 360")
    config = {"gridSha256": sha256(args.grid_manifest), "aoiSha256": sha256(source / "aoi.geojson"),
              "radiusM": whole_metres(radius), "azimuthStep": args.azimuth_step, "algorithm": "horizon-ray-v1"}
    if sha256(source / grid["dsm"]) != grid["dsmSha256"]:
        parser.error("DSM checksum mismatch")
    version = hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()
    dest = args.out / version
    manifest = dest / "terrain.json"
    if manifest.exists():
        print(manifest)
        return
    started = perf_counter()
    dest.mkdir(parents=True, exist_ok=True)
    aoi = json.loads((source / "aoi.geojson").read_text(encoding="utf-8"))
    with rasterio.open(source / grid["dsm"]) as src:
        geo = transform_geom("EPSG:4326", src.crs, aoi["features"][0]["geometry"])
        win = geometry_window(src, [geo])
        affine = src.window_transform(win)
        mask = geometry_mask([geo], (int(win.height), int(win.width)), affine, invert=True)
        bounds = (int(win.row_off), int(win.row_off + win.height),
                  int(win.col_off), int(win.col_off + win.width))
        z = src.read(1, masked=True).filled(np.nan)
        bins = list(range(0, 360, args.azimuth_step))
        build_horizon_tiles(z, affine.a, -affine.e, bounds, mask, bins, radius, dest)

        x, y = affine * (win.width / 2, win.height / 2)
        geographic = Transformer.from_crs(src.crs, 4326, always_xy=True)
        project = Transformer.from_crs(4326, src.crs, always_xy=True)
        lon, lat = geographic.transform(x, y)
        north_lon, north_lat, _ = Geod(ellps="WGS84").fwd(lon, lat, 0, 10)
        north_x, north_y = project.transform(north_lon, north_lat)
        gamma = math.degrees(math.atan2(north_x - x, north_y - y))
        corners = [geographic.transform(*(affine * cell)) for cell in
                   ((0, 0), (win.width, 0), (0, win.height), (win.width, win.height))]
    write_json(manifest, {**config, "mountainId": grid["mountainId"], "version": version,
                          "dsmSha256": grid["dsmSha256"], "trailSha256": grid["trailSha256"],
                          "bufferM": grid["bufferM"], "crs": grid["crs"],
                          "transform": list(affine)[:6], "azimuthBins": bins,
                          "angleUnit": "degree", "azimuthReference": "clockwise from grid north",
                          "negativeHorizon": "clipped to zero", "nodata": "NaN",
                          "trueNorthGridAzimuth": gamma, "center": [lon, lat], "corners": corners,
                          "elapsedSeconds": perf_counter() - started})
    print(manifest)


if __name__ == "__main__":
    main()

