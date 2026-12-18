"""Audit NASA monthly granules and stage content-addressed Atlas Nights releases."""
from __future__ import annotations

import calendar
import datetime as dt
import hashlib
import fcntl
import io
import json
import re
import tempfile
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from importlib import import_module
from pathlib import Path
from urllib.parse import urlsplit
import zlib

import h5py
import httpx
import numpy as np

import nightlights_precision as precision
import nightlights_detail as detail
from nightlights_detail import atomic_write

ASSET_ROOT = "/assets/atlas/nights/"
METHOD = "all-angle-snow-free-parent-cell-v1"
TILES = ("h21v05", "h22v05")

BASE = "https://ladsweb.modaps.eosdis.nasa.gov/archive/allData/5200"
GRANULE = re.compile(r"(VNP46A3|VJ146A3)\.A(\d{7})\.(h21v05|h22v05)\.(\d{3})\.(\d{13})\.h5")
SUOMI_GAP = {
    "ym": "2026-11", "reason": "incomplete_observation_period",
    "delivery_ended_at": "2026-11-02T15:40:00Z",
    "whole_tile_check": {
        "file_id": "VNP46A3.A2026305.h21v05.002.2026317182821.h5",
        "quality": {"good": 0, "poor": 2887407, "historical": 62405, "missing": 2810188},
        "observation_count_range": [0, 2],
    },
}


class CoverageGap(ValueError):
    """The source opened, but its observation window or quality was insufficient."""


@dataclass(frozen=True)
class Product:
    name: str
    satellite: str
    platform_names: tuple[str, ...]
    first: str
    last: str | None = None
    collection: str = "002"

    @property
    def series(self):
        return self.name.lower()

    @property
    def doi(self):
        return f"10.5067/VIIRS/{self.name}.{self.collection}"


PRODUCTS = {p.series: p for p in (
    Product("VNP46A3", "Suomi NPP", ("SUOMI-NPP",), "2012-01", "2026-11"),
    Product("VJ146A3", "NOAA-20", ("NOAA-20", "JPSS-1", "JPSS1"), "2018-01"),
)}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def month_date(value):
    if not re.fullmatch(r"\d{4}-\d{2}", value):
        raise ValueError(f"Expected YYYY-MM, got {value!r}.")
    return dt.date.fromisoformat(value + "-01")


def next_month(date):
    return (date.replace(day=28) + dt.timedelta(days=4)).replace(day=1)


def calendar_months(start, end):
    date, stop = month_date(start), month_date(end)
    if stop < date:
        raise ValueError("The end month precedes the start month.")
    while date <= stop:
        yield date.strftime("%Y-%m")
        date = next_month(date)


def listing(client, url):
    inventory_url = url.rstrip("/") + ".json"
    for attempt in range(3):
        try:
            response = client.get(inventory_url)
            if response.status_code == 404:
                return []
            response.raise_for_status()
            if response.url.host != urlsplit(url).hostname:
                raise ValueError(f"Unexpected listing redirect for {url}")
            payload = response.json()
            content = payload.get("content") if isinstance(payload, dict) else None
            if not isinstance(content, list) or not all(isinstance(row, dict) and isinstance(row.get("name"), str)
                                                        for row in content):
                raise ValueError(f"Invalid NASA archive inventory for {url}")
            return [row["name"] for row in content if row.get("resourceType") == "File"]
        except (httpx.TransportError, ValueError):
            if attempt == 2:
                raise


def candidates(product, ym, directories, client=None):
    date = month_date(ym)
    url = f"{BASE}/{product.name}/{date:%Y/%j}/"
    sources = {}
    if directories:
        for directory in directories:
            for path in sorted(directory.glob(f"{product.name}.A{date:%Y%j}.*.h5")):
                sources.setdefault(path.name, path)
    else:
        sources = {name: url + name for name in listing(client, url) if GRANULE.fullmatch(name)}
    tiles = {tile: [] for tile in TILES}
    rejected = []
    for name, source in sources.items():
        match = GRANULE.fullmatch(name)
        if not match:
            continue
        name_product, acquisition, tile, collection, revision = match.groups()
        if (name_product, acquisition, collection) != (product.name, date.strftime("%Y%j"), product.collection):
            rejected.append({"file_id": name, "reason": "unexpected_product_date_or_collection"})
            continue
        try:
            produced = dt.datetime.strptime(revision, "%Y%j%H%M%S")
            if produced.strftime("%Y%j%H%M%S") != revision or produced.date() < date:
                raise ValueError()
        except ValueError:
            rejected.append({"file_id": name, "reason": "invalid_production_revision"})
            continue
        tiles[tile].append(source)
    return {tile: sorted(values, key=lambda source: str(source).rsplit("/", 1)[-1], reverse=True)
            for tile, values in tiles.items()}, rejected


