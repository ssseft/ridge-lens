"""Validate forest trail shapefiles and load them into a migrated RidgeLens DB."""

import argparse
from collections import Counter
import csv
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile


SCRIPT_DIR = Path(__file__).resolve().parent
SOURCE_FIELDS = {
    "MNTN_CODE": "source_mountain_code",
    "PMNTN_SN": "source_id",
    "MNTN_NM": "source_mountain_name",
    "PMNTN_NM": "name",
    "PMNTN_DFFL": "difficulty",
    "PMNTN_MTRQ": "surface",
    "DATA_STDR_": "source_reference_date",
}
REQUIRED_SIDECARS = {".shp", ".shx", ".dbf", ".prj"}


def read_manifest(path):
    config = json.loads(path.read_text(encoding="utf-8"))
    for key in ("mountain_id", "source_dataset", "source_version", "encoding"):
        if not isinstance(config[key], str) or not config[key].strip():
            raise ValueError(f"Manifest requires a nonempty {key}")
    if len(config["mountain_id"]) > 80:
        raise ValueError("Mountain ID must fit in 80 characters")
    west, south, east, north = config["bounds"]
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise ValueError("Manifest bounds must be [west, south, east, north] in EPSG:4326")
    archives = config["archives"]
    if not isinstance(archives, dict) or not archives:
        raise ValueError("Manifest must map expected source codes to ZIP filenames")
    for code, name in archives.items():
        if not code.strip() or not isinstance(name, str) or Path(name).suffix.lower() != ".zip":
            raise ValueError("Invalid source code or ZIP filename in manifest")
        if any(character in name for character in "/\\:"):
            raise ValueError("ZIP paths must be filenames relative to the input directory")
    return config


def extract_line_layer(zip_path, directory):
    with ZipFile(zip_path) as archive:
        members = [(entry, PurePosixPath(entry.filename.replace("\\", "/")))
                   for entry in archive.infolist() if not entry.is_dir()]
        layers = [path for _, path in members if path.suffix.lower() == ".shp"
                  and path.name.upper().startswith("PMNTN_")
                  and not path.name.upper().startswith(("PMNTN_SPOT_", "PMNTN_SAFE_SPOT_"))]
        if len(layers) != 1:
            raise ValueError(f"{zip_path.name}: expected exactly one PMNTN_ line layer")
        layer = layers[0]
        sidecars = {}
        for entry, path in members:
            extension = path.suffix.lower()
            if path.with_suffix("") == layer.with_suffix("") and extension in REQUIRED_SIDECARS | {".cpg"}:
                if extension in sidecars:
                    raise ValueError(f"{zip_path.name}: duplicate {extension} member")
                sidecars[extension] = entry
        missing = REQUIRED_SIDECARS - sidecars.keys()
        if missing:
            raise ValueError(f"{zip_path.name}: missing sidecars {', '.join(sorted(missing))}")

        # Archive filenames are used only for matching. Extraction targets have fixed names.
        for extension, entry in sidecars.items():
            (directory / f"source{extension}").write_bytes(archive.read(entry))
    print(f"  layer: {layer.name}")
    return directory / "source.shp"


def read_features(zip_path, encoding):
    with zip_path.open("rb") as archive:
        print(f"{zip_path.name} SHA-256 {hashlib.file_digest(archive, 'sha256').hexdigest()}")
    with TemporaryDirectory() as temp:
        directory = Path(temp)
        source = extract_line_layer(zip_path, directory)
        options = ["-oo", f"ENCODING={encoding}"]
        report = subprocess.check_output(
            ["ogrinfo", "-ro", "-al", "-so", "-json", *options, str(source)]
        )
        layer, = json.loads(report)["layers"]
        geometry, = layer["geometryFields"]
        crs = geometry.get("coordinateSystem") or {}
        if not crs.get("wkt"):
            raise ValueError(f"{zip_path.name}: missing or unreadable source CRS")
        fields = {field["name"]: field["type"] for field in layer["fields"]}
        if missing := SOURCE_FIELDS.keys() - fields.keys():
            raise ValueError(f"{zip_path.name}: missing fields {', '.join(sorted(missing))}")
        if not geometry["type"].startswith(("LineString", "Multi Line String", "MultiLineString", "3D Line String", "3D Multi Line String")):
            raise ValueError(f"{zip_path.name}: unexpected layer geometry {geometry['type']}")
        shape_metadata = layer.get("metadata", {}).get("SHAPEFILE", {})
        print(f"  source: {layer['featureCount']} {geometry['type']}, "
              f"DBF {shape_metadata.get('SOURCE_ENCODING', encoding)}")
        crs_info = crs.get("projjson", {})
        print(f"  CRS: {crs_info.get('name') or crs['wkt']}")
        print(f"  fields: {', '.join(f'{name}={kind}' for name, kind in fields.items())}")

        output = directory / "converted.geojson"
        subprocess.run([
            "ogr2ogr", "-f", "GeoJSON", "-dim", "XY", "-t_srs", "EPSG:4326",
            "-lco", "RFC7946=YES", "-lco", "COORDINATE_PRECISION=17",
            str(output), str(source), *options,
        ], check=True)
        features = json.loads(output.read_text(encoding="utf-8"))["features"]
        if not features or len(features) != layer["featureCount"]:
            raise ValueError(f"{zip_path.name}: empty layer or feature count changed during conversion")
        return features


