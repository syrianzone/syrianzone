"""Pack the native HDF-EOS grid independently of the legacy overview."""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import statistics
import tempfile
import time
import zlib
from collections.abc import Callable
from pathlib import Path

import numpy as np

PRODUCT = "VNP46A3.002"
GROUP = "HDFEOS/GRIDS/VIIRS_Grid_DNB_2d/Data Fields"
SAMPLES_PER_DEGREE = 240
STEP = 1 / SAMPLES_PER_DEGREE
TILE_SIZE = 2400
ENCODING = "zlib-uint8-mask-lsb"
ASSET_BASE = "/assets/atlas/nights/detail/"
PACKED_BUDGET = 600 * 1024
PILOT_MONTHS = ("2012-10", "2016-01", "2025-06", "2026-01")


def grid_window(frame: dict) -> tuple[int, int, int, int]:
    """Integer pixel edges on the geographic lattice, indexed east and south."""
    return (
        math.floor(frame["min_lon"] * SAMPLES_PER_DEGREE),
        math.floor(-frame["max_lat"] * SAMPLES_PER_DEGREE),
        math.ceil(frame["max_lon"] * SAMPLES_PER_DEGREE),
        math.ceil(-frame["min_lat"] * SAMPLES_PER_DEGREE),
    )


def border_mask(window: tuple[int, int, int, int], geometry: dict) -> np.ndarray:
    left, top, right, bottom = window
    lons = (np.arange(left, right) + 0.5) * STEP
    lats = -(np.arange(top, bottom) + 0.5) * STEP
    inside = np.zeros((len(lats), len(lons)), dtype=bool)
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    for rings in polygons:
        if len(rings[0]) < 4:
            continue
        # The even-odd rule across the exterior and its interior rings keeps
        # holes clear regardless of GeoJSON ring winding.
        edges = np.concatenate([
            np.column_stack((ring[:-1], ring[1:]))
            for coordinates in rings if len(coordinates) >= 4
            for ring in [np.asarray(coordinates)]
        ])
        x0, y0, x1, y1 = edges.T
        for row in np.flatnonzero((lats >= min(y0)) & (lats <= max(y0))):
            lat = lats[row]
            crosses = (y0 > lat) != (y1 > lat)
            intersections = x0[crosses] + (x1[crosses] - x0[crosses]) * (lat - y0[crosses]) / (y1[crosses] - y0[crosses])
            indices = np.searchsorted(lons, np.sort(intersections))
            for start, end in zip(indices[::2], indices[1::2], strict=True):
                inside[row, start:end] = True
    return inside


def verify_source_grid(file, name, tile):
    attrs = file.attrs
    west = -180 + int(tile[1:3]) * 10
    north = 90 - int(tile[4:6]) * 10
    if tuple(attrs[key] for key in ("WestBoundingCoord", "NorthBoundingCoord", "EastBoundingCoord", "SouthBoundingCoord")) != (
        west, north, west + 10, north - 10,
    ):
        raise ValueError(f"{name}: tile bounds disagree with its ID")
    # HDF-EOS uses packed DMS for geographic grid bounds. The coordinate
    # vectors begin at the metadata edges, so place values half a step inward.
    structure = file["HDFEOS INFORMATION/StructMetadata.0"][()].decode()
    for key, expected in (("UpperLeftPointMtrs", (west, north)), ("LowerRightMtrs", (west + 10, north - 10))):
        match = re.search(rf"{key}=\(([^,]+),([^)]+)\)", structure)
        if not match or tuple(float(value) for value in match.groups()) != tuple(value * 1_000_000 for value in expected):
            raise ValueError(f"{name}: unexpected HDF-EOS grid bounds")
    if "Projection=HE5_GCTP_GEO" not in structure or "GridOrigin=HE5_HDFE_GD_UL" not in structure:
        raise ValueError(f"{name}: unexpected HDF-EOS grid orientation")

    group = file[GROUP]
    steps = np.arange(TILE_SIZE) * STEP
    for axis, expected in (("lon", west + steps), ("lat", north - steps)):
        actual = group[axis][:]
        if actual.shape != expected.shape or not np.allclose(actual, expected, rtol=0, atol=1e-7):
            raise ValueError(f"{name}: unexpected {axis} orientation, origin or spacing")
    return group, west, north


