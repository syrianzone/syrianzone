#!/usr/bin/env bash
# Creates a simulator of the named device on the newest installed iOS runtime
# that runs it, and prints its UDID. The caller boots it and deletes it.
#
#   udid=$(scripts/simulator.sh 'iPhone 18 Pro')
set -euo pipefail

[ $# -eq 1 ] || { echo "usage: $0 <device name>" >&2; exit 64; }
name=$1

type=$(xcrun simctl list devicetypes --json | jq -r --arg name "$name" '.devicetypes[] | select(.name == $name) | .identifier')
if [ -z "$type" ]; then
  echo "error: this Xcode has no simulator named '$name'. Its iPhones:" >&2
  xcrun simctl list devicetypes | grep iPhone >&2
  exit 1
fi
# Xcode also ships runtimes built for one device only, so filter by device.
runtime=$(xcrun simctl list runtimes --json | jq -r --arg type "$type" '
  [.runtimes[] | select(.isAvailable and .platform == "iOS")
    | select(.supportedDeviceTypes == null or any(.supportedDeviceTypes[]; .identifier == $type))]
  | sort_by(.version | split(".") | map(tonumber)) | last | .identifier // empty')
if [ -z "$runtime" ]; then
  echo "error: no installed iOS runtime runs '$name'. Installed:" >&2
  xcrun simctl list runtimes >&2
  exit 1
fi
xcrun simctl create "ci $name" "$type" "$runtime"