def prepare_payload(config, input_dir):
    archives = {code: input_dir / name for code, name in config["archives"].items()}
    missing = [path.name for path in archives.values() if not path.is_file()]
    if missing:
        raise ValueError(f"Incomplete import set; missing ZIPs: {', '.join(missing)}")
    subprocess.run(["ogrinfo", "--version"], check=True)
    rows = io.StringIO(newline="")
    writer = csv.writer(rows, lineterminator="\n")
    seen = set()
    input_count = 0
    line_count = 0
    for code, path in sorted(archives.items()):
        counts = Counter()
        for feature in read_features(path, config["encoding"]):
            properties = feature["properties"]
            if any(isinstance(value, str) and "\ufffd" in value for value in properties.values()):
                raise ValueError(f"{path.name}: undecodable DBF text")
            row = {key: properties.get(field) for field, key in SOURCE_FIELDS.items()}
            source_id = row["source_id"]
            if source_id is None or not str(source_id).strip() or row["source_mountain_code"] != code:
                raise ValueError(f"{path.name}: missing source ID or unexpected mountain code")
            row["source_id"] = str(source_id)
            key = (code, row["source_id"])
            if key in seen:
                raise ValueError(f"{path.name}: duplicate source key {key}")
            seen.add(key)
            row["source_attributes"] = {key: value for key, value in properties.items()
                                        if key not in SOURCE_FIELDS}
            geometry = feature["geometry"] or {}
            match geometry.get("type"):
                case "LineString":
                    parts = [geometry["coordinates"]]
                case "MultiLineString":
                    parts = geometry["coordinates"]
                case _:
                    raise ValueError(f"{path.name}: missing or non-line geometry in {key}")
            if not parts:
                raise ValueError(f"{path.name}: empty geometry in {key}")
            for part_no, coords in enumerate(parts):
                if len(coords) < 2 or any(len(point) != 2 for point in coords):
                    raise ValueError(f"{path.name}: invalid line coordinates in {key}")
                row.update(part_no=part_no, geometry={"type": "LineString", "coordinates": coords})
                writer.writerow([json.dumps(row, ensure_ascii=False, allow_nan=False)])
            counts["feature"] += 1
            counts["line"] += len(parts)
        input_count += counts["feature"]
        line_count += counts["line"]
        print(f"  code {code}: {counts['feature']} input features, {counts['line']} line parts")
    print(f"Prepared {input_count} features, {line_count} line parts, 0 excluded", flush=True)
    return rows.getvalue()


def load_payload(config, payload, args):
    if args.native_psql:
        command = ["psql"]
    else:
        command = [
            "docker", "compose", "exec", "-T", "db", "sh", "-c",
            'export PGCLIENTENCODING=UTF8; exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"',
            "sh",
        ]
    variables = {
        "mountain_id": config["mountain_id"],
        "dataset": config["source_dataset"],
        "version": config["source_version"],
        "dry_run": str(args.dry_run).lower(),
        **dict(zip(("west", "south", "east", "north"), config["bounds"], strict=True)),
    }
    command.extend(["-X", "-w", "-v", "ON_ERROR_STOP=1", "-f", "-"])
    for name, value in variables.items():
        command.extend(["-v", f"{name}={value}"])
    sql = (
        "SET client_encoding = 'UTF8';\n"
        + (SCRIPT_DIR / "stage.sql").read_text(encoding="utf-8")
        + "\nCOPY import_payload FROM STDIN WITH (FORMAT csv);\n"
        + payload
        + "\\.\n"
        + (SCRIPT_DIR / "merge.sql").read_text(encoding="utf-8")
    )
    subprocess.run(command, input=sql.encode("utf-8"), check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--input-dir", required=True, type=Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--native-psql", action="store_true", help="Use local psql with libpq PG* settings")
    args = parser.parse_args()
    try:
        config = read_manifest(args.manifest)
        load_payload(config, prepare_payload(config, args.input_dir), args)
    except (ValueError, KeyError, TypeError, OSError, BadZipFile, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Import failed: {error}\n")


if __name__ == "__main__":
    main()
