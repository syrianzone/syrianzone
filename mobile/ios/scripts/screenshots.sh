#!/usr/bin/env bash
# Opens every link in scripts/screenshot-links.txt on a simulator of each named
# device and saves one PNG per screen. Exits 1 if the app dies on a link, so a
# run is also a smoke test of every screen. The devices run at the same time.
#
#   scripts/screenshots.sh <SyrianZone.app> <out-dir> 'iPhone 18 Pro' 'iPhone Duo'
#   LINKS='crossings promises/9' scripts/screenshots.sh ...   only these links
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

if [ -n "${LINKS:-}" ]; then
  links=$(tr -s ' ' '\n' <<<"$LINKS")
else
  links=$(grep -v -e '^#' -e '^$' scripts/screenshot-links.txt)
fi

# One device, in a subshell so the devices can run side by side. Exits 1 if
# the app died on a link.
capture() (
  name=$1
  dir="$out/${name// /-}"
  mkdir -p "$dir"

  udid=$(scripts/simulator.sh "$name")
  # boots the simulator if nothing has yet, and waits until it is ready
  xcrun simctl bootstatus "$udid" -b >/dev/null
  echo "$name: booted"
  xcrun simctl ui "$udid" appearance light
  xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
  # a fresh install, so nothing an earlier run saved shows in the pictures
  xcrun simctl uninstall "$udid" "$bundle" 2>/dev/null || true
  xcrun simctl install "$udid" "$app"

  # the first launch also fetches the site navigation, so it waits twice as long
  xcrun simctl launch "$udid" "$bundle" >/dev/null
  sleep $((wait_seconds * 2))
  xcrun simctl io "$udid" screenshot "$dir/home.png"

  died=0
  while read -r link; do
    echo "$name: $link"
    # </dev/null: nothing in the loop may read the list of links
    xcrun simctl openurl "$udid" "syrianzone://$link" </dev/null
    sleep "$wait_seconds"
    # a simulator app is a process on the host, under its device's directory
    if ! pgrep -f "$udid/.*/SyrianZone.app/SyrianZone" >/dev/null; then
      echo "error: the app died on syrianzone://$link ($name)" >&2
      died=1
      continue
    fi
    xcrun simctl io "$udid" screenshot "$dir/$(tr -c 'A-Za-z0-9\n' '-' <<<"$link").png" </dev/null
  done <<<"$links"

  xcrun simctl shutdown "$udid"
  exit "$died"
)

pids=()
for name in "$@"; do
  capture "$name" &
  pids+=("$!")
done
failed=0
for pid in "${pids[@]}"; do
  wait "$pid" || failed=1
done

if [ "$failed" = 1 ]; then
  cp ~/Library/Logs/DiagnosticReports/SyrianZone* "$out/" 2>/dev/null || true
fi
exit "$failed"
