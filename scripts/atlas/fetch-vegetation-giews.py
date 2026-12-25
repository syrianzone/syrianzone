#!/usr/bin/env python3
"""
Refresh FAO GIEWS / ASIS dekadal vegetation condition indicators (VHI, MVHI,
ASI, NDVI) and annual seasonal history (2012-present) for all 14 Syrian
governorates in `resources/data/atlas-vegetation.json`.

Sources (public FAO GIEWS Earth Observation CSVs, no API key required):
  - MAP_NDVI_ANOMALY/DATA/vhi_adm1_dekad_data.csv
  - MAP_ASI/DATA/MVHI_Dekad_Season1_data.csv
  - MAP_ASI/DATA/ASI_Dekad_Season1_data.csv
  - GRAPH_NDVI_AGRI/ndvi_adm1_data.csv
  - MAP_ASI/DATA/Mean-VHI_AnnualSummary_Season1_data.csv
  - MAP_ASI/DATA/ASI_AnnualSummary_Season1_data.csv

Usage:
  python scripts/atlas/fetch-vegetation-giews.py
"""

from __future__ import annotations

import csv
import io
import json
import sys
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_PATH = ROOT / "resources" / "data" / "atlas-vegetation.json"
BASE_URL = "https://www.fao.org/giews/earthobservation/"

# FAO GIEWS GAUL ADM1 codes for the 14 Syrian governorates.
ADM1_TO_GOV = {
    "2833": "quneitra",
    "2834": "aleppo",
    "2835": "sweida",
    "2836": "damascus",
    "2837": "rural-damascus",
    "2838": "daraa",
    "2839": "deir-ez-zor",
    "2840": "hama",
    "2841": "hasakah",
    "2842": "homs",
    "2843": "idlib",
    "2844": "latakia",
    "2845": "raqqa",
    "2846": "tartus",
}

MONTHS_AR = [
    "كانون الثاني",
    "شباط",
    "آذار",
    "نيسان",
    "أيار",
    "حزيران",
    "تموز",
    "آب",
    "أيلول",
    "تشرين الأول",
    "تشرين الثاني",
    "كانون الأول",
]

DEKAD_ORDINAL_AR = {1: "الأولى", 2: "الثانية", 3: "الثالثة"}


