"""Compare unadjusted monthly cell means from the two Black Marble products."""
from __future__ import annotations

import io
import json
from collections import defaultdict

import numpy as np

from nightlights_continuity import PRODUCTS, calendar_months, digest, validate
from nightlights_detail import atomic_write
from nightlights_precision import CLASSES, bound, json_bytes

SEASONS = ("winter", "spring", "summer", "autumn")
BANDS = ("all", "below_0.05", "0.05_to_threshold", "at_threshold_to_5", "at_least_5")


def paired_arrays(stage, row):
    evidence = row["paired_evidence"]
    name = f"paired-{row['ym']}-{evidence['sha256']}.npz"
    if evidence["file"] != name:
        raise ValueError(f"{row['ym']}: unexpected paired evidence filename.")
    data = (stage / name).read_bytes()
    if digest(data) != evidence["sha256"]:
        raise ValueError(f"{row['ym']}: paired evidence digest mismatch.")
    with np.load(io.BytesIO(data), allow_pickle=False) as arrays:
        return arrays["means"], arrays["counts"]


def summarise(samples):
    footprint = sum(row[0] for row in samples)
    a = np.concatenate([row[1] for row in samples])
    b = np.concatenate([row[2] for row in samples])
    a_lit = np.concatenate([row[3] for row in samples])
    b_lit = np.concatenate([row[4] for row in samples])
    differences = b - a
    return {
        "footprint_cell_months": footprint, "common_cells": len(a),
        "common_coverage": len(a) / footprint if footprint else None,
        "suomi_mean": float(a.mean()) if len(a) else None,
        "noaa20_mean": float(b.mean()) if len(b) else None,
        "mean_difference": float(differences.mean()) if len(a) else None,
        "median_difference": float(np.median(differences)) if len(a) else None,
        "lit_share_difference_pp": float((b_lit.mean() - a_lit.mean()) * 100) if len(a) else None,
        "threshold_disagreement": float(np.mean(a_lit != b_lit)) if len(a) else None,
        "common_quality_mix": {
            name: dict(zip(CLASSES, np.sum([row[index] for row in samples], axis=0).tolist(), strict=True))
            for name, index in (("vnp46a3", 5), ("vj146a3", 6))
        },
    }


def samples_for(a, b, ac, bc, offsets, threshold):
    a_values, b_values = a[offsets], b[offsets]
    paired = np.isfinite(a_values) & np.isfinite(b_values)
    # Anchor brightness bands to the unadjusted Suomi record, including its
    # cells with missing NOAA-20 values in each band's coverage denominator.
    edges = np.digitize(a_values, [0.05, threshold, 5])
    for index, name in enumerate(BANDS):
        candidate = np.ones(len(offsets), dtype=bool) if index == 0 else np.isfinite(a_values) & (edges == index - 1)
        matched = paired & candidate
        left, right = a_values[matched], b_values[matched]
        selected = offsets[matched]
        yield name, (int(candidate.sum()), left, right, left >= threshold, right >= threshold,
                     ac[selected].sum(axis=0), bc[selected].sum(axis=0))


def offsets_by_area(overview, manifest):
    frame = overview.load_frame()
    mask = overview.syria_cell_mask(frame)
    places = json.loads((overview.ROOT / "resources/data/atlas-nights-places.json").read_bytes())
    scopes = bound(places, manifest["grid"], mask)
    lon = frame["min_lon"] + (np.arange(frame["cols"]) + 0.5) * frame["cell_lon"]
    return {
        "syria": np.flatnonzero(mask), **scopes,
        "coast": np.union1d(scopes["latakia"], scopes["tartus"]),
        "40e_junction": np.flatnonzero(mask & (np.abs(lon - 40) <= 0.1)),
    }


def write_plot(path, rows):
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure
    import datetime as dt

    months = {row["ym"]: row for row in rows}
    dates = list(calendar_months(rows[0]["ym"], rows[-1]["ym"]))
    x = [dt.date.fromisoformat(ym + "-01") for ym in dates]
    figure = Figure(figsize=(10, 5), layout="constrained")
    FigureCanvasAgg(figure)
    ax, delta = figure.subplots(2, 1, sharex=True)
    for field, label in (("suomi_mean", "Suomi NPP · VNP46A3"), ("noaa20_mean", "NOAA-20 · VJ146A3")):
        ax.plot(x, [months[ym][field] if ym in months else np.nan for ym in dates], ".-", label=label)
    delta.plot(x, [months[ym]["mean_difference"] if ym in months else np.nan for ym in dates], ".-")
    delta.axhline(0, color="grey", linewidth=1)
    ax.set(title="Syria monthly night lights on common cells", ylabel="Mean (nW/cm²/sr)")
    delta.set(ylabel="NOAA-20 − Suomi NPP\n(nW/cm²/sr)", xlabel="Month")
    ax.legend()
    figure.savefig(path, dpi=160)