def verify_granule(file, name, product, ym, tile):
    date = month_date(ym)
    ending = date.replace(day=calendar.monthrange(date.year, date.month)[1])

    def attr(key):
        value = file.attrs[key]
        return value.decode() if isinstance(value, bytes) else str(value)

    for key, expected in {
        "ShortName": product.name, "VersionID": product.collection, "LocalGranuleID": name,
        "SensorShortname": "VIIRS", "DataResolution": "15 arc second",
        "HorizontalTileNumber": tile[1:3], "VerticalTileNumber": tile[4:],
    }.items():
        if attr(key) != expected:
            raise ValueError(f"unexpected {key}: {attr(key)}")
    if attr("PlatformShortName").upper() not in product.platform_names:
        raise ValueError(f"unexpected satellite platform: {attr('PlatformShortName')}")
    if (attr("RangeBeginningDate") != date.isoformat() or attr("RangeEndingDate") != ending.isoformat()
            or attr("RangeBeginningTime")[:5] != "00:00" or attr("RangeEndingTime")[:5] != "23:59"):
        raise CoverageGap("incomplete_observation_window")
    group, _, _ = detail.verify_source_grid(file, name, tile)
    if group["lat"].attrs["units"] != b"degrees_north" or group["lon"].attrs["units"] != b"degrees_east":
        raise ValueError("unexpected coordinate units")
    return group


def source_identity(source):
    if isinstance(source, Path):
        with source.open("rb") as file:
            return hashlib.file_digest(file, "sha256").hexdigest()
    return source


def read_source(overview, source, product, ym, tile, frame, inside):
    name = str(source).rsplit("/", 1)[-1]
    encoding = {}

    def read(file, prefetch=None):
        group = verify_granule(file, name, product, ym, tile)
        return precision.field_window(group, frame, prefetch=prefetch, encoding=encoding, inside=inside)

    if isinstance(source, Path):
        with h5py.File(source, "r") as file:
            values = read(file)
    else:
        with httpx.Client(headers=overview.auth_headers(), timeout=45, follow_redirects=True, http2=True) as client:
            remote = overview.RemoteH5File(client, source)
            with h5py.File(remote, "r") as file:
                values = read(file, remote.prefetch_ranges)
    lat, lon, (radiance, quality, count, _) = values
    parents = precision.parent_offsets(frame, lat, lon)
    footprint = inside.ravel()[parents]
    good = (quality.ravel() == 0) & (count.ravel() > 0) & (count.ravel() != 65535)
    if not (footprint & good & np.isfinite(radiance.ravel()) & (radiance.ravel() >= 0)).any():
        raise CoverageGap("no_good_source_observations_in_syria")
    return values, encoding


def input_key(product, ym, identity, sources):
    return digest(precision.json_bytes([product.name, product.collection, ym, identity, sources]))


def cache_month(path, key, build, *, force=False):
    if path.is_file() and not force:
        with np.load(path, allow_pickle=False) as saved:
            if saved["key"].item() == key:
                return json.loads(saved["audit"].item()), saved["means"], saved["counts"], saved["codes"]
    audit, means, counts, codes = build()
    if "stats" in audit and all(row["reason"] != "source_check_failed" for row in audit["rejected"]):
        packed = io.BytesIO()
        np.savez_compressed(packed, key=key, audit=json.dumps(audit), means=means, counts=counts, codes=codes)
        atomic_write(path, packed.getvalue())
    return audit, means, counts, codes