def fetch_csv(rel_path: str) -> list[dict[str, str]]:
    req = urllib.request.Request(
        BASE_URL + rel_path,
        headers={"User-Agent": "SyrianZoneAtlas/1.0 (+https://syrian.zone/atlas/vegetation)"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        text = resp.read().decode("utf-8", errors="replace")
    return list(csv.DictReader(io.StringIO(text)))


def parse_num(raw: str | None) -> float | None:
    if raw is None:
        return None
    s = raw.strip()
    if not s or s.upper() == "NA":
        return None
    try:
        val = float(s)
    except ValueError:
        return None
    if val < 0:
        return None
    return round(val, 3)


def classify_level(vhi: float | None, asi: float | None) -> str:
    """Matches `vegetationConditionLevel()` in Domain/atlas/vegetation/data.ts."""
    if (asi is not None and asi >= 50) or (vhi is not None and vhi < 0.35):
        return "severe-decline"
    if (asi is not None and asi >= 10) or (vhi is not None and vhi < 0.45):
        return "notable-decline"
    if vhi is not None and vhi >= 0.65:
        return "major-improvement"
    if vhi is not None and vhi >= 0.55:
        return "above-normal"
    return "normal"


def format_dekad_label_ar(iso_date: str) -> str:
    year, month, day = (int(p) for p in iso_date.split("-"))
    dekad = 1 if day <= 10 else (2 if day <= 20 else 3)
    month_name = MONTHS_AR[month - 1]
    return f"العشرية {DEKAD_ORDINAL_AR[dekad]} من {month_name} {year} ({day} {month_name} {year})"


def is_cropland(row: dict[str, str]) -> bool:
    lt = (row.get("Land_Type") or "").strip()
    return lt in ("", "Crop Area", "Cropland")


def latest_common_date(datasets: list[list[dict[str, str]]]) -> str:
    date_sets: list[set[str]] = []
    for rows in datasets:
        dates = {
            r["Date"].strip()
            for r in rows
            if r.get("ADM1_CODE", "").strip() in ADM1_TO_GOV and r.get("Date", "").strip()
        }
        date_sets.append(dates)
    common = set.intersection(*date_sets)
    if not common:
        raise RuntimeError("No common dekad date across FAO GIEWS CSVs.")
    return max(common)


def main() -> int:
    print("Fetching FAO GIEWS / ASIS CSVs for SYR...")
    vhi_rows = fetch_csv("asis/data/country/SYR/MAP_NDVI_ANOMALY/DATA/vhi_adm1_dekad_data.csv")
    mvhi_rows = fetch_csv("asis/data/country/SYR/MAP_ASI/DATA/MVHI_Dekad_Season1_data.csv")
    asi_rows = fetch_csv("asis/data/country/SYR/MAP_ASI/DATA/ASI_Dekad_Season1_data.csv")
    ndvi_rows = fetch_csv("asis/data/country/SYR/GRAPH_NDVI_AGRI/ndvi_adm1_data.csv")
    annual_vhi_rows = fetch_csv("asis/data/country/SYR/MAP_ASI/DATA/Mean-VHI_AnnualSummary_Season1_data.csv")
    annual_asi_rows = fetch_csv("asis/data/country/SYR/MAP_ASI/DATA/ASI_AnnualSummary_Season1_data.csv")

    as_of = latest_common_date([vhi_rows, mvhi_rows, asi_rows, ndvi_rows])
    print(f"Latest common dekad: {as_of}")

    latest: dict[str, dict[str, float | str | None]] = {
        gid: {"vhi": None, "mvhi": None, "asi": None, "ndvi": None}
        for gid in sorted(set(ADM1_TO_GOV.values()))
    }

    def ingest(rows: list[dict[str, str]], key: str, crop_only: bool = False) -> None:
        for row in rows:
            if row.get("Date", "").strip() != as_of:
                continue
            if crop_only and not is_cropland(row):
                continue
            gid = ADM1_TO_GOV.get(row.get("ADM1_CODE", "").strip())
            if not gid:
                continue
            latest[gid][key] = parse_num(row.get("Data"))

    ingest(vhi_rows, "vhi")
    ingest(mvhi_rows, "mvhi", crop_only=True)
    ingest(asi_rows, "asi", crop_only=True)
    ingest(ndvi_rows, "ndvi")

    for gid, entry in latest.items():
        entry["level"] = classify_level(entry["vhi"], entry["asi"])

    # Annual Season-1 summary history (2012–latest year) per governorate + national for trend charts.
    history: dict[str, dict[int, dict[str, float | None]]] = {
        gid: {} for gid in sorted(set(ADM1_TO_GOV.values()))
    }
    national_history: dict[int, dict[str, float | None]] = {}

    def ingest_annual(rows: list[dict[str, str]], key: str) -> None:
        for row in rows:
            mask = (row.get("CROP_MASK") or row.get("Land_Type") or "").strip()
            if mask not in ("", "Crop Area", "Cropland"):
                continue
            raw_year = (row.get("YEAR") or row.get("Year") or "").strip().strip('"')
            if not raw_year.isdigit():
                continue
            yr = int(raw_year)
            if yr < 2012:
                continue
            val = parse_num(row.get("DATA") or row.get("Data"))
            code = (row.get("ADM1_CODE") or "").strip()
            prov = (row.get("PROVINCE") or "").strip().upper()
            if prov == "ALL" or not code:
                national_history.setdefault(yr, {"vhi": None, "asi": None})[key] = val
                continue
            gid = ADM1_TO_GOV.get(code)
            if not gid:
                continue
            history[gid].setdefault(yr, {"vhi": None, "asi": None})[key] = val

    ingest_annual(annual_vhi_rows, "vhi")
    ingest_annual(annual_asi_rows, "asi")

    annual_years = sorted({yr for by_yr in history.values() for yr in by_yr})
    annual_series = {
        gid: [
            {
                "year": yr,
                "mvhi": history[gid].get(yr, {}).get("vhi"),
                "asi": history[gid].get(yr, {}).get("asi"),
            }
            for yr in annual_years
        ]
        for gid in sorted(history.keys())
    }
    national_annual = [
        {
            "year": yr,
            "mvhi": national_history.get(yr, {}).get("vhi"),
            "asi": national_history.get(yr, {}).get("asi"),
        }
        for yr in annual_years
    ]

    payload = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    payload["meta"]["giewsDate"] = as_of
    payload["meta"]["lastReviewed"] = max(payload["meta"].get("lastReviewed", ""), str(date.today()))
    payload["currentCondition"]["asOf"] = as_of
    payload["currentCondition"]["dekadLabelAr"] = format_dekad_label_ar(as_of)
    payload["currentCondition"]["governorates"] = latest
    payload["currentCondition"]["annualHistory"] = {
        "years": annual_years,
        "national": national_annual,
        "governorates": annual_series,
    }

    DATA_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, indent=4) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"Updated {DATA_PATH.relative_to(ROOT)} (asOf={as_of}, annualHistory={annual_years[0]}..{annual_years[-1]}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
