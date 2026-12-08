"""Prepare a metric DSM and report coverage of the service and horizon AOIs."""

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from pyproj import CRS, Transformer
from rasterio.features import geometry_mask
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from shapely import transform, union_all
from shapely.geometry import mapping, shape


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write_json(path, document):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(document, indent=2, allow_nan=False), encoding="utf-8")
    temporary.replace(path)


def whole_metres(value):
    # Give default and explicitly supplied whole-metre values the same manifest encoding.
    return int(value) if float(value).is_integer() else value


def build_areas(lines, metric_crs, service_buffer_m, halo_m):
    crs = CRS.from_user_input(metric_crs)
    if not crs.is_projected or any(axis.unit_conversion_factor != 1 for axis in crs.axis_info[:2]):
        raise ValueError("Target CRS must be projected in metres")
    if not lines or any(line.is_empty or not line.is_valid or
                        line.geom_type not in ("LineString", "MultiLineString") for line in lines):
        raise ValueError("Expected valid nonempty trail lines")
    project = Transformer.from_crs(4326, crs, always_xy=True)
    service = transform(union_all(lines), project.transform, interleaved=False).buffer(service_buffer_m)
    return service, service.buffer(halo_m)


def prepare_dsm(tiles, target_grid):
    mosaic = np.full((target_grid["height"], target_grid["width"]), np.nan, dtype=np.float32)
    provenance = []
    for tile in tiles:
        path = Path(tile["path"])
        if tile["heightUnit"] != "m" or not all(tile[key].strip() for key in
                                                ("source", "version", "verticalDatum")):
            raise ValueError("Each DSM tile requires source, version, metre heights and vertical datum")
        with rasterio.open(path) as src:
            if src.crs is None or src.count != 1 or src.units[0] not in (None, "m", "metre", "meter"):
                raise ValueError(f"Invalid DSM CRS, band count or units: {path.name}")
            band = src.read(1, masked=True).astype("float32").filled(np.nan)
            band = band * src.scales[0] + src.offsets[0]
            band[~np.isfinite(band)] = np.nan
            warp = dict(src_transform=src.transform, src_crs=src.crs,
                        dst_transform=target_grid["transform"], dst_crs=target_grid["crs"])
            heights = np.empty_like(mosaic)
            valid = np.zeros(mosaic.shape, dtype="uint8")
            reproject(band, heights, **warp, src_nodata=np.nan, dst_nodata=np.nan,
                      resampling=Resampling.bilinear)
            reproject(np.isfinite(band).astype("uint8"), valid, **warp,
                      resampling=Resampling.nearest)
            use = (valid != 0) & np.isfinite(heights) & ~np.isfinite(mosaic)
            mosaic[use] = heights[use]
            provenance.append({**tile, "path": path.name, "sha256": sha256(path),
                               "crs": src.crs.to_string()})
    return mosaic, provenance


def coverage_report(aoi, dsm_mask, affine):
    target = geometry_mask([mapping(aoi)], dsm_mask.shape, affine, invert=True)
    covered = int((target & dsm_mask).sum())
    total = int(target.sum())
    cell_area = abs(affine.a * affine.e)
    return {"bounds": aoi.bounds, "coveredAreaM2": covered * cell_area,
            "missingAreaM2": (total - covered) * cell_area,
            "coveredPixels": covered, "targetPixels": total,
            "complete": total > 0 and covered == total}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mountain-id", required=True)
    parser.add_argument("--trails", required=True, type=Path)
    parser.add_argument("--tiles", required=True, type=Path)
    parser.add_argument("--crs", required=True)
    parser.add_argument("--resolution-m", type=float, default=30)
    parser.add_argument("--buffer-m", type=float, default=30)
    parser.add_argument("--radius-m", type=float, default=10000)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    if not all(math.isfinite(value) and value > 0 for value in
               (args.resolution_m, args.buffer_m, args.radius_m)):
        parser.error("Resolution, buffer and radius must be positive and finite")
    trails = json.loads(args.trails.read_text(encoding="utf-8-sig"))
    tiles = json.loads(args.tiles.read_text(encoding="utf-8-sig"))
    if not tiles or len({tile["verticalDatum"] for tile in tiles}) != 1:
        parser.error("Supply tiles with a common vertical datum")
    for tile in tiles:
        tile["path"] = args.tiles.parent / tile["path"]
    service, outer = build_areas([shape(f["geometry"]) for f in trails["features"]],
                                 args.crs, args.buffer_m, args.radius_m + 2 * args.resolution_m)
    left, bottom, right, top = outer.bounds
    size = args.resolution_m
    x, y = math.floor(left / size) * size, math.ceil(top / size) * size
    grid = dict(crs=args.crs, width=math.ceil((right - x) / size),
                height=math.ceil((y - bottom) / size), transform=from_origin(x, y, size, size))
    dsm, sources = prepare_dsm(tiles, grid)
    valid = np.isfinite(dsm)
    reports = {name: coverage_report(area, valid, grid["transform"])
               for name, area in (("service", service), ("horizon", outer))}
    args.out.mkdir(parents=True, exist_ok=True)
    manifest = args.out / "grid.json"
    manifest.unlink(missing_ok=True)
    output = args.out / "dsm.tif"
    with rasterio.open(output, "w", **grid, driver="GTiff", count=1, dtype="float32",
                       nodata=np.nan, compress="deflate") as dst:
        dst.write(dsm, 1)
        dst.set_band_unit(1, "m")
    geographic = Transformer.from_crs(args.crs, 4326, always_xy=True)
    write_json(args.out / "aoi.geojson", {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"name": name},
         "geometry": mapping(transform(area, geographic.transform, interleaved=False))}
        for name, area in (("service", service), ("horizon", outer))
    ]})
    write_json(manifest, {**grid, "transform": list(grid["transform"])[:6],
                          "mountainId": args.mountain_id, "trailSha256": sha256(args.trails),
                          "dsm": output.name, "dsmSha256": sha256(output), "sources": sources,
                          "algorithm": "dsm-grid-v1", "heightUnit": "m", "nodata": "NaN",
                          "bufferM": whole_metres(args.buffer_m), "radiusM": whole_metres(args.radius_m),
                          "resampling": {"height": "bilinear", "validity": "nearest"},
                          "coverage": reports, "ready": reports["horizon"]["complete"]})
    print(json.dumps(reports, indent=2))


if __name__ == "__main__":
    main()
