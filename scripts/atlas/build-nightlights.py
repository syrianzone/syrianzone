#!/usr/bin/env python3
"""Stage and verify the Atlas Nights overview or native-resolution detail.

Overview builds always use --output outside public/ and resources/. Select
--hdf-dir to audit local granules offline. NASA downloads use EARTHDATA_TOKEN
or ~/.config/syrianzone/earthdata.token. See docs/modules/atlas.md.
"""

from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import math
import os
import re
import sys
import time
from concurrent.futures import FIRST_EXCEPTION, ProcessPoolExecutor, ThreadPoolExecutor, wait
from pathlib import Path

import httpx
import h5py
import numpy as np

import nightlights_detail as detail
import nightlights_continuity as continuity

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(os.environ.get("SZ_NIGHTLIGHTS_CACHE", "/tmp/opencode/nightlights-cache"))
MANIFEST_PATH = ROOT / "resources" / "data" / "atlas-nights.json"
GRID_PATH = ROOT / "public" / "assets" / "atlas" / "nights" / "grid.bin"
MAP_PATH = ROOT / "resources" / "data" / "atlas-map.json"
BORDER_PATH = ROOT / "public" / "assets" / "population" / "syria_border.geojson"

BASE = "https://ladsweb.modaps.eosdis.nasa.gov"
ARCHIVE = f"{BASE}/archive/allData/5200/VNP46A3"
TOKEN_PATH = Path.home() / ".config" / "syrianzone" / "earthdata.token"
TILES = ("h21v05", "h22v05")
VALUE = "AllAngle_Composite_Snow_Free"
QUALITY = "AllAngle_Composite_Snow_Free_Quality"
CELL = 0.04  # degrees, ~4.4 km; grid snaps to the /atlas drawing frame
LUT_MIN = 0.002  # nW / cm^2 / sr
LUT_MAX = 3000.0
LUT_CODES = 254  # codes 1..254; code 0 is zero, 255 is no data
DISPLAY_MIN = 0.05
DISPLAY_MAX = 150.0
LIT_THRESHOLD = json.loads((ROOT / "resources/data/atlas-nights-settings.json").read_text())["lit_threshold"]

def token() -> str:
    value = os.environ.get("EARTHDATA_TOKEN", "").strip()
    if not value and TOKEN_PATH.exists():
        value = TOKEN_PATH.read_text(encoding="utf-8").strip()
    if not value:
        raise SystemExit(
            "No Earthdata token. Set EARTHDATA_TOKEN or save it at "
            f"{TOKEN_PATH} (mode 600). See the module docstring."
        )
    return value


NO_HEADERS = {"User-Agent": "syrianzone-nightlights/1.0"}


def auth_headers() -> dict[str, str]:
    return {**NO_HEADERS, "Authorization": f"Bearer {token()}"}


# --------------------------------------------------------------------------
# Grid geometry and the Syria mask, both in the /atlas drawing frame.


def load_frame() -> dict:
    atlas = json.loads(MAP_PATH.read_text(encoding="utf-8"))
    proj = atlas["projection"]
    width, height = atlas["width"], atlas["height"]
    kx, scale = proj["kx"], proj["scale"]
    min_lon, max_lat = proj["minLon"], proj["maxLat"]
    max_lon = min_lon + width / (kx * scale)
    min_lat = max_lat - height / scale
    cols = int(math.ceil((max_lon - min_lon) / CELL))
    rows = int(math.ceil((max_lat - min_lat) / CELL))
    return {
        "width": width,
        "height": height,
        "min_lon": min_lon,
        "max_lon": max_lon,
        "min_lat": min_lat,
        "max_lat": max_lat,
        "cols": cols,
        "rows": rows,
        "cell_lon": (max_lon - min_lon) / cols,
        "cell_lat": (max_lat - min_lat) / rows,
    }


def syria_cell_mask(frame: dict) -> np.ndarray:
    """Cell centres that fall inside Syria's border (point-in-polygon)."""
    border = json.loads(BORDER_PATH.read_text(encoding="utf-8"))
    geometry = border["features"][0]["geometry"]
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]

    cols, rows = frame["cols"], frame["rows"]
    lon_centres = frame["min_lon"] + (np.arange(cols) + 0.5) * frame["cell_lon"]
    lat_centres = frame["max_lat"] - (np.arange(rows) + 0.5) * frame["cell_lat"]
    xx, yy = np.meshgrid(lon_centres, lat_centres)
    inside = np.zeros((rows, cols), dtype=bool)

    for polygon in polygons:
        ring = np.asarray(polygon[0], dtype=float)
        if ring.shape[0] < 3:
            continue
        hit = np.zeros((rows, cols), dtype=bool)
        x1, y1 = ring[:, 0], ring[:, 1]
        x2, y2 = np.roll(x1, -1), np.roll(y1, -1)
        for a, b, c, d in zip(x1, y1, x2, y2):
            if b == d:
                continue
            crosses = (b > yy) != (d > yy)
            x_at_y = (c - a) * (yy - b) / (d - b) + a
            hit ^= crosses & (xx < x_at_y)
        inside |= hit
    return inside


