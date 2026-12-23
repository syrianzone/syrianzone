"""Reconcile and publish Atlas Nights evidence without rebuilding the overview.

Use --hdf-dir for an independent full-field h5py read and --output for the
offline report. Without --hdf-dir, read NASA files through the range reader.
A date sweep defaults to all dates in the release. Supply --month to reproduce
a subset. Only --publish replaces the release's optional evidence manifest.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import importlib
import json
import re
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import h5py
import httpx
import numpy as np

import nightlights_precision as precision
from nightlights_detail import atomic_write

overview = importlib.import_module("build-nightlights")


def verify_tile(file, name, ym):
    for key, expected in {
        "ShortName": "VNP46A3", "VersionID": "002", "LocalGranuleID": name,
        "RangeBeginningDate": f"{ym}-01", "DataResolution": "15 arc second",
    }.items():
        if file.attrs[key].decode() != expected:
            raise ValueError(f"{name}: unexpected {key}")


def read_month(ym, local, frame):
    if ym == "2026-01":
        base = f"{overview.ARCHIVE}/2026/001/"
        inputs = [local / name if local else base + name for name in precision.JANUARY]
    else:
        inputs = list(overview._detail_entry(ym, local).values())
    names, tiles = [], []
    for source in inputs:
        name = str(source).rsplit("/", 1)[-1]
        if local:
            with h5py.File(source, "r") as file:
                verify_tile(file, name, ym)
                tiles.append(precision.field_window(file[precision.GROUP], frame, full=True))
        else:
            with httpx.Client(headers=overview.auth_headers(), timeout=60, follow_redirects=True, http2=True) as client:
                remote = overview.RemoteH5File(client, source)
                with h5py.File(remote, "r") as file:
                    verify_tile(file, name, ym)
                    tiles.append(precision.field_window(file[precision.GROUP], frame, prefetch=remote.prefetch_ranges))
        names.append(name)
    return names, tiles


def local_dates(directory):
    dates = {}
    for path in directory.glob("*.h5"):
        match = re.fullmatch(r"VNP46A3\.A(\d{7})\.(h21v05|h22v05)\.002\.\d{13}\.h5", path.name)
        if match:
            ym = dt.datetime.strptime(match[1], "%Y%j").strftime("%Y-%m")
            dates.setdefault(ym, set()).add(match[2])
    return {ym for ym, tiles in dates.items() if tiles == set(overview.TILES)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hdf-dir", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--month", action="append")
    parser.add_argument("--workers", type=int, default=3)
    parser.add_argument("--publish", action="store_true")
    parser.add_argument("--resume", action="store_true", help="reuse verified months in the output directory")
    args = parser.parse_args()
    manifest = json.loads(overview.MANIFEST_PATH.read_text())
    grid_path = overview.ROOT / "public" / manifest["grid"]["packed_asset"].split("?", 1)[0].lstrip("/")
    packed = grid_path.read_bytes()
    digest = hashlib.sha256(packed).hexdigest()
    if not digest.startswith(manifest["grid"]["packed_sha256"]):
        raise SystemExit("The overview manifest does not match the shipped grid.")
    frame = overview.load_frame()
    inside = overview.syria_cell_mask(frame)
    place_file = overview.ROOT / "resources/data/atlas-nights-places.json"
    scopes = precision.bound(json.loads(place_file.read_text()), manifest["grid"], inside)
    records = manifest["months"]
    shipped = np.frombuffer(zlib.decompress(packed), dtype=np.uint8).reshape(len(records), inside.size)
    available = {record["ym"] for record in records}
    requested = set(args.month) if args.month else (local_dates(args.hdf_dir) & available if args.hdf_dir else available)
    if not requested or requested - available:
        parser.error("Select months present in the shipped overview.")
    args.output.mkdir(parents=True, exist_ok=True)
    directory = args.output / "assets"
    threshold = overview.LIT_THRESHOLD
    units = manifest["source"]["units"]

    inputs = {
        "grid_sha256": digest, "monthly_stats_sha256": hashlib.sha256(precision.json_bytes(records)).hexdigest(),
        "places_sha256": hashlib.sha256(place_file.read_bytes()).hexdigest(),
        "threshold": threshold, "method": precision.METHOD,
        "processor_sha256": hashlib.sha256(Path(__file__).read_bytes() + Path(precision.__file__).read_bytes()).hexdigest(),
    }
    cache = args.output / "inputs.json"
    if args.resume and cache.exists() and json.loads(cache.read_text()) != inputs:
        parser.error("--resume requires the same grid, place index, threshold and processor.")
    inputs_bytes = precision.json_bytes(inputs)
    input_key = hashlib.sha256(inputs_bytes).hexdigest()
    atomic_write(cache, inputs_bytes + b"\n")

    def audit(job):
        index, record = job
        ym = record["ym"]
        checkpoint = args.output / "months" / f"{ym}.json"
        data = json.loads(checkpoint.read_text()) if args.resume and checkpoint.exists() else {}
        if data.get("input_key") == input_key:
            asset = data["asset"]
            packed_quality = (directory / Path(asset["asset"]).name).read_bytes()
            if hashlib.sha256(packed_quality).hexdigest() != asset["sha256"]:
                raise ValueError(f"{ym}: cached quality asset failed integrity check.")
            return ym, bytes.fromhex(data["threshold_bits"]), data["regional"], asset
        names, tiles = read_month(ym, args.hdf_dir, frame)
        codes, lit, national, regional, quality, review, tile_review = precision.measure(
            tiles, frame, inside, scopes, threshold, overview.LUT_MIN, overview.LUT_MAX, overview.LUT_CODES,
        )
        check = precision.validate_month(ym, codes, lit, national, shipped[index], record, manifest["lut"]["values"], threshold)
        asset = precision.publish_asset(directory, f"quality-{ym}", precision.json_bytes({"ym": ym, **quality}))
        report = {"granules": names, "reconciliation": check, "scopes": review,
                  "tiles": dict(zip(names, tile_review, strict=True)),
                  "companions": {key: value for key, value in quality.items() if key != "counts"}}
        atomic_write(args.output / f"{ym}.json", precision.json_bytes(report) + b"\n")
        bits = precision.pack_threshold(lit)
        atomic_write(checkpoint, precision.json_bytes({
            "input_key": input_key, "threshold_bits": bits.hex(), "regional": regional, "asset": asset,
        }))
        print(f"{ym}: {check}", flush=True)
        return ym, bits, regional, asset

    jobs = [(index, row) for index, row in enumerate(records) if row["ym"] in requested]
    with ThreadPoolExecutor(args.workers) as pool:
        results = list(pool.map(audit, jobs))
    dates = [ym for ym, *_ in results]
    thresholds = precision.publish_asset(directory, "threshold", b"".join(ym.encode() + bits for ym, bits, _, _ in results))
    regional = precision.publish_asset(directory, "regional", precision.json_bytes({
        "dates": dates, "slugs": list(scopes), "rows": [list(rows.values()) for _, _, rows, _ in results],
    }))
    evidence = {
        "version": 1, "grid_sha256": digest, "rows": frame["rows"], "cols": frame["cols"],
        "method": precision.METHOD, "dates": dates, "threshold": threshold, "units": units,
        "bit_order": "lsb-row-major", "thresholds": thresholds, "regional": regional,
        "quality": {ym: asset for ym, _, _, asset in results},
    }
    atomic_write(args.output / "evidence.json", precision.json_bytes(evidence) + b"\n")
    if args.publish:
        if hashlib.sha256(grid_path.read_bytes()).hexdigest() != digest or json.loads(overview.MANIFEST_PATH.read_text()) != manifest:
            raise SystemExit("The overview changed during evidence generation. Rebuild the evidence against the new release.")
        target = overview.GRID_PATH.parent / "evidence"
        for asset in [thresholds, regional, *evidence["quality"].values()]:
            name = Path(asset["asset"]).name
            atomic_write(target / name, (directory / name).read_bytes())
        manifest.update(version=2, evidence=evidence)
        atomic_write(overview.MANIFEST_PATH, precision.json_bytes(manifest) + b"\n")


if __name__ == "__main__":
    main()
