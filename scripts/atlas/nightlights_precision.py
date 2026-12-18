"""Preserve monthly evidence on the legacy Atlas overview footprint."""
from __future__ import annotations

import hashlib
import json
import zlib
from pathlib import Path

import numpy as np

from nightlights_detail import GROUP, atomic_write

FIELD = "AllAngle_Composite_Snow_Free"
CLASSES = ("good", "poor", "historical", "missing", "unknown")
METHOD = "prequantized_grid"
ASSET_BASE = "/assets/atlas/nights/evidence/"
JANUARY = (
    "VNP46A3.A2026001.h21v05.002.2026041165425.h5",
    "VNP46A3.A2026001.h22v05.002.2026041165459.h5",
)


def field_window(group, frame, *, full=False, prefetch=None, encoding=None, inside=None):
    """Use the archived coordinate vectors, rounded as in the overview metadata."""
    lat, lon = (group[axis][:] for axis in ("lat", "lon"))
    rows = np.flatnonzero((lat >= frame["min_lat"]) & (lat <= frame["max_lat"]))
    cols = np.flatnonzero((lon >= frame["min_lon"]) & (lon <= frame["max_lon"]))
    if not len(rows) or not len(cols):
        raise ValueError("Source tile has an empty overview window.")
    if inside is not None:
        parents = parent_offsets(frame, lat[rows].round(8), lon[cols].round(8))
        footprint = inside.ravel()[parents].reshape(len(rows), len(cols))
        source_rows = np.flatnonzero(footprint.any(axis=1))
        source_cols = np.flatnonzero(footprint.any(axis=0))
        if not len(source_rows):
            raise ValueError("Source tile has no pixels in the Syrian footprint.")
        rows = rows[source_rows[0]:source_rows[-1] + 1]
        cols = cols[source_cols[0]:source_cols[-1] + 1]
    window = np.s_[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1]
    fields = []
    for suffix, dtype, units, fill in (
        ("", "f4", b"nWatts/(cm^2 sr)", -999.9),
        ("_Quality", "u1", b"flag, no units", 255),
        ("_Num", "u2", b"number of observations", 65535),
        ("_Std", "f4", b"nWatts/(cm^2 sr)", -999.9),
    ):
        field = group[f"{FIELD}{suffix}"]
        attrs = field.attrs
        if (field.shape != (len(lat), len(lon)) or field.dtype.newbyteorder("=") != np.dtype(dtype)
            or attrs["units"] != units or attrs["scale_factor"].item() != 1
            or attrs["offset"].item() != 0 or attrs["_FillValue"].item() != np.asarray(fill, dtype=dtype).item()
            or field.fillvalue != np.asarray(fill, dtype=dtype).item()):
            raise ValueError(f"{field.name}: unexpected monthly encoding.")
        if suffix == "_Quality" and not all(item in attrs["Description"] for item in
                (b"0 = Good quality", b"1 = Poor quality", b"2 = Gap filled", b"255 = Fill value")):
            raise ValueError(f"{field.name}: unexpected monthly quality classes.")
        if encoding is not None:
            layout = field.id.get_create_plist()
            filters = [layout.get_filter(index) for index in range(layout.get_nfilters())]
            encoding[FIELD + suffix] = {
                "dtype": field.dtype.str, "shape": list(field.shape),
                "chunks": list(field.chunks) if field.chunks else None,
                "fill": field.fillvalue.item(), "scale": attrs["scale_factor"].item(),
                "offset": attrs["offset"].item(), "units": units.decode(),
                "filters": [{"id": identifier, "flags": flags, "values": list(values), "name": name.decode()}
                            for identifier, flags, values, name in filters],
            }
        fields.append(field)
    if prefetch:
        ranges = []
        for field in fields:
            if field.chunks is None:
                continue
            step_y, step_x = field.chunks
            for y in range(rows[0] // step_y * step_y, rows[-1] + 1, step_y):
                for x in range(cols[0] // step_x * step_x, cols[-1] + 1, step_x):
                    chunk = field.id.get_chunk_info_by_coord((y, x))
                    if chunk.size:
                        ranges.append((chunk.byte_offset, chunk.byte_offset + chunk.size - 1))
        prefetch(ranges)
    return lat[rows].round(8), lon[cols].round(8), [f[:][window] if full else f[window] for f in fields]


def parent_offsets(frame, lat, lon):
    rows, cols = frame["rows"], frame["cols"]
    y = np.clip(np.floor((frame["max_lat"] - lat) / frame["cell_lat"]).astype(int), 0, rows - 1)
    x = np.clip(np.floor((lon - frame["min_lon"]) / frame["cell_lon"]).astype(int), 0, cols - 1)
    return (y[:, None] * cols + x[None, :]).ravel()


def overview_cells(sums, counts, inside, threshold, minimum, maximum, levels):
    """Keep the original tie-to-even log rounding and the pre-rounding outcome."""
    valid = inside & (counts > 0)
    mean = np.divide(sums, counts, out=np.zeros_like(sums), where=valid)
    lit = valid & (mean >= threshold)
    codes = np.full(len(inside), 255, dtype=np.uint8)
    codes[valid & (mean == 0)] = 0
    pos = valid & (mean > 0)
    scaled = 1 + (levels - 1) * np.log(mean[pos] / minimum) / np.log(maximum / minimum)
    codes[pos] = np.clip(np.rint(scaled), 1, levels).astype(np.uint8)
    return mean, valid, lit, codes


def measure(tiles, frame, inside, scopes, threshold, minimum, maximum, levels, *, paired=None):
    inside = inside.ravel()
    size = inside.size
    accounting = np.zeros((len(CLASSES), size), dtype=np.int64)
    sums, good_sums = np.zeros((2, size))
    observations, deviations, tile_review = [], [], []
    for lat, lon, fields in tiles:
        parents = parent_offsets(frame, lat, lon)
        footprint = inside[parents]
        idx = parents[footprint]
        value, quality, num, std = (field.ravel()[footprint] for field in fields)
        usable = np.isfinite(value) & (value >= 0)
        known = quality <= 2
        accepted = usable & known
        # Each pixel is counted once. Unknown flags remain visible even if its radiance is invalid.
        category = np.where(accepted, quality, np.where(known | (quality == 255), 3, 4))
        for flag, cells in enumerate(accounting):
            cells += np.bincount(idx[category == flag], minlength=size)
        good = category == 0
        sums += np.bincount(idx[accepted], weights=value[accepted], minlength=size)
        good_sums += np.bincount(idx[good], weights=value[good], minlength=size)

        # Eligible means a source pixel mapped to an inside parent. Each companion
        # uses its own fill mask, so observed zero counts remain in the distribution.
        observations.append(num[num != 65535])
        deviations.append(std[np.isfinite(std) & (std >= 0)])
        tile_review.append({
            "source_pixels": len(idx), "class_counts": np.bincount(category, minlength=len(CLASSES)).tolist(),
            "max_source": float(value[accepted].max()) if accepted.any() else None,
            "lit_source_pixels": int((value[accepted] >= threshold).sum()),
        })
    counts = accounting[:3].sum(axis=0)
    mean, valid, lit, codes = overview_cells(sums, counts, inside, threshold, minimum, maximum, levels)
    if paired is not None:
        paired.update(means=np.where(valid, mean, np.nan), counts=accounting.T)
    good = valid & (accounting[0] > 0)
    good_mean = np.divide(good_sums, accounting[0], out=np.zeros_like(sums), where=good)

    def summaries(offsets):
        v, g = offsets[valid[offsets]], offsets[good[offsets]]
        a, b = mean[v], good_mean[g]
        classes = accounting[:, offsets]
        # Include the two all-cell means and the paired change on a common denominator.
        series = [len(v), int(lit[offsets].sum()), float(a.mean()) if len(a) else None, float(a.max()) if len(a) else None]
        review = {
            "inside_cells": len(offsets), "class_counts": classes.sum(axis=1).tolist(),
            "with_poor": int((classes[1] > 0).sum()), "with_historical": int((classes[2] > 0).sum()),
            "no_good": len(v) - len(g), "good_only_cells": len(g),
            "good_only_lit_share": float((b >= threshold).mean()) if len(g) else None,
            "matched_all_lit_share": float(lit[g].mean()) if len(g) else None,
            "lost_coverage": (len(v) - len(g)) / len(offsets) if len(offsets) else None,
            "all_input_mean": series[2], "good_only_mean": float(b.mean()) if len(b) else None,
            "matched_all_mean": float(mean[g].mean()) if len(g) else None,
            "matched_change": float((b - mean[g]).mean()) if len(g) else None,
            "lit_share": series[1] / len(v) if len(v) else None,
            "distribution": distribution(a),
        }
        return series, review

    national_offsets = np.flatnonzero(inside)
    national, national_review = summaries(national_offsets)
    regional, review = {}, {"syria": national_review}
    for slug, offsets in scopes.items():
        regional[slug], review[slug] = summaries(offsets)

    num, std = np.concatenate(observations), np.concatenate(deviations)
    keys, frequencies = np.unique(num, return_counts=True)
    quality = {
        "counts": accounting[:, national_offsets].T.tolist(),
        "num_histogram": np.column_stack((keys, frequencies)).tolist(),
        "num_median": float(np.median(num)) if num.size else None, "num_eligible": num.size,
        "std_median": float(np.median(std)) if std.size else None, "std_eligible": std.size,
    }
    return codes, lit, national, regional, quality, review, tile_review


def distribution(values):
    if not len(values):
        return None
    median, p95, p99 = np.percentile(values, [50, 95, 99])
    top = max(1, (len(values) + 99) // 100)
    total = values.sum()
    return {
        "median": float(median), "p95": float(p95), "p99": float(p99), "max": float(values.max()),
        "top_one_percent_share": float(np.partition(values, len(values) - top)[-top:].sum() / total) if total else None,
        "zero_share": float((values == 0).mean()),
    }


def pack_threshold(lit):
    """LSB first within each row-major byte, with zero padding."""
    return np.packbits(lit, bitorder="little").tobytes()


def publish_asset(directory: Path, name, raw):
    packed = zlib.compress(raw, 9)
    digest = hashlib.sha256(packed).hexdigest()
    filename = f"{name}-{digest}.bin"
    atomic_write(directory / filename, packed)
    return {"asset": ASSET_BASE + filename, "bytes": len(packed), "sha256": digest, "raw_bytes": len(raw)}


def json_bytes(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()


def bound(scope, manifest_grid, inside):
    signature = ["rows", "cols", "west", "east", "south", "north", "cell_lon", "cell_lat", "frame_width", "frame_height"]
    if scope["version"] != 1 or scope["signature"] != [manifest_grid[key] for key in signature]:
        raise ValueError("Place lookup does not match the shipped grid.")
    offsets = {slug: [] for slug in scope["slugs"]}
    for start, length, place in scope["runs"]:
        offsets[scope["slugs"][place]].extend(range(start, start + length))
    union = sorted(i for cells in offsets.values() for i in cells)
    if union != np.flatnonzero(inside).tolist():
        raise ValueError("Place lookup does not partition the national footprint.")
    return {slug: np.array(cells) for slug, cells in offsets.items()}


def validate_month(ym, codes, lit, national, shipped, stats, lut, threshold):
    different = int((codes != shipped).sum())
    if different:
        raise ValueError(f"{ym}: {different} codes differ from the shipped frame.")
    valid, count, mean, maximum = national
    if (round(count / valid, 4) != stats["lit_share"] or round(mean, 4) != stats["mean_radiance"]
        or round(maximum, 3) != stats["max_radiance"] or round(valid / stats["inside_cells"], 4) != stats["valid_share"]):
        raise ValueError(f"{ym}: pre-quantisation figures do not reconcile.")
    bounds = np.sqrt(np.array(lut[1:254]) * np.array(lut[2:255]))
    lower = np.r_[0, 0, bounds, 0][codes]
    upper = np.r_[0, bounds, np.inf, np.inf][codes]
    below = (upper < threshold) | ((upper == threshold) & (codes % 2 == 1))
    above = lower >= threshold
    if np.any(lit & (below | (codes == 255))) or np.any(above & ~lit):
        raise ValueError(f"{ym}: threshold outcomes disagree with the radiance bins.")
    ambiguous = (codes != 255) & ~below & ~above
    return {"different_codes": different, "lit": count,
            "ambiguous": int(ambiguous.sum()), "ambiguous_lit": int((ambiguous & lit).sum())}
