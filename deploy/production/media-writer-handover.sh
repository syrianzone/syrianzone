#!/usr/bin/env bash
# Fence both application writers before running a conditional R2 reconciliation.
set -euo pipefail

if (( $# < 5 )); then
  echo 'usage: media-writer-handover.sh source-gate destination-gate drain-seconds copy-seconds command ...' >&2
  exit 2
fi

source_gate=$1
destination_gate=$2
drain_seconds=$3
copy_seconds=$4
shift 4
if [[ ! $drain_seconds =~ ^[1-9][0-9]*$ || ! $copy_seconds =~ ^[1-9][0-9]*$ ]]; then
  echo 'Drain and copy budgets must be positive whole seconds' >&2
  exit 2
fi

source_lock=$source_gate/writers.lock
destination_lock=$destination_gate/writers.lock
transfer_started=$source_gate/transfer-started
if [[ ! -f $source_lock || ! -f $destination_lock || $source_lock -ef $destination_lock || ! -f $destination_gate/closed ]]; then
  echo 'Expected two distinct writer locks and a closed destination gate' >&2
  exit 1
fi

if [[ -e $transfer_started ]]; then
  echo 'The previous transfer record must be cleared by a verified restore' >&2
  exit 1
fi
if ! (set -o noclobber; : > "$source_gate/closed"); then
  echo 'The source gate is already closed' >&2
  exit 1
fi

pending_record=
cleanup() {
  if [[ -n $pending_record ]]; then
    rm -f -- "$pending_record"
  fi
  if [[ ! -e $transfer_started ]]; then
    rm -- "$source_gate/closed"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

exec 8< "$source_lock"
exec 9< "$destination_lock"
if ! flock --exclusive --nonblock 9; then
  echo 'The destination has a writer in flight' >&2
  exit 1
fi
if ! flock --exclusive --timeout "$drain_seconds" 8; then
  echo 'The source did not drain within budget. It is safe to retry the handover' >&2
  exit 1
fi
echo 'Both media writers are fenced' >&2

source_mutations=$source_gate/r2-mutations
if [[ ! -d $source_mutations ]] || ! unresolved=$(find "$source_mutations" -mindepth 1 -print -quit) || [[ -n $unresolved ]]; then
  echo 'The source mutation journal is missing or contains unresolved R2 writes. Reconcile it privately before the handover' >&2
  exit 1
fi

pending_record=$(mktemp -- "$source_gate/.transfer-started.XXXXXX")
cat /proc/sys/kernel/random/uuid > "$pending_record"
test -s "$pending_record"
sync -- "$pending_record"
mv -T -- "$pending_record" "$transfer_started"
sync -- "$source_gate/closed" "$source_gate"
if ! timeout --kill-after=2 "$copy_seconds" "$@"; then
  echo 'Reconciliation failed within the handover budget. Confirm the copy process stopped before reopening the source' >&2
  exit 1
fi

echo 'Reconciliation finished. Keep the source gate closed until the old container is stopped' >&2
