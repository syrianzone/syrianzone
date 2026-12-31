#!/usr/bin/env python3
"""Cross-check resources/data/ghars.json against public botanical databases.

The plants live in the database; run `php artisan ghars:export` first so the
file holds what is published.

Read-only: it never writes the data file. For every plant it checks that

  * the scientific name resolves to an accepted GBIF Plantae taxon (exact match)
    and matches the stored `gbifKey` and `family`,
  * GBIF occurrence records from Syria (country=SY) are reported as notes,
  * the photo's author and license match what Wikimedia Commons records for it.

Run it before every data change:

    python3 -I scripts/ghars/verify.py
    python3 -I scripts/ghars/verify.py --only syrian-oregano damask-rose
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parents[2] / "resources" / "data" / "ghars.json"
GBIF = "https://api.gbif.org/v1"
COMMONS = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = "syrianzone-ghars-verify/1.0 (+https://syrian.zone/ghars)"


def get_json(url: str, params: dict[str, str] | None = None) -> dict:
    if params:
        url = f"{url}?{urllib.parse.urlencode(params)}"
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        body = response.read()
    return json.loads(body) if body else {}


def strip_html(value: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", html.unescape(value))).strip()


def check_plant(p: dict) -> tuple[list[str], list[str]]:
    problems: list[str] = []
    notes: list[str] = []

    match = get_json(f"{GBIF}/species/match", {"name": p["scientific"], "kingdom": "Plantae", "strict": "true"})
    key = match.get("usageKey")
    if match.get("matchType") != "EXACT" or key is None:
        return [f"scientific name '{p['scientific']}' has no exact GBIF Plantae match ({match.get('matchType')})"], notes
    if match.get("status") != "ACCEPTED":
        problems.append(f"GBIF lists '{p['scientific']}' as {match.get('status')}, not an accepted name")
    if key != p.get("gbifKey"):
        problems.append(f"GBIF usageKey is {key}, the data says {p.get('gbifKey')}")
    if match.get("family") and match.get("family") != p.get("family"):
        problems.append(f"GBIF family is '{match.get('family')}', the data says '{p.get('family')}'")

    occurrences = get_json(f"{GBIF}/occurrence/search", {"taxonKey": str(key), "country": "SY", "limit": "0"})
    count = occurrences.get("count", 0)
    if count > 0:
        notes.append(f"{count} GBIF occurrence record(s) from Syria")
    else:
        notes.append("no GBIF occurrence record from Syria (cultivated/indoor or under-sampled)")

    info = get_json(
        COMMONS,
        {
            "action": "query",
            "format": "json",
            "titles": f"File:{p['image']['commonsFile']}",
            "prop": "imageinfo",
            "iiprop": "extmetadata",
            "iiextmetadatafilter": "LicenseShortName|Artist",
        },
    )
    page = next(iter(info.get("query", {}).get("pages", {}).values()), {})
    if "missing" in page or not page.get("imageinfo"):
        problems.append(f"Commons has no file '{p['image']['commonsFile']}'")
    else:
        meta = page["imageinfo"][0]["extmetadata"]
        license_name = strip_html(meta.get("LicenseShortName", {}).get("value", ""))
        artist = strip_html(meta.get("Artist", {}).get("value", ""))
        if license_name != p["image"]["license"]:
            problems.append(f"photo license is '{license_name}' on Commons, the data says '{p['image']['license']}'")
        if p["image"]["author"] not in artist:
            problems.append(f"photo author is '{artist}' on Commons, the data says '{p['image']['author']}'")

    return problems, notes


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", nargs="*", metavar="SLUG", help="check only these plants")
    args = parser.parse_args()

    plants = json.loads(DATA.read_text(encoding="utf-8"))["plants"]
    if args.only:
        unknown = sorted(set(args.only) - {p["slug"] for p in plants})
        if unknown:
            print(f"Unknown plant slug(s): {', '.join(unknown)}", file=sys.stderr)
            return 2
        plants = [p for p in plants if p["slug"] in set(args.only)]

    failed = 0
    for p in plants:
        try:
            problems, notes = check_plant(p)
        except Exception as error:
            problems, notes = [f"could not be checked: {error}"], []
        mark = "FAIL" if problems else "ok"
        print(f"[{mark}] {p['slug']} ({p['scientific']})")
        for line in problems:
            print(f"    x {line}")
        for line in notes:
            print(f"    . {line}")
        failed += bool(problems)

    print(f"\n{len(plants) - failed}/{len(plants)} plants verified.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
