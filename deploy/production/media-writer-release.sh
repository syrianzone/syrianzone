#!/usr/bin/env bash
# Run a routing and process verification command before opening either gate.
set -euo pipefail
umask 077

if (( $# < 5 )); then
  echo 'usage: media-writer-release.sh activate|restore source-gate destination-gate seal verification-command ...' >&2
  exit 2
fi

action=$1
source_gate=$2
destination_gate=$3
seal=$4
shift 4
source_lock=$source_gate/writers.lock
destination_lock=$destination_gate/writers.lock
transfer_started=$source_gate/transfer-started
admitted=$destination_gate/admitted
exec 7>> "$(dirname "$seal")/.media-writer-deploy.lock"
flock --exclusive --nonblock 7

if [[ ! -f $source_lock || ! -f $destination_lock || $source_lock -ef $destination_lock ]]; then
  echo 'Expected two distinct writer locks' >&2
  exit 1
fi
exec 8< "$source_lock"
# The destination verifier uses this descriptor to check the running container's lock.
exec 9< "$destination_lock"
flock --exclusive --nonblock 9
flock --exclusive --nonblock 8

if [[ ! -f $source_gate/closed || ! -f $destination_gate/closed ]]; then
  echo 'Both writers must be fenced before opening a gate' >&2
  exit 1
fi

case "$action" in
  activate)
    if [[ ! -s $seal ]]; then
      echo 'A sealed source inventory is required' >&2
      exit 1
    fi
    "$@"
    # Record the one-way boundary first, including if opening the gate fails.
    : > "$admitted"
    sync -- "$source_gate/closed" "$source_gate" "$admitted" "$destination_gate"
    rm -- "$destination_gate/closed"
    ;;
  restore)
    if [[ -e $admitted ]]; then
      echo 'The destination has admitted writes. Reopening the source requires an approved reverse reconciliation' >&2
      exit 1
    fi
    if [[ -e $transfer_started ]] &&
       { [[ ! -s $transfer_started ]] ||
         ! cmp -s -- "$transfer_started" "$destination_gate/isolation-verified"; }; then
      echo 'The transfer may have left public copies. Verify destination isolation for this attempt before reopening the source' >&2
      exit 1
    fi
    "$@"
    if [[ -e $seal ]]; then
      mv -- "$seal" "$seal.rolled-back"
      rm -f -- "${seal%.sealed}.audited"
      sync -- "$(dirname "$seal")"
    fi
    rm -f -- "$transfer_started"
    sync -- "$source_gate"
    rm -- "$source_gate/closed"
    if ! sync -- "$source_gate"; then
      : > "$source_gate/closed"
      exit 1
    fi
    ;;
  *) exit 2 ;;
esac
