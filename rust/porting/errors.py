#!/usr/bin/env python3
"""Split `cargo check --message-format=json` diagnostics into one work file per port unit.

usage: errors.py <check.json> <out-dir>

The compile phase takes its work queue from the compiler, not from memory. Each unit in the
manifest gets <out-dir>/<unit>.txt with the rendered errors whose primary span is in one of its
files. Errors in hand-written glue (app.rs, lib.rs, generated mod.rs) go to <out-dir>/_glue.txt.
Prints one line per unit: errors, unit, files. Rerun it after every CI run.
"""
import collections
import csv
import json
import pathlib
import shutil
import sys

HERE = pathlib.Path(__file__).resolve().parent


def units_by_target():
  units = {}
  with open(HERE / "manifest.tsv", encoding="utf-8", newline="") as handle:
    for row in csv.DictReader(handle, delimiter="\t"):
      # Cargo reports paths relative to rust/, the manifest lists them from the repo root.
      units[row["target"].removeprefix("rust/")] = row["unit"]
  return units


def main():
  source, out = sys.argv[1], pathlib.Path(sys.argv[2])
  units = units_by_target()
  rendered, files = collections.defaultdict(list), collections.defaultdict(collections.Counter)
  with open(source, encoding="utf-8") as lines:
    for line in lines:
      try:
        event = json.loads(line)
      except ValueError:
        continue
      message = event.get("message") if event.get("reason") == "compiler-message" else None
      if not message or message.get("level") != "error" or not message.get("spans"):
        continue
      primary = next((span for span in message["spans"] if span.get("is_primary")), message["spans"][0])
      name = primary["file_name"]
      # Test files are not in the app manifest. Queue them by test directory: tests/feature/polls/votes.rs -> tests-feature-polls.
      unit = units.get(name) or ("-".join(pathlib.Path(name).parts[:3]).removesuffix(".rs") if name.startswith("tests/") else "_glue")
      rendered[unit].append(message.get("rendered") or message.get("message", ""))
      files[unit][name] += 1
  shutil.rmtree(out, ignore_errors=True)
  out.mkdir(parents=True)
  for unit, texts in rendered.items():
    (out / f"{unit}.txt").write_text("\n".join(texts), encoding="utf-8")
  for unit, texts in sorted(rendered.items(), key=lambda item: -len(item[1])):
    print(f"{len(texts):6d}\t{unit}\t{' '.join(f'{name}:{count}' for name, count in files[unit].most_common())}")
  print(f"{sum(len(texts) for texts in rendered.values()):6d}\ttotal")


if __name__ == "__main__":
  main()
