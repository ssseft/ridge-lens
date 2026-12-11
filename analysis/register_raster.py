"""Validate an audited raster manifest against its TIFF, then register it."""

import argparse
import getpass
import hashlib
from http.cookiejar import CookieJar
import json
import mimetypes
import uuid
from datetime import date
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import HTTPCookieProcessor, Request, build_opener

import rasterio


def validate(manifest_path, raster_path):
    manifest = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
    digest = hashlib.sha256()
    with raster_path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    if digest.hexdigest() != manifest["sha256"].lower():
        raise ValueError("TIFF SHA-256 does not match manifest")

    with rasterio.open(raster_path) as raster:
        checks = {
            "crs": raster.crs.to_string() if raster.crs else None,
            "width": raster.width,
            "height": raster.height,
            "band_count": raster.count,
            "dtypes": list(raster.dtypes),
            "affine": list(raster.transform)[:6],
        }
        for key, actual in checks.items():
            expected = manifest.get(key)
            if key == "affine":
                if expected is None or any(
                    abs(a - b) > max(abs(a), 1) * 1e-9
                    for a, b in zip(actual, expected, strict=True)
                ):
                    raise ValueError(f"TIFF affine does not match manifest")
            elif expected != actual:
                raise ValueError(f"TIFF {key} does not match manifest")
        nodata = raster.nodata
        if nodata != manifest.get("nodata"):
            raise ValueError("TIFF nodata does not match manifest")
        if raster.count != 1 or not raster.crs or not raster.crs.is_projected:
            raise ValueError("Expected a single-band raster with projected CRS")
    date.fromisoformat(manifest["observed_on"])
    return manifest


def login(endpoint, username):
    opener = build_opener(HTTPCookieProcessor(CookieJar()))
    login = Request(urljoin(endpoint, "admin/session"),
                    data=json.dumps({"username": username, "password": getpass.getpass("Password: ")}).encode(),
                    headers={"Content-Type": "application/json", "X-RidgeLens-Login": "1"})
    with opener.open(login) as response:
        csrf = json.load(response)["csrf"]
    return opener, csrf


def register(manifest, raster_path, endpoint, username=None, *, session=None):
    opener, csrf = session if session else login(endpoint, username)
    boundary = "----RidgeLens" + uuid.uuid4().hex
    fields = [
        ("manifest", json.dumps(manifest).encode()),
        ("file", raster_path.read_bytes()),
    ]
    chunks = []
    for name, value in fields:
        filename = f'; filename="{raster_path.name}"' if name == "file" else ""
        content_type = (
            mimetypes.guess_type(raster_path.name)[0] or "application/octet-stream"
            if name == "file"
            else "application/json"
        )
        chunks.extend(
            [
                f"--{boundary}\r\n".encode(),
                f'Content-Disposition: form-data; name="{name}"{filename}\r\n'.encode(),
                f"Content-Type: {content_type}\r\n\r\n".encode(),
                value,
                b"\r\n",
            ]
        )
    chunks.append(f"--{boundary}--\r\n".encode())
    request = Request(
        endpoint,
        data=b"".join(chunks),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}", "X-RidgeLens-CSRF": csrf},
        method="POST",
    )
    with opener.open(request) as response:
        return json.load(response)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--raster", required=True, type=Path)
    parser.add_argument("--url", default="http://localhost:5173/api/raster-assets")
    parser.add_argument("--admin", required=True, help="Individual administrator username")
    args = parser.parse_args()
    manifest = validate(args.manifest, args.raster)
    print(json.dumps(register(manifest, args.raster, args.url, args.admin)))


if __name__ == "__main__":
    main()
