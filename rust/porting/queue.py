#!/usr/bin/env python3
"""The work queue of the port workflow, read from the manifest and the disk.

usage:
  queue.py closure <set> <target>...   write sets/<set>.txt: the targets that the entry targets need, themselves included
  queue.py units <wave> [<set>]        print the JSON list of units of one wave that still need work: id, kind, draft, review
  queue.py unit <id> [<set>]           print the files of one unit: source, lines, target, state
  queue.py tests [<unit>...]           print the JSON list of test units that still need work
  queue.py status [<set>]              per wave: targets, drafted, reviewed

A unit needs a draft while a target file is missing. It needs a review while a target has no `review:` line in its
PORT STATUS trailer. With a <set>, a unit holds only its files that are in the set. Nothing is cached: the files
on disk are the record.
"""
import collections
import csv
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
# Files the app skeleton ships. They count as drafted only when they hold a PORT STATUS trailer (same rule as manifest.py).
SKELETON = {
  "rust/src/app.rs", "rust/src/models/user.rs", "rust/src/routes/api.rs", "rust/src/routes/channels.rs", "rust/src/routes/web.rs",
  "rust/src/http/middleware/handle_inertia_requests.rs", "rust/src/config/cors.rs", "rust/src/config/services.rs",
  "rust/resources/views/app.html", "rust/database/migrations/0001_01_01_000000_create_users_table.rs",
  "rust/database/migrations/0001_01_01_000001_create_cache_table.rs", "rust/database/migrations/0001_01_01_000002_create_jobs_table.rs",
}


def rows_of(name):
  with open(HERE / name, encoding="utf-8", newline="") as handle:
    return list(csv.DictReader(handle, delimiter="\t"))


def text_of(target):
  path = ROOT / target
  return path.read_text(encoding="utf-8", errors="replace") if path.is_file() else None


def drafted(target):
  text = text_of(target)
  return text is not None and (target not in SKELETON or "PORT STATUS" in text)


def reviewed(target):
  text = text_of(target)
  return text is not None and "PORT STATUS" in text and "review:" in text.rsplit("PORT STATUS", 1)[1]


def members(name):
  if name is None:
    return None
  return set((HERE / "sets" / f"{name}.txt").read_text(encoding="utf-8").split())


def closure(name, entries):
  needs = collections.defaultdict(set)
  for row in rows_of("deps.tsv"):
    needs[row["target"]].add(row["needs"])
  known = {row["target"] for row in rows_of("manifest.tsv")}
  unknown = [entry for entry in entries if entry not in known]
  if unknown:
    sys.exit(f"not a manifest target: {unknown}")
  seen, stack = set(), list(entries)
  while stack:
    target = stack.pop()
    if target not in seen:
      seen.add(target)
      stack.extend(needs[target] - seen)
  (HERE / "sets").mkdir(exist_ok=True)
  (HERE / "sets" / f"{name}.txt").write_text("\n".join(sorted(seen)) + "\n", encoding="utf-8")
  print(f"sets/{name}.txt: {len(seen)} targets")


def units(wave, name):
  keep = members(name)
  found = collections.OrderedDict()
  for row in rows_of("manifest.tsv"):
    if int(row["wave"]) == wave and (keep is None or row["target"] in keep):
      found.setdefault(row["unit"], []).append(row)
  out = []
  for unit, files in found.items():
    targets = sorted({row["target"] for row in files})
    draft = [target for target in targets if not drafted(target)]
    review = [target for target in targets if not reviewed(target)]
    if draft or review:
      out.append({"id": unit, "kind": unit.split("-")[1], "draft": bool(draft), "review": bool(review),
                  "files": len(targets), "loc": sum(int(row["loc"]) for row in files)})
  print(json.dumps(out, ensure_ascii=False))


def unit(name, set_name):
  keep = members(set_name)
  files = [row for row in rows_of("manifest.tsv") if row["unit"] == name and (keep is None or row["target"] in keep)]
  if not files:
    sys.exit(f"no such unit: {name}")
  print(f"unit {name}, wave {files[0]['wave']}. Paths are relative to {ROOT}")
  for row in files:
    state = "reviewed" if reviewed(row["target"]) else "drafted" if drafted(row["target"]) else "to write"
    print(f"{row['source']} ({row['loc']} lines)  ->  {row['target']}  [{state}]")


def tests(only):
  found = collections.OrderedDict()
  for row in rows_of("tests-manifest.tsv"):
    if row["target"] != "-" and (not only or row["unit"] in only):
      found.setdefault(row["unit"], []).append(row)
  out = []
  for unit, files in found.items():
    targets = sorted({row["target"] for row in files})
    draft = [target for target in targets if text_of(target) is None]
    if draft:
      out.append({"id": unit, "kind": "tests", "draft": True, "review": True, "files": len(targets), "loc": sum(int(row["loc"]) for row in files)})
  print(json.dumps(out, ensure_ascii=False))


def status(name):
  keep = members(name)
  per_wave = collections.defaultdict(set)
  for row in rows_of("manifest.tsv"):
    if keep is None or row["target"] in keep:
      per_wave[int(row["wave"])].add(row["target"])
  print(f"{'wave':>4} {'targets':>8} {'drafted':>8} {'reviewed':>9}")
  total = [0, 0, 0]
  for wave in sorted(per_wave):
    line = [len(per_wave[wave]), sum(drafted(t) for t in per_wave[wave]), sum(reviewed(t) for t in per_wave[wave])]
    total = [a + b for a, b in zip(total, line)]
    print(f"{wave:>4} {line[0]:>8} {line[1]:>8} {line[2]:>9}")
  print(f"{'all':>4} {total[0]:>8} {total[1]:>8} {total[2]:>9}")


if __name__ == "__main__":
  args = sys.argv[1:]
  if len(args) >= 3 and args[0] == "closure":
    closure(args[1], args[2:])
  elif len(args) in (2, 3) and args[0] == "units":
    units(int(args[1]), args[2] if len(args) == 3 else None)
  elif len(args) in (2, 3) and args[0] == "unit":
    unit(args[1], args[2] if len(args) == 3 else None)
  elif args and args[0] == "tests":
    tests(set(args[1:]))
  elif len(args) in (1, 2) and args[0] == "status":
    status(args[1] if len(args) == 2 else None)
  else:
    sys.exit(__doc__)
