#!/usr/bin/env bash
# Opens every link in scripts/screenshot-links.txt on a new simulator of each
# named device and saves one PNG per screen. Exits 1 if the app dies on a
# link, so a run is also a smoke test of every screen.
#
#   scripts/screenshots.sh <SyrianZone.app> <out-dir> 'iPhone 18 Pro' 'iPhone Duo'
#
# The app reads the production API. Use a Debug build: it never sends
# fake-news answers, so a run can't change the public statistics.
set -euo pipefail
cd "$(dirname "$0")/.."

[ $# -ge 3 ] || { echo "usage: $0 <app> <out-dir> <device name>..." >&2; exit 64; }
app=$1 out=$2
shift 2
bundle=zone.syrian.ios
# seconds a screen gets to load before its picture is taken
wait_seconds=${WAIT_SECONDS:-7}

udid=""
trap '[ -z "$udid" ] || xcrun simctl delete "$udid" || true' EXIT
failed=0

for name in "$@"; do
  type=$(xcrun simctl list devicetypes --json | jq -r --arg name "$name" '.devicetypes[] | select(.name == $name) | .identifier')
  if [ -z "$type" ]; then
    echo "error: this Xcode has no simulator named '$name'. Its iPhones:" >&2
    xcrun simctl list devicetypes | grep iPhone >&2
    exit 1
  fi
  # the newest iOS runtime that runs this device: Xcode also ships runtimes
  # built for one device only
  runtime=$(xcrun simctl list runtimes --json | jq -r --arg type "$type" '
    [.runtimes[] | select(.isAvailable and .platform == "iOS")
      | select(.supportedDeviceTypes == null or any(.supportedDeviceTypes[]; .identifier == $type))]
    | sort_by(.version | split(".") | map(tonumber)) | last | .identifier // empty')
  if [ -z "$runtime" ]; then
    echo "error: no installed iOS runtime runs '$name'. Installed:" >&2
    xcrun simctl list runtimes >&2
    exit 1
  fi
  dir="$out/${name// /-}"
  mkdir -p "$dir"

  udid=$(xcrun simctl create "screenshots $name" "$type" "$runtime")
  xcrun simctl boot "$udid"
  xcrun simctl bootstatus "$udid" -b >/dev/null
  xcrun simctl ui "$udid" appearance light
  xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
  xcrun simctl install "$udid" "$app"

  # the first launch also fetches the site navigation, so it waits twice as long
  xcrun simctl launch "$udid" "$bundle" >/dev/null
  sleep $((wait_seconds * 2))
  xcrun simctl io "$udid" screenshot "$dir/home.png"

  while read -r link; do
    case "$link" in "" | \#*) continue ;; esac
    xcrun simctl openurl "$udid" "syrianzone://$link"
    sleep "$wait_seconds"
    # a simulator app is a process on the host, under its device's directory
    if ! pgrep -f "$udid/.*/SyrianZone.app/SyrianZone" >/dev/null; then
      echo "error: the app died on syrianzone://$link ($name)" >&2
      failed=1
      continue
    fi
    xcrun simctl io "$udid" screenshot "$dir/$(tr -c 'A-Za-z0-9\n' '-' <<<"$link").png"
  done <scripts/screenshot-links.txt

  xcrun simctl shutdown "$udid"
  xcrun simctl delete "$udid"
  udid=""
done

if [ "$failed" = 1 ]; then
  cp ~/Library/Logs/DiagnosticReports/SyrianZone* "$out/" 2>/dev/null || true
fi
exit "$failed"