def audit_month(job):
    product, ym, directories, frame, inside, scopes, identity, force = job
    overview = import_module("build-nightlights")
    if product.series == "vnp46a3" and ym == SUOMI_GAP["ym"]:
        return SUOMI_GAP, None, None, None
    if directories:
        tiles, rejected = candidates(product, ym, directories)
    else:
        with httpx.Client(headers=overview.NO_HEADERS, follow_redirects=True, timeout=40) as client:
            try:
                tiles, rejected = candidates(product, ym, directories, client)
            except (httpx.HTTPError, ValueError) as exc:
                return {"ym": ym, "reason": "listing_failed", "detail": str(exc)}, None, None, None
    audit = {"ym": ym, "file_ids": {}, "candidates": {
        tile: [str(source).rsplit("/", 1)[-1] for source in sources] for tile, sources in tiles.items()
    }, "rejected": rejected}
    if ym == product.first:
        audit["review"] = "first_acquisition_month"
    missing = [tile for tile, sources in tiles.items() if not sources]
    if missing:
        return {**audit, "reason": "missing_tiles", "missing_tiles": missing}, None, None, None
    inputs = [[source_identity(source) for source in sources] for sources in tiles.values()]
    key = input_key(product, ym, identity, inputs)
    audit["input_key"] = key
    path = overview.CACHE / "continuity" / f"{key}.npz"

    def build():
        read, encodings = [], {}
        audit["field_encoding"] = encodings
        for tile, sources in tiles.items():
            reasons = set()
            for source in sources:
                name = str(source).rsplit("/", 1)[-1]
                try:
                    values, encodings[tile] = read_source(overview, source, product, ym, tile, frame, inside)
                except CoverageGap as exc:
                    reasons.add(str(exc))
                    rejected.append({"file_id": name, "reason": str(exc)})
                    continue
                except (ValueError, KeyError, OSError, RuntimeError, httpx.HTTPError) as exc:
                    reasons.add("required_tile_failed")
                    rejected.append({"file_id": name, "reason": "source_check_failed", "detail": str(exc)})
                    continue
                audit["file_ids"][tile] = name
                rejected.extend({"file_id": str(older).rsplit("/", 1)[-1], "reason": "superseded_revision"}
                                for older in sources[sources.index(source) + 1:])
                read.append(values)
                break
            else:
                reason = reasons.pop() if len(reasons) == 1 else "required_tile_failed"
                return {**audit, "reason": reason, "tile": tile}, None, None, None

        pairs = {}
        codes, _, national, _, _, review, tile_review = precision.measure(
            read, frame, inside, scopes, overview.LIT_THRESHOLD, overview.LUT_MIN, overview.LUT_MAX,
            overview.LUT_CODES, paired=pairs,
        )
        valid, lit, mean, maximum = national
        cells = int(inside.sum())
        audit.update(quality={region: {key: stats[key] for key in ("class_counts", "lost_coverage", "good_only_cells")}
                              for region, stats in review.items()},
                     tiles=dict(zip(TILES, tile_review, strict=True)))
        audit["regional_coverage"] = {
            region: round(sum(pairs["counts"][offsets, :3].sum(axis=1) > 0) / len(offsets), 4)
            for region, offsets in scopes.items() if len(offsets)
        }
        audit["weak_regions"] = [region for region, share in audit["regional_coverage"].items() if share < 0.9]
        if valid / cells < 0.9:
            return {**audit, "reason": "national_coverage_below_90_percent", "valid_share": valid / cells}, None, None, None
        audit["stats"] = {
            "ym": ym, "year": int(ym[:4]), "month": int(ym[5:]), "mean_radiance": round(mean, 4),
            "max_radiance": round(maximum, 3), "lit_share": round(lit / valid, 4),
            "valid_share": round(valid / cells, 4), "inside_cells": cells,
        }
        return audit, pairs["means"], pairs["counts"], codes

    return cache_month(path, key, build, force=force)


def method_copy(report):
    message = ("شبكة شهرية موحّدة فوق إطار خريطة الأطلس: متوسط الإشعاع الليلي المعاير "
               "(قيم الجودة 0 و1 و2، بما فيها الخلايا المعبأة فجواتيًا) لكل خلية 0.04° تقريبًا. "
               "المقياس اللوني ثابت لجميع الأشهر.")
    if any(row["reason"] == "incomplete_observation_period" for row in report["gaps"]):
        message += (" انتهى إرسال بيانات Suomi NPP في 2 تشرين الثاني 2026. آخر شهر متاح في هذا السجل هو "
                    "تشرين الأول 2026، إذ لم تكتمل فترة الرصد في تشرين الثاني.")
    return message