# --------------------------------------------------------------------------
# Range reader: HDF5 metadata only. Prefix/suffix blocks are prefetched once;
# the handful of B-tree nodes are fetched as h5py asks for them.


class RemoteH5File(io.RawIOBase):
    def __init__(self, client: httpx.Client, url: str):
        self.client = client
        self.url = url
        self.pos = 0
        self.blocks: list[tuple[int, int, bytes]] = []
        self.requests = 0
        # One prefix request carries the object's total size in Content-Range,
        # so opening a tile costs two round trips (prefix, then trailing block)
        # instead of three.
        r = client.get(url, headers={"Range": "bytes=0-262143", "Accept-Encoding": "identity"})
        content_range = r.headers.get("content-range", "")
        match = re.fullmatch(r"bytes 0-(\d+)/(\d+)", content_range)
        if r.status_code != 206 or not match:
            raise RuntimeError(f"Cannot open remote HDF5 ({r.status_code}): {url}")
        last, self.size = map(int, match.groups())
        data = r.content
        if last != min(262143, self.size - 1) or len(data) != last + 1:
            raise RuntimeError(f"Incorrect prefix range: {url}")
        self.requests += 1
        self.blocks.append((0, len(data), data))
        if self.size > len(data):
            suffix_start = self.size - 65536
            if suffix_start >= len(data):
                self._add(suffix_start, self.size - 1)

    def _add(self, start: int, end: int) -> bytes:
        for attempt in range(3):
            try:
                r = self.client.get(self.url, headers={
                    "Range": f"bytes={start}-{end}", "Accept-Encoding": "identity",
                })
                if (r.status_code != 206
                        or r.headers.get("content-range") != f"bytes {start}-{end}/{self.size}"
                        or len(r.content) != end - start + 1):
                    raise RuntimeError(f"Range {start}-{end} failed ({r.status_code}): {self.url}")
                break
            except (httpx.TransportError, RuntimeError):
                if attempt == 2:
                    raise
                time.sleep(2 ** attempt)
        data = r.content
        self.requests += 1
        self.blocks.append((start, start + len(data), data))
        return data

    def prefetch_ranges(self, ranges: list[tuple[int, int]]) -> None:
        pending: list[tuple[int, int]] = []
        for start, end in sorted(set(ranges)):
            if any(block_start <= start and end < block_end for block_start, block_end, _ in self.blocks):
                continue
            if pending and start <= pending[-1][1] + 16384 and end - pending[-1][0] < 2 * 1024 * 1024:
                pending[-1] = (pending[-1][0], max(end, pending[-1][1]))
            else:
                pending.append((start, end))
        with ThreadPoolExecutor(max_workers=4) as pool:
            reads = [pool.submit(self._add, start, end) for start, end in pending]
            finished, waiting = wait(reads, return_when=FIRST_EXCEPTION)
            for request in waiting:
                request.cancel()
            for request in finished:
                request.result()

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.pos

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        if whence == io.SEEK_SET:
            self.pos = offset
        elif whence == io.SEEK_CUR:
            self.pos += offset
        else:
            self.pos = self.size + offset
        return self.pos

    def read(self, size: int = -1) -> bytes:
        if size is None or size < 0:
            size = self.size - self.pos
        if size <= 0 or self.pos >= self.size:
            return b""
        end = min(self.pos + size, self.size)
        for start, stop, data in self.blocks:
            if start <= self.pos and end <= stop:
                out = data[self.pos - start : end - start]
                self.pos = end
                return out
        data = self._add(self.pos, end - 1)
        self.pos = end
        return data

    def readinto(self, buffer) -> int:
        data = self.read(len(buffer))
        buffer[: len(data)] = data
        return len(data)


def _detail_entry(month: str, local: Path | None) -> dict[str, Path | str]:
    date = dt.date.fromisoformat(f"{month}-01")
    doy = date.strftime("%j")
    listing_url = f"{ARCHIVE}/{date.year}/{doy}/"
    prefix = f"VNP46A3.A{date.year}{doy}"
    if local:
        names = [path.name for path in local.glob(f"{prefix}.*.h5")]
    else:
        with httpx.Client(headers=NO_HEADERS, timeout=40, follow_redirects=True) as client:
            names = continuity.listing(client, listing_url)
    files = {}
    for tile in TILES:
        matches = [name for name in names if re.fullmatch(rf"{re.escape(prefix)}\.{tile}\.002\.\d{{13}}\.h5", name)]
        if not matches:
            raise ValueError(f"{month}: {tile} missing")
        name = max(matches)
        files[tile] = local / name if local else listing_url + name
    return files


