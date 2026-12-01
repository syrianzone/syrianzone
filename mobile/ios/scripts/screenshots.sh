#!/usr/bin/env bash
# Opens every link in scripts/screenshot-links.txt on a simulator of each named
# device and saves one PNG per screen. Exits 1 if the app dies on a link, and a
# Debug build stops itself when a link has no native screen. Exits 1 too if a
# link shows the same picture as the screen before it (the app did not take
# the link). So a run is also a smoke test of every screen. The devices run at
# the same time.
#
#   scripts/screenshots.sh <SyrianZone.app> <out-dir> 'iPhone 18 Pro' 'iPhone Duo'
#   LINKS='crossings promises/9' scripts/screenshots.sh ...   only these links
#
# The app reads the production API. Use a Debug build: it never sends
# fake-news answers, so a run can't change the public statistics. Only a Debug
# build reads the `-link` launch argument this script opens screens with.
set -euo pipefail
cd "$(dirname "$0")/.."

[ $# -ge 3 ] || { echo "usage: $0 <app> <out-dir> <device name>..." >&2; exit 64; }
app=$1 out=$2
shift 2
[ -d "$app" ] || { echo "error: no app at $app (a relative path is relative to mobile/ios)" >&2; exit 1; }
bundle=zone.syrian.ios
# seconds a screen gets to load before its picture is taken
wait_seconds=${WAIT_SECONDS:-7}

if [ -n "${LINKS:-}" ]; then
  links=$(tr -s ' ' '\n' <<<"$LINKS")
else
  links=$(grep -v -e '^#' -e '^$' scripts/screenshot-links.txt)
fi

# One device, in a subshell so the devices can run side by side. Exits 1 if
# the app died on a link or a link did not open.
capture() (
  name=$1
  dir="$out/${name// /-}"
  mkdir -p "$dir"
  # a picture from an earlier run must not pass for one from this run
  rm -f "$dir"/*.png

  udid=$(scripts/simulator.sh "$name")
  # boots the simulator if nothing has yet, and waits until it is ready
  xcrun simctl bootstatus "$udid" -b >/dev/null
  echo "$name: booted"
  xcrun simctl ui "$udid" appearance light
  xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
  # a fresh install, so nothing an earlier run saved shows in the pictures
  xcrun simctl uninstall "$udid" "$bundle" 2>/dev/null || true
  xcrun simctl install "$udid" "$app"

  # A folding phone has two displays and simctl will not choose one, so its
  # pictures are taken of both. An empty entry means the only display.
  probe="$dir/.probe.png"
  if message=$(xcrun simctl io "$udid" screenshot "$probe" 2>&1); then
    displays=("")
  else
    displays=($(grep -o -- '--display=[0-9]*' <<<"$message" | sort -u))
    [ "${#displays[@]}" -gt 0 ] || { echo "$message" >&2; exit 1; }
  fi
  rm -f "$probe"

  # shot <file name>: one PNG per display
  shot() {
    local display
    for display in "${displays[@]}"; do
      # shellcheck disable=SC2086  # an empty $display must vanish
      xcrun simctl io "$udid" screenshot $display "$dir/$1${display:+-display${display#--display=}}.png" </dev/null
    done
  }

  # changed <file name> <file name>: whether any display shows another picture
  changed() {
    local display suffix
    for display in "${displays[@]}"; do
      suffix=${display:+-display${display#--display=}}
      cmp -s "$dir/$1$suffix.png" "$dir/$2$suffix.png" || return 0
    done
    return 1
  }

  # alive: whether the app runs. A simulator app is a process on the host,
  # under its device's directory.
  alive() { pgrep -f "$udid/.*/SyrianZone.app/SyrianZone" >/dev/null; }

  # the first launch also fetches the site navigation, so it waits twice as long
  xcrun simctl launch "$udid" "$bundle" >/dev/null
  sleep $((wait_seconds * 2))
  died=0
  alive || { echo "error: the app died on its first launch ($name)" >&2; died=1; }
  shot home

  previous=home
  opened=""
  while read -r link; do
    [ -n "$link" ] || continue
    echo "$name: $link"
    # the next launch would hide a death that came after the last picture
    if [ -n "$opened" ] && ! alive; then
      echo "error: the app died after syrianzone://$opened ($name)" >&2
      died=1
    fi
    file=$(tr -c 'A-Za-z0-9\n' '-' <<<"$link")
    # `simctl openurl` asks the person before it opens the app. So each link
    # is a new launch that carries the link. </dev/null keeps the commands in
    # this loop away from the list of links.
    xcrun simctl launch --terminate-running-process "$udid" "$bundle" -link "syrianzone://$link" >/dev/null </dev/null
    sleep "$wait_seconds"
    opened=$link
    if ! alive; then
      echo "error: the app died on syrianzone://$link ($name)" >&2
      died=1
      opened=""
      continue
    fi
    shot "$file"
    if ! changed "$previous" "$file"; then
      echo "error: syrianzone://$link shows the same picture as the screen before it, so it did not open ($name)" >&2
      died=1
    fi
    previous=$file
  done <<<"$links"

  if [ -n "$opened" ] && ! alive; then
    echo "error: the app died after syrianzone://$opened ($name)" >&2
    died=1
  fi
  xcrun simctl shutdown "$udid"
  exit "$died"
)

mkdir -p "$out"
started="$out/.started"
: >"$started"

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
  # the crash reports of this run only
  find ~/Library/Logs/DiagnosticReports -name 'SyrianZone*' -newer "$started" -exec cp {} "$out/" \; 2>/dev/null || true
fi
rm -f "$started"
exit "$failed"
