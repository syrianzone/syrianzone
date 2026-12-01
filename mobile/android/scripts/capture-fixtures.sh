#!/usr/bin/env bash
# Refreshes app/src/test/resources/fixtures with live responses from
# https://syrian.zone/api/v1, which ApiContractTest decodes with the generated
# models. Requests are paced (the API is rate-limited) and large lists are
# trimmed so the fixtures stay small.
#
#   scripts/capture-fixtures.sh
set -euo pipefail
cd "$(dirname "$0")/.."
out=app/src/test/resources/fixtures
mkdir -p "$out"
api=https://syrian.zone/api
agent="SyrianZoneAndroid/fixtures"

fetch() { # name path [jq filter]
  local tmp
  tmp=$(mktemp)
  curl -sSf -A "$agent" -H "Accept: application/json" "$api/$2" -o "$tmp"
  jq "${3:-.}" "$tmp" >"$out/$1.json"
  rm -f "$tmp"
  echo "  $1"
  sleep 1.5
}

echo "→ Capturing fixtures"
fetch bootstrap v1/bootstrap
fetch search "v1/search/global?q=%D8%AF%D9%85%D8%B4%D9%82"
fetch phonebook v1/phonebook '.data.entries |= .[:40]'
fetch crossings v1/crossings
fetch places v1/places
fetch place "v1/places/$(jq '.data[0].id' "$out/places.json")"
fetch prayer "v1/prayer-times?governorate=damascus"
fetch weather "v1/weather?governorate=damascus"
fetch events "v1/events/today?governorate=all"
echo "✓ Done"
