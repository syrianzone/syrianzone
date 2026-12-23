#!/usr/bin/env python3
"""Estimate artificial sky glow over Syria for the /atlas/nights dark-sky view.

    python scripts/atlas/build-nights-sky.py --output /tmp/nights-sky
    python scripts/atlas/build-nights-sky.py --publish /tmp/nights-sky

The model is Duriscoe et al. 2018 (doi:10.1016/j.jqsrt.2018.04.028). The input
is the median of the latest 12 published months, with the lights of the
neighbouring countries. NASA downloads need the same Earthdata token as
build-nightlights.py. See docs/modules/atlas.md.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import zlib
from concurrent.futures import ProcessPoolExecutor
from importlib import import_module
from pathlib import Path

import h5py
import httpx
import numpy as np

import nightlights_detail as detail
import nightlights_sky as sky

ROOT = Path(__file__).resolve().parents[2]
ASSET_ROOT = "/assets/atlas/nights/"
MANIFEST = ROOT / "resources" / "data" / "atlas-nights-sky.json"
SETTINGS = ROOT / "resources" / "data" / "atlas-nights-sky-settings.json"
MONTHS = 12
# 30-40N is the edge of the two source tiles. Syria's southern tip therefore
# misses lights more than about 255 km to its south.
WINDOW = (round(32.25 * 240), round(-40 * 240), round(45.75 * 240), round(-30 * 240))


def read_month(job):
    month, local, cache = job
    path = cache / f"{month}.npz"
    if path.is_file():
        with np.load(path) as saved:
            return month, saved["radiance"], saved["sources"].tolist()
    builder = import_module("build-nightlights")
    left, top, right, bottom = WINDOW
    radiance = np.full((bottom - top, right - left), np.nan, dtype=np.float32)
    names = []
    for tile, source in builder._detail_entry(month, local).items():
        name = str(source).rsplit("/", 1)[-1]
        args = (name, month, tile, WINDOW, builder.VALUE, builder.QUALITY)
        if isinstance(source, Path):
            with h5py.File(source, "r") as file:
                rows, cols, value, quality = detail.read_tile(file, *args)
        else:
            with httpx.Client(headers=builder.auth_headers(), timeout=60, follow_redirects=True) as client:
                remote = builder.RemoteH5File(client, source)
                with h5py.File(remote, "r") as file:
                    rows, cols, value, quality = detail.read_tile(file, *args, prefetch=remote.prefetch_ranges)
        valid = np.isfinite(value) & (value >= 0) & (quality <= 2)
        radiance[rows, cols] = np.where(valid, value, np.nan)
        names.append(name)
    cache.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, radiance=radiance, sources=np.array(names))
    print(f"{month}: read {', '.join(names)}", flush=True)
    return month, radiance, names


def build(stage: Path, local: Path | None, workers: int):
    builder = import_module("build-nightlights")
    overview = json.loads(builder.MANIFEST_PATH.read_bytes())
    settings = json.loads(SETTINGS.read_text())
    months = [month["ym"] for month in overview["months"]][-MONTHS:]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        read = list(pool.map(read_month, [(month, local, stage / "months") for month in months]))
    radiance, missing = sky.typical_radiance(np.stack([values for _, values, _ in read]))

    frame = builder.load_frame()
    inside = builder.syria_cell_mask(frame)
    light = sky.source_light(radiance, WINDOW)
    ratio = sky.sky_glow(light, WINDOW, frame, inside)
    source, share, others = sky.strongest_source(light, WINDOW, frame, inside, ratio, settings["cities"])
    cuts = [entry["min"] for entry in settings["classes"]][1:]
    classes = np.full(inside.shape, 255, dtype=np.uint8)
    classes[inside] = np.digitize(ratio[inside], cuts)
    raw = b"".join(plane.tobytes() for plane in (sky.encode_ratio(ratio, inside), classes, source, share))
    packed = zlib.compress(raw, 9)
    digest = hashlib.sha256(packed).hexdigest()
    asset = f"sky-{digest}.bin"
    counts = np.bincount(classes[inside], minlength=len(cuts) + 1)
    manifest = {
        "version": 1,
        "from": months[0],
        "to": months[-1],
        "overview_sha256": overview["grid"]["packed_sha256"],
        "cols": frame["cols"],
        "rows": frame["rows"],
        "asset": ASSET_ROOT + asset,
        "bytes": len(packed),
        "sha256": digest,
        "ratio": {"min": sky.RATIO_MIN, "max": sky.RATIO_MAX, "codes": sky.RATIO_CODES},
        "class_counts": counts.tolist(),
        "city_count": len(settings["cities"]),
        "unnamed_sources": others,
        "inside_cells": int(inside.sum()),
        "missing_source_share": round(missing, 6),
        "model_doi": "10.1016/j.jqsrt.2018.04.028",
        "sources": [name for _, _, names in read for name in names],
    }
    detail.atomic_write(stage / asset, packed)
    detail.atomic_write(stage / "manifest.json", (json.dumps(manifest) + "\n").encode())
    print(json.dumps({key: manifest[key] for key in ("from", "to", "bytes", "class_counts", "missing_source_share")}, indent=2))


def publish(stage: Path):
    builder = import_module("build-nightlights")
    manifest = json.loads((stage / "manifest.json").read_bytes())
    overview = json.loads(builder.MANIFEST_PATH.read_bytes())
    if manifest["overview_sha256"] != overview["grid"]["packed_sha256"]:
        raise SystemExit("The staged sky estimate was built from another overview release.")
    name = manifest["asset"].removeprefix(ASSET_ROOT)
    packed = (stage / name).read_bytes()
    if name != f"sky-{manifest['sha256']}.bin" or hashlib.sha256(packed).hexdigest() != manifest["sha256"]:
        raise SystemExit("The staged sky asset does not match its manifest.")
    if len(zlib.decompress(packed)) != 4 * manifest["cols"] * manifest["rows"]:
        raise SystemExit("The staged sky asset has an unexpected size.")
    detail.atomic_write(ROOT / "public" / manifest["asset"].lstrip("/"), packed)
    detail.atomic_write(MANIFEST, (json.dumps(manifest) + "\n").encode())


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--output", type=Path, help="stage an estimate outside the web root")
    modes.add_argument("--publish", type=Path, help="verify and publish a staged estimate")
    parser.add_argument("--hdf-dir", type=Path, help="read local NASA granules offline")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    if args.publish:
        publish(args.publish.resolve())
        return
    stage = args.output.resolve()
    if stage.is_relative_to(ROOT / "public") or stage.is_relative_to(ROOT / "resources"):
        parser.error("Use a staging directory outside public/ and resources/.")
    build(stage, args.hdf_dir, args.workers)


if __name__ == "__main__":
    main()