def read_tile(file, name: str, month: str, tile: str, window: tuple[int, int, int, int],
              value_field: str, quality_field: str,
              prefetch: Callable[[list[tuple[int, int]]], None] | None = None) -> tuple[slice, slice, np.ndarray, np.ndarray]:
    """Verify pixel registration and let HDF5 apply the field-specific filters."""
    attrs = file.attrs
    for key, expected in {
        "ShortName": "VNP46A3", "VersionID": "002", "LocalGranuleID": name,
        "RangeBeginningDate": f"{month}-01", "DataResolution": "15 arc second",
    }.items():
        if attrs[key].decode() != expected:
            raise ValueError(f"{name}: unexpected {key}")

    group, west, north = verify_source_grid(file, name, tile)
    value, quality = group[value_field], group[quality_field]
    if (value.shape != (TILE_SIZE, TILE_SIZE) or quality.shape != value.shape
        or value.dtype.kind != "f" or quality.dtype != np.uint8
        or value.attrs["units"].decode() != "nWatts/(cm^2 sr)"
        or any(field.attrs["scale_factor"].item() != 1 or field.attrs["offset"].item() != 0 for field in (value, quality))
        or value.attrs["_FillValue"].item() >= 0 or quality.attrs["_FillValue"].item() != 255):
        raise ValueError(f"{name}: unexpected source field encoding")

    left, top, right, bottom = window
    tx, ty = west * SAMPLES_PER_DEGREE, -north * SAMPLES_PER_DEGREE
    x0, y0 = max(left, tx), max(top, ty)
    x1, y1 = min(right, tx + TILE_SIZE), min(bottom, ty + TILE_SIZE)
    if x0 >= x1 or y0 >= y1:
        raise ValueError(f"{name}: empty source window")
    source = np.s_[y0 - ty:y1 - ty, x0 - tx:x1 - tx]
    if prefetch:
        ranges = []
        for field in (value, quality):
            if not field.chunks:
                continue
            row_step, col_step = field.chunks
            for row in range(source[0].start // row_step * row_step, source[0].stop, row_step):
                for col in range(source[1].start // col_step * col_step, source[1].stop, col_step):
                    chunk = field.id.get_chunk_info_by_coord((row, col))
                    if chunk.size:
                        ranges.append((chunk.byte_offset, chunk.byte_offset + chunk.size - 1))
        prefetch(ranges)
    return slice(y0 - top, y1 - top), slice(x0 - left, x1 - left), value[source], quality[source]


def encode_samples(radiance: np.ndarray, quality: np.ndarray, inside: np.ndarray, minimum: float, maximum: float) -> np.ndarray:
    valid = inside & np.isfinite(radiance) & (radiance >= 0) & (quality <= 2)
    codes = np.full(radiance.shape, 255, dtype=np.uint8)
    codes[valid & (radiance == 0)] = 0
    positive = valid & (radiance > 0)
    values = np.clip(radiance[positive].astype(np.float64), minimum, maximum)
    scaled = 1 + 253 * np.log(values / minimum) / np.log(maximum / minimum)
    codes[positive] = np.rint(scaled).astype(np.uint8)
    return codes


def atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as staged:
        temp = Path(staged.name)
        try:
            staged.write(data)
            staged.close()
            temp.chmod(0o644)
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def write_json(path: Path, data: dict) -> None:
    atomic_write(path, (json.dumps(data, indent=2) + "\n").encode())


def detail_metadata(window: tuple[int, int, int, int], overview: dict, border: bytes) -> dict:
    left, top, right, bottom = window
    return {
        "version": 1,
        "product": PRODUCT,
        "overview_sha256": overview["grid"]["packed_sha256"],
        "grid": {
            "cols": right - left, "rows": bottom - top,
            "first_lon": (left + 0.5) * STEP, "first_lat": -(top + 0.5) * STEP,
            "step_lon": STEP, "step_lat": -STEP, "order": "north-west-row-major",
            "mask": "syria-centre-even-odd-v1", "boundary_sha256": hashlib.sha256(border).hexdigest(),
        },
        "encoding": ENCODING,
    }


def pack_month(month: str, codes: np.ndarray, inside: np.ndarray, sources: list[str], stage: Path) -> dict:
    raw = codes.tobytes() + np.packbits(inside, bitorder="little").tobytes()
    packed = zlib.compress(raw, 9)
    if len(packed) > PACKED_BUDGET:
        raise ValueError(f"{month}: {len(packed)} bytes exceeds {PACKED_BUDGET}; measure geographic chunking")
    digest = hashlib.sha256(packed).hexdigest()
    filename = f"{month}-{digest}.bin"
    atomic_write(stage / filename, packed)
    return {"ym": month, "asset": ASSET_BASE + filename, "bytes": len(packed), "sha256": digest, "sources": sources}


def stage_manifest(stage: Path, metadata: dict, months: list[dict], started: float) -> None:
    sizes = [month["bytes"] for month in months]
    grid = metadata["grid"]
    cells = grid["rows"] * grid["cols"]
    report = {
        "months": {month["ym"]: month["bytes"] for month in months},
        "median_bytes": statistics.median(sizes), "max_bytes": max(sizes), "total_bytes": sum(sizes),
        "decoded_bytes_per_month": cells + (cells + 7) // 8,
        "build_seconds": round(time.monotonic() - started, 2),
    }
    write_json(stage / "report.json", report)
    write_json(stage / "manifest.json", {**metadata, "months": months})
    print(json.dumps(report, indent=2), flush=True)


def publish_detail(stage: Path, destination: Path, manifest_path: Path, expected: dict, accepted: set[str]) -> None:
    manifest = json.loads((stage / "manifest.json").read_bytes())
    months = manifest.pop("months")
    if manifest != expected or not months or len({month["ym"] for month in months}) != len(months):
        raise ValueError("Staged detail manifest does not match the published overview and boundary")
    cols, rows = (manifest["grid"][key] for key in ("cols", "rows"))
    decoded_bytes = cols * rows + (cols * rows + 7) // 8
    for month in months:
        ym, digest = month["ym"], month["sha256"]
        if ym not in accepted or not re.fullmatch(r"[a-f0-9]{64}", digest):
            raise ValueError("Unexpected staged detail month or digest")
        name = f"{ym}-{digest}.bin"
        if month["asset"] != ASSET_BASE + name:
            raise ValueError(f"{ym}: unexpected staged asset path")
        packed = (stage / name).read_bytes()
        if not 0 < len(packed) == month["bytes"] <= PACKED_BUDGET or hashlib.sha256(packed).hexdigest() != digest:
            raise ValueError(f"{ym}: packed data does not match the manifest")
        decoder = zlib.decompressobj()
        if len(decoder.decompress(packed, decoded_bytes + 1)) != decoded_bytes or not decoder.eof or decoder.unused_data:
            raise ValueError(f"{ym}: invalid decoded plane")
        atomic_write(destination / name, packed)
    write_json(manifest_path, {**manifest, "months": months})
