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

# Sections without an iconKey (the site's external projects) carry an
# iconUrl instead. Their icons are copied from public/ or, for other hosts,
# from Icon/ExternalSectionIcons (see its README), as SectionIcons/<section id>.
add_icon() {
  local name=$1 light=$2 dark=${3:-}
  local ext=${light##*.}
  local set="$out/$name.imageset"
  [ -f "$light" ] || return 0
  mkdir -p "$set"
  cp "$light" "$set/$name.$ext"
  local images='{ "filename" : "'"$name.$ext"'", "idiom" : "universal" }'
  if [ -n "$dark" ] && [ -f "$dark" ]; then
    cp "$dark" "$set/$name-dark.$ext"
    images+=',
    { "appearances" : [ { "appearance" : "luminosity", "value" : "dark" } ], "filename" : "'"$name-dark.$ext"'", "idiom" : "universal" }'
  fi
  local vector=""
  [ "$ext" = "svg" ] && vector=',
  "properties" : { "preserves-vector-representation" : true }'
  cat >"$set/Contents.json" <<JSON
{
  "images" : [
    $images
  ],
  "info" : { "author" : "xcode", "version" : 1 }$vector
}
JSON
}

external=Icon/ExternalSectionIcons
add_icon flag_replacer ../../public/flag-replacer/1f1f8-1f1fe.svg
add_icon president ../../public/assets/games/president.svg
add_icon joory "$external/joory.png" "$external/joory-dark.png"
add_icon jard "$external/jard.svg" "$external/jard-dark.svg"
