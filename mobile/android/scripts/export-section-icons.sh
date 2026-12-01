#!/usr/bin/env bash
# Copies the website's section icons (public/assets/icons/modules: a light and
# a dark SVG per section) into app/src/main/assets/section-icons, so the app
# draws the same colourful icons as the site without downloading anything.
# Aliases from the icons' manifest.json (atlas → population, …) are copied
# under their own names.
#
# Run by scripts/generate.sh.
set -euo pipefail
cd "$(dirname "$0")/.."

src=../../public/assets/icons/modules
out=app/src/main/assets/section-icons

rm -rf "$out"
mkdir -p "$out"

# name → source key: every icon, plus every alias.
jq -r '(.icons | keys[] | "\(.) \(.)"), (.aliases | to_entries[] | "\(.key) \(.value)")' "$src/manifest.json" |
  while read -r name key; do
    [ -f "$src/$key.svg" ] || continue
    cp "$src/$key.svg" "$out/$name.svg"
    if [ -f "$src/$key-dark.svg" ]; then
      cp "$src/$key-dark.svg" "$out/$name-dark.svg"
    fi
  done
