#!/usr/bin/env bash
# Copies the website's section icons (public/assets/icons/modules, a light and
# a dark SVG per section) into the asset catalogue as SectionIcons/<key>, so the
# app draws the same icons without downloading anything. Aliases from the
# icons' manifest.json (atlas → population, …) become their own image sets.
#
# Run by scripts/generate.sh.
set -euo pipefail
cd "$(dirname "$0")/.."

src=../../public/assets/icons/modules
out=SyrianZone/Assets.xcassets/SectionIcons

rm -rf "$out"
mkdir -p "$out"
cat >"$out/Contents.json" <<'JSON'
{
  "info" : { "author" : "xcode", "version" : 1 },
  "properties" : { "provides-namespace" : true }
}
JSON

# name → source key: every icon, plus every alias.
pairs=$(jq -r '(.icons | keys[] | "\(.) \(.)"), (.aliases | to_entries[] | "\(.key) \(.value)")' "$src/manifest.json")

while read -r name key; do
  [ -f "$src/$key.svg" ] || continue
  set="$out/$name.imageset"
  mkdir -p "$set"
  cp "$src/$key.svg" "$set/$name.svg"
  if [ -f "$src/$key-dark.svg" ]; then
    cp "$src/$key-dark.svg" "$set/$name-dark.svg"
    dark=',
    {
      "appearances" : [ { "appearance" : "luminosity", "value" : "dark" } ],
      "filename" : "'"$name"'-dark.svg",
      "idiom" : "universal"
    }'
  else
    dark=""
  fi
  cat >"$set/Contents.json" <<JSON
{
  "images" : [
    {
      "filename" : "$name.svg",
      "idiom" : "universal"
    }$dark
  ],
  "info" : { "author" : "xcode", "version" : 1 },
  "properties" : { "preserves-vector-representation" : true }
}
JSON
done <<<"$pairs"
