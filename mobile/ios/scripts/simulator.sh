#!/usr/bin/env bash
# Prints the UDID of the simulator named "ci <device name>". Creates it on the
# newest installed iOS runtime that runs the device when it does not exist.
# The simulator is kept: its first boot takes minutes, a later one seconds.
#
#   udid=$(scripts/simulator.sh 'iPhone 18 Pro')
set -euo pipefail

[ $# -eq 1 ] || { echo "usage: $0 <device name>" >&2; exit 64; }
name=$1

udid=$(xcrun simctl list devices available --json | jq -r --arg name "ci $name" '[.devices[]?[]? | select(.name == $name)][0].udid // empty')
if [ -n "$udid" ]; then
  echo "$udid"
  exit 0
fi

type=$(xcrun simctl list devicetypes --json | jq -r --arg name "$name" '[.devicetypes[] | select(.name == $name)][0].identifier // empty')
if [ -z "$type" ]; then
  echo "error: this Xcode has no simulator named '$name'. Its iPhones:" >&2
  xcrun simctl list devicetypes | grep iPhone >&2
  exit 1
fi
# Xcode also ships runtimes built for one device only, so filter by device.
runtime=$(xcrun simctl list runtimes --json | jq -r --arg type "$type" '
  [.runtimes[] | select(.isAvailable and .platform == "iOS")
    | select(.supportedDeviceTypes == null or any(.supportedDeviceTypes[]; .identifier == $type))]
  | sort_by(.version | split(".") | map(tonumber? // 0)) | last | .identifier // empty')
if [ -z "$runtime" ]; then
  echo "error: no installed iOS runtime runs '$name'. Installed:" >&2
  xcrun simctl list runtimes >&2
  exit 1
fi
xcrun simctl create "ci $name" "$type" "$runtime"