def release_difference(previous, months, full_digest):
    before = {row["ym"]: row for row in previous.get("months", [])}
    after = {row["ym"]: row for row in months}
    return {
        "previous_grid_sha256": previous.get("grid", {}).get("sha256"),
        "grid_sha256": full_digest,
        "added": sorted(after.keys() - before.keys()),
        "removed": sorted(before.keys() - after.keys()),
        "changed": {ym: {key: [before[ym][key], after[ym][key]] for key in after[ym]
                         if before[ym].get(key) != after[ym][key]}
                    for ym in sorted(before.keys() & after.keys()) if before[ym] != after[ym]},
    }


def stage_release(stage, product, previous, template, results, window, complete, identity):
    stage.mkdir(parents=True, exist_ok=True)
    records, grids = [], []
    audits = []
    for audit, means, counts, codes in results:
        if codes is not None:
            buffer = io.BytesIO()
            np.savez_compressed(buffer, means=means, counts=counts)
            data = buffer.getvalue()
            evidence = f"paired-{audit['ym']}-{digest(data)}.npz"
            atomic_write(stage / evidence, data)
            audit["paired_evidence"] = {"file": evidence, "sha256": digest(data)}
            records.append(audit["stats"])
            grids.append(codes.tobytes())
        audits.append(audit)
        print(f"{product.name} {audit['ym']}: {audit.get('reason', 'accepted')}", flush=True)

    raw = b"".join(grids)
    packed = zlib.compress(raw, 9)
    full_digest = digest(packed)
    report = {
        "series": product.series, "product": product.name, "satellite": product.satellite,
        "collection": product.collection, "doi": product.doi, "units": template["source"]["units"],
        "method": METHOD, "inputs": identity, "complete_calendar": complete, "requested": window,
        "coverage": [records[0]["ym"], records[-1]["ym"]] if records else [],
        "accepted": [row for row in audits if "stats" in row],
        "gaps": [row for row in audits if "reason" in row],
        "grid": {"sha256": full_digest, "raw_sha256": digest(raw), "bytes": len(packed), "raw_bytes": len(raw)},
        "difference": release_difference(previous, records, full_digest),
    }
    report_bytes = precision.json_bytes(report) + b"\n"
    report_hash = digest(report_bytes)
    atomic_write(stage / f"report-{report_hash}.json", report_bytes)
    atomic_write(stage / "report.json", report_bytes)
    if not records:
        raise ValueError(f"No months passed. See {stage / 'report.json'}.")
    name = f"grid-{product.series}-{full_digest}.bin"
    grid = {**template["grid"], "packed_asset": ASSET_ROOT + name,
            "packed_bytes": len(packed), "packed_sha256": full_digest[:12], "sha256": full_digest}
    source = {
        **template["source"], "name_ar": f"NASA Black Marble — {product.name}",
        "name_en": f"NASA Black Marble {product.name} (Monthly, Collection 2.0)",
        "satellite": product.satellite, "instrument": "VIIRS", "product": product.name,
        "collection": product.collection, "doi": product.doi, "url": f"https://doi.org/{product.doi}",
    }
    manifest = {key: value for key, value in template.items() if key != "evidence"}
    if previous.get("evidence") and previous["evidence"]["grid_sha256"] == full_digest and previous["months"] == records:
        manifest["evidence"] = previous["evidence"]
    manifest.update(
        version=2 if "evidence" in manifest else 1, series=product.series, source=source, grid=grid,
        report={"sha256": report_hash, "asset": ASSET_ROOT + f"report-{report_hash}.json"},
        method_ar=method_copy(report), months=records, count=len(records),
        standfirst_ar=f"قياسات الإضاءة الليلية في سوريا من القمر الصناعي {product.satellite}.",
        skipped_months=[{key: row[key] for key in ("ym", "reason")} for row in report["gaps"]],
        generated_at=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    )
    atomic_write(stage / name, packed)
    atomic_write(stage / "manifest.json", precision.json_bytes(manifest) + b"\n")
    return manifest


