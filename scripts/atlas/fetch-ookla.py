#!/usr/bin/env python3
"""Fetches one quarter of Ookla's open speed-test tiles around Syria.

    python3 -m venv .venv && .venv/bin/pip install duckdb
    .venv/bin/python scripts/atlas/fetch-ookla.py 2025 4

Reads the public Parquet files over HTTP (only the row groups of the window)
and writes mobile.csv and fixed.csv to the gitignored
storage/app/seed_data/atlas/sources/ookla/<year>-q<quarter>/. The window holds
neighbouring countries too: `node scripts/atlas/build-telecom.mjs --snapshot
2025-q4` then cuts it to Syria and writes the snapshot that is committed.

Data: Speedtest by Ookla Global Fixed and Mobile Network Performance Maps,
CC BY-NC-SA 4.0, https://github.com/teamookla/ookla-open-data
"""
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[2]
BUCKET = "https://ookla-open-data.s3.us-west-2.amazonaws.com/parquet/performance"
WINDOW = "tile_x between 35.4 and 42.6 and tile_y between 32.2 and 37.5"


def main() -> None:
    year, quarter = int(sys.argv[1]), int(sys.argv[2])
    start = f"{year}-{quarter * 3 - 2:02d}-01"
    folder = ROOT / f"storage/app/seed_data/atlas/sources/ookla/{year}-q{quarter}"
    folder.mkdir(parents=True, exist_ok=True)

    db = duckdb.connect()
    db.execute("install httpfs; load httpfs")
    for network in ("mobile", "fixed"):
        url = f"{BUCKET}/type={network}/year={year}/quarter={quarter}/{start}_performance_{network}_tiles.parquet"
        out = folder / f"{network}.csv"
        db.execute(
            "copy (select quadkey, tile_x, tile_y, avg_d_kbps, avg_u_kbps, avg_lat_ms, tests, devices "
            f"from read_parquet('{url}') where {WINDOW} order by quadkey) to '{out}' (header)"
        )
        tiles, tests = db.execute(f"select count(*), sum(tests) from '{out}'").fetchone()
        print(f"wrote {out}: {tiles} tiles, {tests} tests")


if __name__ == "__main__":
    main()