def persistent_offset(rows, field):
    monthly = [r[field] for r in rows if r[field] is not None]
    if len(monthly) < 4:
        return None
    return next((label for sign, label in ((1, "positive"), (-1, "negative"))
                 if sum(sign * difference > 0 for difference in monthly) / len(monthly) >= 0.75), None)


def compare_stages(suomi, noaa, output, holdout, overview):
    a, left, _ = validate(suomi)
    b, right, _ = validate(noaa)
    if (a["series"], b["series"]) != ("vnp46a3", "vj146a3"):
        raise ValueError("Compare the Suomi NPP stage first and the NOAA-20 stage second.")
    comparable = ("frame", "mask_sha256", "places_sha256", "threshold", "method")
    if any(left["inputs"][key] != right["inputs"][key] for key in comparable):
        raise ValueError("Stage both products with the same geometry, mask, threshold and algorithm.")
    scopes = offsets_by_area(overview, a)
    threshold = left["inputs"]["threshold"]
    first = {row["ym"]: row for row in left["accepted"]}
    second = {row["ym"]: row for row in right["accepted"]}
    common = sorted(first.keys() & second.keys())
    seasons = {"pilot": set(), "holdout": set()}
    grouped = defaultdict(list)
    by_year = defaultdict(list)
    monthly = []
    for ym in common:
        av, ac = paired_arrays(suomi, first[ym])
        bv, bc = paired_arrays(noaa, second[ym])
        season = SEASONS[(int(ym[5:]) % 12) // 3]
        group = "holdout" if int(ym[:4]) == holdout else "pilot"
        seasons[group].add(season)
        for area, offsets in scopes.items():
            for band, sample in samples_for(av, bv, ac, bc, offsets, threshold):
                grouped[group, area, season, band].append(sample)
                if area == "syria" and band == "all":
                    by_year[int(ym[:4])].append(sample)
                    monthly.append({"ym": ym, "group": group, **summarise([sample])})
    split = {group: [row for row in monthly if row["group"] == group] for group in seasons}
    offsets = {}
    for field in ("mean_difference", "median_difference", "lit_share_difference_pp"):
        flags = {group: persistent_offset(rows, field) for group, rows in split.items()}
        offsets[field] = {**flags, "repeated_in_holdout": flags["pilot"] is not None and flags["pilot"] == flags["holdout"]}
    overlap_window = [max(left["requested"][0], right["requested"][0]), min(left["requested"][1], right["requested"][1])]
    expected_first = PRODUCTS["vj146a3"].first
    expected_last = "2026-10"
    expected = set(calendar_months(expected_first, expected_last))
    accounted = [{row["ym"] for row in report["accepted"] + report["gaps"]
                  if row.get("reason") not in ("listing_failed", "required_tile_failed")
                  and not (row.get("reason") == "missing_tiles" and report["inputs"]["source_mode"] == "local")}
                 for report in (left, right)]
    report = {
        "method": "paired prequantization means; NOAA-20 minus Suomi NPP; unadjusted",
        "units": left["units"], "threshold": threshold, "holdout_year": holdout,
        "requested_overlap": overlap_window, "common_dates": common,
        "all_overlap_months_audited": all(expected <= calendar for calendar in accounted),
        "reports": {a["series"]: a["report"]["sha256"], b["series"]: b["report"]["sha256"]},
        "only_vnp46a3": sorted(first.keys() - second.keys()),
        "only_vj146a3": sorted(second.keys() - first.keys()),
        "holdout_all_seasons": seasons["holdout"] == set(SEASONS),
        "pilot_years_all_seasons": sorted(year for year in {ym[:4] for ym in common if int(ym[:4]) != holdout}
                                          if all(f"{year}-{month}" in common for month in ("01", "04", "07", "10"))),
        "offset_rule": "at least four paired months, with at least 75% of monthly differences sharing a sign",
        "persistent_offsets": offsets,
        "monthly": monthly,
        "yearly": [{"year": year, "paired_months": len(samples), **summarise(samples)}
                   for year, samples in sorted(by_year.items())],
        "groups": [{"partition": group, "area": area, "season": season, "brightness_band": band, **summarise(samples)}
                   for (group, area, season, band), samples in sorted(grouped.items())],
    }
    atomic_write(output, json_bytes(report) + b"\n")
    if monthly:
        write_plot(output.with_suffix(".png"), monthly)


def verify_approval(path, manifest, report):
    if path is None:
        raise ValueError("NOAA-20 promotion requires the matching overlap report.")
    approval = json.loads(path.read_bytes())
    if (approval.get("reports", {}).get("vj146a3") != manifest["report"]["sha256"]
            or not approval.get("all_overlap_months_audited") or not approval.get("holdout_all_seasons")
            or len(approval.get("pilot_years_all_seasons", [])) < 2):
        raise ValueError("NOAA-20 promotion requires a complete matching overlap review with a held-out year.")
    if any(row["reason"] in ("listing_failed", "required_tile_failed") for row in report["gaps"]):
        raise ValueError("Resolve NOAA-20 listing and granule-read failures before promotion.")