def validate(stage, *, require_complete=False):
    manifest = json.loads((stage / "manifest.json").read_bytes())
    product = PRODUCTS[manifest["series"]]
    grid = manifest["grid"]
    name = f"grid-{product.series}-{grid['sha256']}.bin"
    report_name = f"report-{manifest['report']['sha256']}.json"
    if (grid["packed_asset"] != ASSET_ROOT + name or manifest["report"]["asset"] != ASSET_ROOT + report_name
            or manifest["source"]["doi"] != product.doi or manifest["source"]["satellite"] != product.satellite
            or manifest["source"]["product"] != product.name or manifest["source"]["collection"] != product.collection
            or not re.fullmatch(r"[a-f0-9]{64}", grid["sha256"])
            or not re.fullmatch(r"[a-f0-9]{64}", manifest["report"]["sha256"])):
        raise ValueError("Unexpected product or asset identity.")
    packed = (stage / name).read_bytes()
    report_bytes = (stage / report_name).read_bytes()
    if report_bytes != (stage / "report.json").read_bytes():
        raise ValueError("The manifest does not describe the latest staging report.")
    if (digest(packed) != grid["sha256"] or grid["packed_sha256"] != grid["sha256"][:12]
            or len(packed) != grid["packed_bytes"] or digest(report_bytes) != manifest["report"]["sha256"]):
        raise ValueError("Staged release failed SHA-256 or length verification.")
    report = json.loads(report_bytes)
    try:
        raw = zlib.decompress(packed)
    except zlib.error as exc:
        raise ValueError("Invalid staged grid encoding.") from exc
    dates = [row["ym"] for row in manifest["months"]]
    if (not dates or dates != sorted(set(dates)) or manifest["count"] != len(dates)
            or len(raw) != grid["rows"] * grid["cols"] * len(dates)
            or len(raw) != grid["bytes_per_month"] * len(dates)
            or report["series"] != product.series or report["doi"] != product.doi or report["method"] != METHOD
            or report["grid"] != {"sha256": digest(packed), "raw_sha256": digest(raw),
                                  "bytes": len(packed), "raw_bytes": len(raw)}
            or [row["stats"] for row in report["accepted"]] != manifest["months"]
            or [{key: row[key] for key in ("ym", "reason")} for row in report["gaps"]] != manifest["skipped_months"]
            or manifest["method_ar"] != method_copy(report)):
        raise ValueError("Staged overview disagrees with its report.")
    for row in report["accepted"]:
        evidence = row["paired_evidence"]
        name_for_month = f"paired-{row['ym']}-{evidence['sha256']}.npz"
        if (evidence["file"] != name_for_month or not re.fullmatch(r"[a-f0-9]{64}", evidence["sha256"])
                or digest((stage / name_for_month).read_bytes()) != evidence["sha256"]):
            raise ValueError(f"{row['ym']}: paired evidence failed verification.")
    if require_complete:
        start, end = report["requested"]
        latest = product.last or (dt.date.today().replace(day=1) - dt.timedelta(days=1)).strftime("%Y-%m")
        accounted = dates + [row["ym"] for row in report["gaps"]]
        if (not report["complete_calendar"] or start != product.first or end != latest
                or sorted(accounted) != list(calendar_months(start, end))
                or any(row["reason"] == "listing_failed" for row in report["gaps"])
                or (report["inputs"]["source_mode"] == "local"
                    and any(row["reason"] == "missing_tiles" for row in report["gaps"]))):
            raise ValueError("Promotion requires a complete calendar without listing failures.")
    return manifest, report, {name: packed, report_name: report_bytes}


def promote(stage, target, assets, review=None):
    lock_name = f"atlas-nights-promotion-{digest(str(target.resolve()).encode())}.lock"
    with (Path(tempfile.gettempdir()) / lock_name).open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        promote_locked(stage, target, assets, review)


