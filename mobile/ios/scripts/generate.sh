#!/usr/bin/env bash
# Regenerates everything derived in ios/:
#   1. SyrianZone/Generated — Swift types + client from the backend's OpenAPI
#      spec (docs/reference/openapi.json), filtered by openapi-generator-config.yaml.
#   2. SyrianZone/Resources/*.json — data the web bundles (the compass quiz;
#      the Roznama holidays, Ramadan dates and prayer methods; the imsakiya;
#      the Quran text; the currency, visual identity and abroad labels),
#      exported with Bun.
#   3. SyrianZone/Assets.xcassets/SectionIcons — the website's section icons
#      (public/assets/icons/modules), so the app draws the same ones.
#   4. SyrianZone.xcodeproj — from project.yml via XcodeGen.
#
# Run it after cloning, after the spec changes, after adding an operation to
# openapi-generator-config.yaml, or after editing project.yml.
#
#   scripts/generate.sh          regenerate both
#   scripts/generate.sh --check  fail if SyrianZone/Generated is stale (for CI)
set -euo pipefail
cd "$(dirname "$0")/.."

check=false
case "${1:-}" in
  "") ;;
  --check) check=true ;;
  *) echo "usage: $0 [--check]" >&2; exit 64 ;;
esac

if ! command -v xcodegen >/dev/null; then
  echo "error: xcodegen not found. Install it with: brew install xcodegen" >&2
  exit 1
fi
if ! command -v bun >/dev/null; then
  echo "error: bun not found. Install it with: brew install oven-sh/bun/bun" >&2
  exit 1
fi

echo "→ Generating API types from docs/reference/openapi.json"
# The generator rejects `null` inside an integer enum (a nullable query
# parameter such as prayer-times `method`), so it reads a copy without it; the
# parameter stays optional, which is how the app leaves it out.
spec=$(mktemp -t openapi).json
trap 'rm -f "$spec"' EXIT
if ! command -v jq >/dev/null; then
  echo "error: jq not found. Install it with: brew install jq" >&2
  exit 1
fi
jq 'walk(if type == "object" and (.enum | type) == "array"
      and ((.type == "integer") or ((.type | type) == "array" and (.type | index("integer"))))
    then .enum |= map(select(. != null)) else . end)' ../../docs/reference/openapi.json >"$spec"
# The generator logs its whole configuration; only show it when something fails.
if ! log=$(swift run --quiet --package-path Tools swift-openapi-generator generate \
  --config openapi-generator-config.yaml \
  --output-directory SyrianZone/Generated \
  "$spec" 2>&1); then
  echo "$log" >&2
  exit 1
fi

echo "→ Exporting the compass and Roznama data the web bundles"
bun scripts/export-compass-data.ts >/dev/null
bun scripts/export-roznama-data.ts >/dev/null
bun scripts/export-app-data.ts >/dev/null

echo "→ Copying the website's section icons"
scripts/export-section-icons.sh

if $check; then
  generated=(SyrianZone/Generated SyrianZone/Resources SyrianZone/Assets.xcassets/SectionIcons)
  if ! git diff --quiet --exit-code -- "${generated[@]}" \
    || [ -n "$(git ls-files --others --exclude-standard -- "${generated[@]}")" ]; then
    echo "error: generated files are out of date with the OpenAPI spec or the bundled web data." >&2
    echo "Run mobile/ios/scripts/generate.sh and commit the result." >&2
    exit 1
  fi
  echo "✓ Generated files are up to date"
  exit 0
fi

echo "→ Generating SyrianZone.xcodeproj from project.yml"
xcodegen generate --quiet

echo "✓ Done. Open mobile/ios/SyrianZone.xcodeproj"