def _detail_job(job: tuple) -> dict:
    month, local, window, inside, lut, stage = job
    files = _detail_entry(month, local)
    codes = np.full(inside.shape, 255, dtype=np.uint8)
    covered = np.zeros(inside.shape, dtype=bool)
    sources = []
    for tile, source in files.items():
        name = str(source).rsplit("/", 1)[-1]
        if isinstance(source, Path):
            with h5py.File(source, "r") as file:
                rows, cols, radiance, quality = detail.read_tile(file, name, month, tile, window, VALUE, QUALITY)
        else:
            with httpx.Client(headers=auth_headers(), timeout=60, follow_redirects=True) as client:
                remote = RemoteH5File(client, source)
                with h5py.File(remote, "r") as file:
                    rows, cols, radiance, quality = detail.read_tile(
                        file, name, month, tile, window, VALUE, QUALITY, prefetch=remote.prefetch_ranges,
                    )
        if covered[rows, cols].any():
            raise ValueError(f"{name}: overlapping tile windows")
        covered[rows, cols] = True
        codes[rows, cols] = detail.encode_samples(radiance, quality, inside[rows, cols], lut["min"], lut["max"])
        sources.append(name)
    if not covered.all() or not (codes != 255).any():
        raise ValueError(f"{month}: incomplete or empty source raster")
    asset = detail.pack_month(month, codes, inside, sources, stage)
    print(f"{month}: {asset['bytes']:,} bytes packed", flush=True)
    return asset


def run_detail(args: argparse.Namespace) -> None:
    started = time.monotonic()
    stage = (args.detail_output or args.publish_detail).resolve()
    if stage.is_relative_to(ROOT / "public") or stage.is_relative_to(ROOT / "resources"):
        raise ValueError("Use a staging directory outside public/ and resources/")
    overview = json.loads(MANIFEST_PATH.read_bytes())
    accepted = {month["ym"] for month in overview["months"]}
    window = detail.grid_window(load_frame())
    border = BORDER_PATH.read_bytes()
    metadata = detail.detail_metadata(window, overview, border)
    if args.publish_detail:
        detail.publish_detail(stage, GRID_PATH.parent / "detail",
                              MANIFEST_PATH.with_name("atlas-nights-detail.json"), metadata, accepted)
        return
    months = sorted(set(args.detail_month or [*detail.PILOT_MONTHS, max(accepted)]))
    if not set(months) <= accepted:
        raise ValueError("Detail dates must appear in the published overview.")
    inside = detail.border_mask(window, json.loads(border)["features"][0]["geometry"])
    if not inside.any():
        raise ValueError("Fine boundary mask is empty.")
    jobs = [(month, args.detail_hdf_dir, window, inside, overview["lut"], stage) for month in months]
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        assets = list(pool.map(_detail_job, jobs))
    detail.stage_manifest(stage, metadata, assets, started)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--output", type=Path, help="stage an overview release")
    modes.add_argument("--validate", type=Path, help="verify a staged overview offline")
    modes.add_argument("--promote", type=Path, help="promote a reviewed complete overview offline")
    modes.add_argument("--compare", type=Path, nargs=2, metavar=("SUOMI_STAGE", "NOAA20_STAGE"),
                       help="compare two staged releases offline")
    parser.add_argument("--review", type=Path, help="overlap review output or approval input for promotion")
    parser.add_argument("--holdout", type=int, help="year reserved for overlap validation")
    parser.add_argument("--start", help="first YYYY-MM")
    parser.add_argument("--end", help="last YYYY-MM")
    parser.add_argument("--product", choices=continuity.PRODUCTS, default="vnp46a3")
    parser.add_argument("--hdf-dir", action="append", type=Path, help="read local NASA granules offline; repeatable")
    parser.add_argument("--pilot", action="store_true", help="audit January, April, July and October only")
    parser.add_argument("--force", action="store_true", help="ignore cached successful source audits")
    parser.add_argument("--workers", type=int, default=4, help="parallel months (default 4)")
    detail_mode = parser.add_mutually_exclusive_group()
    detail_mode.add_argument("--detail-output", type=Path, help="stage native-resolution assets outside the web root")
    detail_mode.add_argument("--publish-detail", type=Path, help="validate and publish a complete staged detail manifest")
    parser.add_argument("--detail-month", action="append", help="repeatable detail date (default: four pilots plus latest)")
    parser.add_argument("--detail-hdf-dir", type=Path, help="read original HDF5 granules from this directory")
    args = parser.parse_args()
    if args.detail_month or args.detail_hdf_dir:
        if not args.detail_output:
            parser.error("--detail-month and --detail-hdf-dir require --detail-output")
    if args.workers < 1:
        parser.error("--workers must be positive.")
    if args.detail_output or args.publish_detail:
        if any((args.output, args.validate, args.promote, args.compare, args.start, args.end, args.hdf_dir,
                args.force, args.review, args.holdout, args.pilot, args.product != "vnp46a3")):
            parser.error("Use --detail-month to select Suomi NPP detail dates.")
        run_detail(args)
    elif not any((args.output, args.validate, args.promote, args.compare)):
        parser.error("Select an overview mode. Use --output to create a staged release.")
    else:
        try:
            continuity.run(args, overview=sys.modules[__name__])
        except (ValueError, OSError) as exc:
            parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
