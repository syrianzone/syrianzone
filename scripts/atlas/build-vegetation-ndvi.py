#!/usr/bin/env python3
"""
Build the Syria vegetation greenness time series (NASA MODIS MOD13A1.061,
500m 16-day NDVI) for `/atlas/vegetation`:

  - Hybrid timeline:
      * Peak spring (April) for every year from 2012 through 2026 (15 frames)
      * Monthly frames for 2025-01 through the newest available 2026 month
  - Source: NASA LP DAAC MOD13A1 Collection 6.1 (Terra), fetched anonymously
    via Microsoft Planetary Computer STAC + signed COG URLs (no API key needed).
  - Grid: 360 x 270 equirectangular cells matching `atlas-vegetation.json`'s
    landCover bounds (`[35.613889, 32.316353, 42.38512, 37.319161]`), clipped
    to Syria's official admin-1 polygons.
  - Encoding: packed zlib-compressed uint8 stream (`frames * width * height`):
      * 0       = exterior (outside Syria)
      * 1..250  = NDVI mapped linearly from -0.10 to +0.90 (step 0.004)
      * 255     = missing / cloud / invalid pixel
  - Outputs:
      * `public/assets/atlas/vegetation/ndvi-<sha256[:12]>.bin`
      * `resources/data/atlas-vegetation-ndvi.json`

Usage:
  python scripts/atlas/build-vegetation-ndvi.py
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import io
import json
import os
import sys
import urllib.parse
import urllib.request
import zlib
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import tifffile
from pyproj import Transformer
from shapely.geometry import shape
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[2]
VEG_JSON = ROOT / "resources" / "data" / "atlas-vegetation.json"
ADMIN1_GEOJSON = ROOT / "public" / "assets" / "population" / "syr_admin1_opt.geojson"
OUT_MANIFEST = ROOT / "resources" / "data" / "atlas-vegetation-ndvi.json"
OUT_ASSETS_DIR = ROOT / "public" / "assets" / "atlas" / "vegetation"

STAC_SEARCH = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
SAS_SIGN = "https://planetarycomputer.microsoft.com/api/sas/v1/sign"
COLLECTION = "modis-13A1-061"

MODIS_SINU_PROJ = "+proj=sinu +lon_0=0 +x_0=0 +y_0=0 +R=6371007.181 +units=m +no_defs"
MODIS_TILE_SIZE_M = 1111950.5196666666
MODIS_PIXELS = 2400
MODIS_PIXEL_M = MODIS_TILE_SIZE_M / MODIS_PIXELS

GRID_W = 280
GRID_H = 210
NDVI_MIN = -0.10
NDVI_MAX = 0.90
NDVI_CODES = 100  # 1..100 (0.01 NDVI precision; compresses tightly for mobile)
GREEN_THRESHOLD = 0.30

# Map GeoJSON ADM1_PCODE / English name -> canonical Syrian Zone governorate id.
PCODE_TO_GOV = {
    "SY01": "damascus",
    "SY02": "aleppo",
    "SY03": "rural-damascus",
    "SY04": "homs",
    "SY05": "hama",
    "SY06": "latakia",
    "SY07": "idlib",
    "SY08": "hasakah",
    "SY09": "deir-ez-zor",
    "SY10": "tartus",
    "SY11": "raqqa",
    "SY12": "daraa",
    "SY13": "sweida",
    "SY14": "quneitra",
}


def http_json(url: str, payload: dict | None = None) -> dict:
    headers = {"User-Agent": "SyrianZoneAtlas/1.0 (+https://syrian.zone/atlas/vegetation)"}
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def sign_href(href: str) -> str:
    url = f"{SAS_SIGN}?href={urllib.parse.quote(href, safe='')}"
    return http_json(url)["href"]


def download_bytes(url: str) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "SyrianZoneAtlas/1.0 (+https://syrian.zone/atlas/vegetation)"},
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        return resp.read()


def build_masks(bounds: list[float]) -> tuple[np.ndarray, dict[str, np.ndarray], np.ndarray, np.ndarray]:
    """Build Syria mask, per-governorate index masks, and cell center (lon, lat)."""
    lon_min, lat_min, lon_max, lat_max = bounds
    lons = lon_min + (np.arange(GRID_W) + 0.5) * ((lon_max - lon_min) / GRID_W)
    lats = lat_max - (np.arange(GRID_H) + 0.5) * ((lat_max - lat_min) / GRID_H)
    lon_grid, lat_grid = np.meshgrid(lons, lats)

    geo = json.loads(ADMIN1_GEOJSON.read_text(encoding="utf-8"))
    inside = np.zeros((GRID_H, GRID_W), dtype=bool)
    gov_masks: dict[str, np.ndarray] = {}

    from shapely.geometry import Point

    for feat in geo["features"]:
        props = feat["properties"]
        pcode = props.get("ADM1_PCODE") or props.get("pcode") or ""
        gid = PCODE_TO_GOV.get(pcode)
        if not gid:
            raise RuntimeError(f"Unmapped admin1 feature pcode={pcode!r}")
        geom = shape(feat["geometry"])
        pgeom = prep(geom)
        minx, miny, maxx, maxy = geom.bounds
        cand_y, cand_x = np.where(
            (lon_grid >= minx) & (lon_grid <= maxx) & (lat_grid >= miny) & (lat_grid <= maxy)
        )
        mask = np.zeros((GRID_H, GRID_W), dtype=bool)
        for y, x in zip(cand_y.tolist(), cand_x.tolist()):
            if pgeom.contains(Point(float(lon_grid[y, x]), float(lat_grid[y, x]))):
                mask[y, x] = True
        gov_masks[gid] = mask
        inside |= mask

    return inside, gov_masks, lon_grid, lat_grid


def precompute_modis_lookup(
    lon_grid: np.ndarray, lat_grid: np.ndarray, inside: np.ndarray
) -> dict[tuple[int, int], tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]]:
    """Map every inside-Syria cell center to MODIS sinusoidal (tile_h, tile_v, row, col)."""
    transformer = Transformer.from_crs("EPSG:4326", MODIS_SINU_PROJ, always_xy=True)
    ys, xs = np.where(inside)
    mx, my = transformer.transform(lon_grid[ys, xs], lat_grid[ys, xs])

    # MODIS Sinusoidal origin: top-left of h0v0 is (-18*T, +9*T).
    tile_h = np.floor(mx / MODIS_TILE_SIZE_M + 18.0).astype(int)
    tile_v = np.floor(9.0 - my / MODIS_TILE_SIZE_M).astype(int)

    x_in_tile = mx - (tile_h - 18.0) * MODIS_TILE_SIZE_M
    y_in_tile = (9.0 - tile_v) * MODIS_TILE_SIZE_M - my

    col = np.clip(np.floor(x_in_tile / MODIS_PIXEL_M).astype(int), 0, MODIS_PIXELS - 1)
    row = np.clip(np.floor(y_in_tile / MODIS_PIXEL_M).astype(int), 0, MODIS_PIXELS - 1)

    lookup: dict[tuple[int, int], tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]] = {}
    for h, v in sorted(set(zip(tile_h.tolist(), tile_v.tolist()))):
        sel = (tile_h == h) & (tile_v == v)
        lookup[(h, v)] = (ys[sel], xs[sel], row[sel], col[sel])
    return lookup


def target_months() -> list[tuple[int, int, str]]:
    """Hybrid timeline: April 2012..2026 + every available month of 2025..2026."""
    months: dict[tuple[int, int], str] = {}
    for yr in range(2012, 2027):
        months[(yr, 4)] = "spring"
    for yr in (2025, 2026):
        for mo in range(1, 13):
            months.setdefault((yr, mo), "monthly")
    return [(yr, mo, kind) for (yr, mo), kind in sorted(months.items())]


def find_modis_month_tiles(year: int, month: int) -> tuple[str | None, str | None, dict[tuple[int, int], tuple[str, str]]]:
    """Pick the MODIS 16-day acquisition starting in `year-month` with both tiles (prefer Terra MOD13A1, fallback Aqua MYD13A1)."""
    next_y, next_m = (year + 1, 1) if month == 12 else (year, month + 1)
    start = f"{year:04d}-{month:02d}-01T00:00:00Z"
    end = f"{next_y:04d}-{next_m:02d}-01T00:00:00Z"
    prefix = f"{year:04d}-{month:02d}-"
    res = http_json(
        STAC_SEARCH,
        {
            "collections": [COLLECTION],
            "bbox": [35.6, 32.3, 42.4, 37.35],
            "datetime": f"{start}/{end}",
            "limit": 60,
        },
    )
    by_sensor_date: dict[tuple[str, str], dict[tuple[int, int], tuple[str, str]]] = {}
    for feat in res.get("features", []):
        fid = feat["id"]
        if fid.startswith("MOD13A1."):
            sensor = "Terra"
        elif fid.startswith("MYD13A1."):
            sensor = "Aqua"
        else:
            continue
        props = feat["properties"]
        h = props.get("modis:horizontal-tile")
        v = props.get("modis:vertical-tile")
        if (h, v) not in ((20, 5), (21, 5)):
            continue
        dt = (props.get("start_datetime") or props.get("datetime") or "")[:10]
        if not dt.startswith(prefix):
            continue
        assets = feat["assets"]
        if "500m_16_days_NDVI" not in assets or "500m_16_days_pixel_reliability" not in assets:
            continue
        ndvi_href = assets["500m_16_days_NDVI"]["href"]
        rel_href = assets["500m_16_days_pixel_reliability"]["href"]
        by_sensor_date.setdefault((sensor, dt), {})[(h, v)] = (ndvi_href, rel_href)

    for sensor in ("Terra", "Aqua"):
        complete = [
            dt
            for (s, dt), tiles in by_sensor_date.items()
            if s == sensor and (20, 5) in tiles and (21, 5) in tiles
        ]
        if complete:
            best = min(complete, key=lambda dt: abs(int(dt[8:10]) - 10))
            return best, sensor, by_sensor_date[(sensor, best)]
    return None, None, {}


def sample_tile_3x3(
    arr: np.ndarray,
    rows: np.ndarray,
    cols: np.ndarray,
    reliability: np.ndarray,
) -> np.ndarray:
    """Compute reliable-pixel 3x3 median NDVI around each MODIS (row, col).

    Only NASA MODIS pixel reliability codes 0 (good) and 1 (marginal) are
    accepted; fill (-1), snow/ice (2), cloudy (3), and out-of-range values
    are masked to NaN before taking the median.
    """
    h, w = arr.shape
    if reliability.shape != arr.shape:
        raise ValueError(f"Reliability mask shape {reliability.shape} != NDVI shape {arr.shape}")
    samples = []
    for dr in (-1, 0, 1):
        rr = np.clip(rows + dr, 0, h - 1)
        for dc in (-1, 0, 1):
            cc = np.clip(cols + dc, 0, w - 1)
            vals = arr[rr, cc].astype(np.float32)
            rel = reliability[rr, cc]
            unusable = (vals < -2000) | (vals > 10000) | ((rel != 0) & (rel != 1))
            vals[unusable] = np.nan
            samples.append(vals)
    stack = np.stack(samples, axis=0)
    with np.errstate(all="ignore"):
        med = np.nanmedian(stack, axis=0)
    return med * 0.0001  # MODIS MOD13A1 scale factor


def encode_ndvi(ndvi_grid: np.ndarray, inside: np.ndarray) -> np.ndarray:
    out = np.zeros((GRID_H, GRID_W), dtype=np.uint8)
    valid = inside & np.isfinite(ndvi_grid)
    missing = inside & ~np.isfinite(ndvi_grid)
    scaled = np.clip((ndvi_grid[valid] - NDVI_MIN) / (NDVI_MAX - NDVI_MIN), 0.0, 1.0)
    out[valid] = np.round(scaled * (NDVI_CODES - 1)).astype(np.uint8) + 1
    out[missing] = 255
    return out


def fetch_frame(
    year: int,
    month: int,
    kind: str,
    inside: np.ndarray,
    gov_masks: dict[str, np.ndarray],
    lookup: dict[tuple[int, int], tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]],
) -> tuple[dict, np.ndarray] | None:
    acq_date, sensor, tiles = find_modis_month_tiles(year, month)
    if not acq_date or not sensor:
        print(f"  WARN: no complete MODIS tiles for {year:04d}-{month:02d}")
        return None

    ndvi_grid = np.full((GRID_H, GRID_W), np.nan, dtype=np.float32)

    for tile_key, (ndvi_href, rel_href) in tiles.items():
        if tile_key not in lookup:
            continue
        ndvi_raw = download_bytes(sign_href(ndvi_href))
        rel_raw = download_bytes(sign_href(rel_href))
        arr = tifffile.imread(io.BytesIO(ndvi_raw))
        rel = tifffile.imread(io.BytesIO(rel_raw))
        ys, xs, rows, cols = lookup[tile_key]
        ndvi_grid[ys, xs] = sample_tile_3x3(arr, rows, cols, rel)

    valid_nat = inside & np.isfinite(ndvi_grid)
    nat_vals = ndvi_grid[valid_nat]
    nat_mean = round(float(np.mean(nat_vals)), 4) if nat_vals.size else None
    green_share = round(float(np.mean(nat_vals >= GREEN_THRESHOLD)), 4) if nat_vals.size else None
    coverage = round(float(valid_nat.sum() / inside.sum()), 4)

    gov_means: dict[str, float | None] = {}
    for gid, mask in sorted(gov_masks.items()):
        v = ndvi_grid[mask & np.isfinite(ndvi_grid)]
        gov_means[gid] = round(float(np.mean(v)), 4) if v.size else None

    encoded = encode_ndvi(ndvi_grid, inside)
    meta = {
        "ym": f"{year:04d}-{month:02d}",
        "year": year,
        "month": month,
        "kind": kind,
        "satellite": sensor,
        "acquired": acq_date,
        "mean": nat_mean,
        "greenShare": green_share,
        "coverage": coverage,
        "governorates": gov_means,
    }
    print(f"  OK {meta['ym']} ({sensor}, {acq_date}): mean={nat_mean}, green={green_share}, cov={coverage}")
    return meta, encoded


def main() -> int:
    veg = json.loads(VEG_JSON.read_text(encoding="utf-8"))
    bounds = veg["landCover"]["bounds"]
    print(f"Building Syria admin-1 masks ({GRID_W}x{GRID_H}) for bounds={bounds}...")
    inside, gov_masks, lon_grid, lat_grid = build_masks(bounds)
    lookup = precompute_modis_lookup(lon_grid, lat_grid, inside)
    print(f"Inside Syria cells: {int(inside.sum())} across tiles {list(lookup.keys())}")

    targets = target_months()
    print(f"Fetching {len(targets)} MODIS MOD13A1 frames in parallel...")

    results: list[tuple[dict, np.ndarray]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futs = [
            pool.submit(fetch_frame, yr, mo, kind, inside, gov_masks, lookup)
            for (yr, mo, kind) in targets
        ]
        for fut in futs:
            item = fut.result()
            if item is not None:
                results.append(item)

    results.sort(key=lambda pair: pair[0]["ym"])
    if not results:
        raise RuntimeError("No MODIS frames were built.")

    frames_meta = [m for m, _ in results]
    packed_raw = b"".join(arr.tobytes() for _, arr in results)
    compressed = zlib.compress(packed_raw, level=9)
    digest = hashlib.sha256(compressed).hexdigest()
    short_hash = digest[:12]

    OUT_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    bin_name = f"ndvi-{short_hash}.bin"
    bin_path = OUT_ASSETS_DIR / bin_name
    tmp_bin = OUT_ASSETS_DIR / f".{bin_name}.tmp"
    tmp_bin.write_bytes(compressed)
    os.replace(tmp_bin, bin_path)

    manifest = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": {
            "product": "MOD13A1 / MYD13A1 v061",
            "satellite": "Terra / Aqua (MODIS)",
            "resolutionMeters": 500,
            "doi": "10.5067/MODIS/MOD13A1.061",
            "license": "Public Domain (NASA LP DAAC)",
            "catalogUrl": "https://planetarycomputer.microsoft.com/dataset/modis-13A1-061",
        },
        "grid": {
            "width": GRID_W,
            "height": GRID_H,
            "bounds": bounds,
            "ndviMin": NDVI_MIN,
            "ndviMax": NDVI_MAX,
            "codes": NDVI_CODES,
            "greenThreshold": GREEN_THRESHOLD,
            "insideCells": int(inside.sum()),
            "url": f"/assets/atlas/vegetation/{bin_name}",
            "packedBytes": len(compressed),
            "sha256": digest,
        },
        "frames": frames_meta,
    }

    tmp_manifest = OUT_MANIFEST.with_name(f".{OUT_MANIFEST.name}.tmp")
    tmp_manifest.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    os.replace(tmp_manifest, OUT_MANIFEST)

    # Remove older ndvi-*.bin files only after the new binary and manifest are published.
    for old in OUT_ASSETS_DIR.glob("ndvi-*.bin"):
        if old != bin_path:
            old.unlink()
    print(
        f"Wrote {bin_path.relative_to(ROOT)} ({len(compressed) / 1024:.1f} KiB, {len(frames_meta)} frames) "
        f"and {OUT_MANIFEST.relative_to(ROOT)}."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