def promote_locked(stage, target, assets, review):
    manifest, report, files = validate(stage, require_complete=True)
    product = PRODUCTS[manifest["series"]]
    previous = json.loads(target.read_bytes()) if target.exists() else None
    old_dates = {row["ym"] for row in previous["months"]} if previous else set()
    if not old_dates <= {row["ym"] for row in manifest["months"]}:
        raise ValueError("Promotion would drop dates from the current release.")
    if report["difference"] != release_difference(previous or {}, manifest["months"], manifest["grid"]["sha256"]):
        raise ValueError("The published baseline changed after staging.")
    if product.series == "vj146a3":
        from nightlights_overlap import verify_approval
        verify_approval(review, manifest, report)
    for name, data in files.items():
        dest = assets / name
        if not dest.exists():
            atomic_write(dest, data)
        if dest.read_bytes() != data:
            raise ValueError(f"Published asset failed verification: {dest}")
    if (json.loads(target.read_bytes()) if target.exists() else None) != previous:
        raise ValueError("The published manifest changed during promotion.")
    if previous:
        previous_bytes = precision.json_bytes(previous) + b"\n"
        atomic_write(stage / f"previous-manifest-{digest(previous_bytes)}.json", previous_bytes)
    atomic_write(target, precision.json_bytes(manifest) + b"\n")


def safe_stage(path, root):
    path = path.resolve()
    if any(path.is_relative_to(root / directory) for directory in ("public", "resources")):
        raise ValueError("Use a staging directory outside public/ and resources/.")
    return path


def run(args, overview):
    product = PRODUCTS[args.product]
    target = overview.MANIFEST_PATH if product.series == "vnp46a3" else overview.MANIFEST_PATH.with_name("atlas-nights-vj146a3.json")
    if args.compare:
        from nightlights_overlap import compare_stages
        if not args.review or args.review.suffix != ".json" or not args.holdout:
            raise ValueError("--compare requires --review FILE.json and --holdout YEAR.")
        compare_stages(*args.compare, args.review, args.holdout, overview)
        return
    if args.validate:
        validate(args.validate)
        print("Staged release verified.")
        return
    if args.promote:
        manifest, *_ = validate(args.promote)
        if manifest["series"] != product.series:
            raise ValueError("--product must match the staged release.")
        promote(args.promote, target, overview.GRID_PATH.parent, args.review)
        return

    stage = safe_stage(args.output, overview.ROOT)
    if args.hdf_dir and not all(path.is_dir() for path in args.hdf_dir):
        raise ValueError("Every --hdf-dir must exist.")
    if not args.hdf_dir:
        overview.token()
    template = json.loads(overview.MANIFEST_PATH.read_bytes())
    previous = json.loads(target.read_bytes()) if target.exists() else {}
    frame = overview.load_frame()
    inside = overview.syria_cell_mask(frame)
    if not inside.any():
        raise ValueError("Syria mask is empty.")
    places = (overview.ROOT / "resources/data/atlas-nights-places.json").read_bytes()
    scopes = precision.bound(json.loads(places), template["grid"], inside)
    identity = {
        "frame": frame, "source_mode": "local" if args.hdf_dir else "laads", "mask_sha256": digest(inside.tobytes()), "places_sha256": digest(places),
        "algorithm_sha256": digest(b"".join(Path(file).read_bytes() for file in
            (__file__, overview.__file__, precision.__file__, detail.__file__))), "method": METHOD, "threshold": overview.LIT_THRESHOLD,
    }
    latest = product.last or (dt.date.today().replace(day=1) - dt.timedelta(days=1)).strftime("%Y-%m")
    first, last = args.start or product.first, args.end or latest
    if first < product.first or last > latest:
        raise ValueError(f"Use dates in the expected {product.name} calendar {product.first} through {latest}.")
    months = [ym for ym in calendar_months(first, last) if not args.pilot or ym[5:] in ("01", "04", "07", "10")]
    if not months:
        raise ValueError("No matching months in the requested calendar.")
    complete = not args.pilot and first == product.first and last == latest
    jobs = ((product, ym, args.hdf_dir, frame, inside, scopes, identity, args.force) for ym in months)
    if args.workers == 1:
        stage_release(stage, product, previous, template, map(audit_month, jobs), [first, last], complete, identity)
    else:
        with ProcessPoolExecutor(max_workers=args.workers) as pool:
            stage_release(stage, product, previous, template, pool.map(audit_month, jobs), [first, last], complete, identity)
    validate(stage)
