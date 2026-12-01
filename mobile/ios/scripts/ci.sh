#!/usr/bin/env bash
# Builds the app, runs the unit tests on the first named phone, and opens the
# screens on every named phone. CI and a job on a developer's Mac run this one
# command. It can be called from any directory.
#
#   scripts/ci.sh 'iPhone 18 Pro' 'iPhone Duo'
#   scripts/ci.sh --links 'crossings promises/9' 'iPhone 18 Pro'   only these links
#   scripts/ci.sh --links none 'iPhone 18 Pro'                     no screenshots
#   scripts/ci.sh --derived-data ~/.cache/sz 'iPhone 18 Pro'       build products outside the checkout
#
# The log, the test results and the screenshots are under build/ and
# screenshots/ in mobile/ios. build/exit-status holds this command's exit
# status, for a caller that cannot see it (a job on another machine).
set -euo pipefail
cd "$(dirname "$0")/.."

# An earlier run's files must not pass for this run's, and a run that a signal
# stops must not read as a pass: without the three traps, the exit trap would
# write the status of the last command that finished.
mkdir -p build
rm -f build/exit-status build/tests.json
trap 'echo $? >build/exit-status' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

links=""
derived=build
while [ $# -gt 0 ]; do
  case "$1" in
    --links) links=$2; shift 2 ;;
    --derived-data) derived=$2; shift 2 ;;
    *) break ;;
  esac
done
[ $# -ge 1 ] || { echo "usage: $0 [--links '<link> ...'|none] [--derived-data <dir>] <device name>..." >&2; exit 64; }

log=build/build.log
xcodegen generate --quiet

# A new simulator takes minutes to boot, and xcodebuild gives a test host ten
# minutes to answer. So the phone boots while the app builds, and the tests
# start only when it is ready.
udid=$(scripts/simulator.sh "$1")
xcrun simctl bootstatus "$udid" -b >/dev/null &
boot=$!

xcode=(
  xcodebuild -quiet -project SyrianZone.xcodeproj -scheme SyrianZone
  -destination "id=$udid" -derivedDataPath "$derived"
  -skipMacroValidation -skipPackagePluginValidation CODE_SIGNING_ALLOWED=NO
)
status=0
"${xcode[@]}" build-for-testing 2>&1 | tee "$log" || status=$?
if [ "$status" -eq 0 ]; then
  wait "$boot"
  rm -rf build/tests.xcresult
  "${xcode[@]}" -resultBundlePath build/tests.xcresult test-without-building 2>&1 | tee -a "$log" || status=$?
  # the summary names the failed tests, which -quiet does not always print
  xcrun xcresulttool get test-results summary --path build/tests.xcresult --compact \
    | jq '{result, totalTestCount, passedTests, failedTests, skippedTests, testFailures}' \
    | tee build/tests.json || true
fi
[ "$status" -eq 0 ] || exit "$status"

# the app's own sources build clean; packages may warn
if grep -E '/mobile/ios/SyrianZone(Tests)?/.*: warning:' "$log"; then
  echo 'The app sources must build without warnings.' >&2
  exit 1
fi

[ "$links" = none ] || LINKS=$links scripts/screenshots.sh \
  "$derived/Build/Products/Debug-iphonesimulator/SyrianZone.app" screenshots "$@"
