#!/usr/bin/env bash
# Regenerates everything derived in android/:
#   1. api/src/main/kotlin — Retrofit interfaces and kotlinx.serialization
#      models from the backend's OpenAPI spec (docs/reference/openapi.json),
#      limited to the operations in api/operations.txt.
#   2. app/src/main/assets/roznama.json — data the web bundles for the Roznama
#      (holidays, Ramadan dates, prayer methods, weather labels), exported with Bun.
#   3. app/src/main/assets/section-icons — the website's section icons.
#
# Run it after the spec changes or after adding an operation to api/operations.txt.
#
#   scripts/generate.sh          regenerate
#   scripts/generate.sh --check  fail if the generated files are stale (for CI)
set -euo pipefail
cd "$(dirname "$0")/.."

check=false
case "${1:-}" in
  "") ;;
  --check) check=true ;;
  *) echo "usage: $0 [--check]" >&2; exit 64 ;;
esac

for tool in jq bun java; do
  if ! command -v "$tool" >/dev/null; then
    echo "error: $tool not found. See mobile/android/README.md#setup" >&2
    exit 1
  fi
done

work=$(mktemp -d "${TMPDIR:-/tmp}/sz-openapi.XXXXXX")
trap 'rm -rf "$work"' EXIT

echo "→ Filtering docs/reference/openapi.json to api/operations.txt"
# Only the listed operations (and the schemas they reach) become Kotlin, so the
# client stays small and an unrelated spec change doesn't churn it.
ops=$(grep -vE '^\s*(#|$)' api/operations.txt | jq -R . | jq -sc .)
jq --argjson ops "$ops" -f scripts/filter-spec.jq ../../docs/reference/openapi.json >"$work/spec.json"
missing=$(jq -r --argjson ops "$ops" '[.paths[][] | objects | .operationId] as $have | $ops - $have | .[]' "$work/spec.json")
if [ -n "$missing" ]; then
  echo "error: not in the spec: $missing" >&2
  exit 1
fi

echo "→ Generating the API client (openapi-generator, pinned in gradle/libs.versions.toml)"
if ! log=$(./gradlew --quiet :api:generateApi -Pspec="$work/spec.json" 2>&1); then
  echo "$log" >&2
  exit 1
fi
# The app builds its own Retrofit and OkHttp (caching, offline fallback), and
# the API is public, so the generated client factory and auth helpers go.
src=api/build/openapi/src/main/kotlin/zone/syrian/api
rm -rf "$src/auth" "$src/infrastructure/ApiClient.kt" "$src/infrastructure/ResponseExt.kt"
rm -rf api/src/main/kotlin/zone/syrian/api
mkdir -p api/src/main/kotlin/zone/syrian
cp -R "$src" api/src/main/kotlin/zone/syrian/api

echo "→ Exporting the Roznama data the web bundles"
bun scripts/export-roznama-data.ts >/dev/null

echo "→ Copying the website's section icons"
scripts/export-section-icons.sh

if $check; then
  paths=(api/src/main/kotlin app/src/main/assets/roznama.json app/src/main/assets/section-icons)
  if ! git diff --quiet --exit-code -- "${paths[@]}" \
    || [ -n "$(git ls-files --others --exclude-standard -- "${paths[@]}")" ]; then
    echo "error: generated files are out of date with the OpenAPI spec or the bundled web data." >&2
    echo "Run mobile/android/scripts/generate.sh and commit the result." >&2
    exit 1
  fi
  echo "✓ Generated files are up to date"
  exit 0
fi

echo "✓ Done"
