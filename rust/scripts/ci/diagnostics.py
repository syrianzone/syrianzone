#!/usr/bin/env python3
"""Report the errors in `cargo check --message-format=json` output.

usage: diagnostics.py <check.json> <rendered.txt>

Writes every rendered error to <rendered.txt>. Prints the counts by code and by file, then the first errors.
"""
import collections
import json
import sys

SHOWN = 40

source, rendered_path = sys.argv[1], sys.argv[2]
by_code, by_file, rendered = collections.Counter(), collections.Counter(), []

with open(source, encoding="utf-8") as lines:
  for line in lines:
    try:
      event = json.loads(line)
    except ValueError:
      continue
    message = event.get("message") if event.get("reason") == "compiler-message" else None
    if not message or message.get("level") != "error":
      continue
    primary = next((span for span in message.get("spans", []) if span.get("is_primary")), None)
    by_code[(message.get("code") or {}).get("code") or "no-code"] += 1
    by_file[primary["file_name"] if primary else "no-file"] += 1
    rendered.append(message.get("rendered") or message.get("message", ""))

with open(rendered_path, "w", encoding="utf-8") as out:
  out.write("\n".join(rendered))

print(f"errors: {len(rendered)}")
for title, counts in (("by code", by_code), ("by file", by_file)):
  print(f"\n{title}:")
  for name, count in counts.most_common(SHOWN):
    print(f"  {count:5d}  {name}")
if rendered:
  print(f"\nfirst {min(SHOWN, len(rendered))} errors:\n")
  print("\n".join(rendered[:SHOWN]))
