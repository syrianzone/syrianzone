#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
export SOURCE_GATE=$scratch/source DESTINATION_GATE=$scratch/destination
mkdir "$SOURCE_GATE" "$DESTINATION_GATE"
mkdir "$SOURCE_GATE/r2-mutations"
touch "$SOURCE_GATE/writers.lock" "$DESTINATION_GATE/writers.lock" "$DESTINATION_GATE/closed"
handover=deploy/production/media-writer-handover.sh
release=deploy/production/media-writer-release.sh

restore_after_transfer() {
  cp "$SOURCE_GATE/transfer-started" "$DESTINATION_GATE/isolation-verified"
  "$release" restore "$SOURCE_GATE" "$DESTINATION_GATE" "$scratch/seal" true
  test ! -e "$SOURCE_GATE/transfer-started"
}

wait_for() {
  for ((attempt=0; attempt<100; attempt++)); do
    [[ -e $1 ]] && return
    sleep .05
  done
  printf 'Timed out waiting for fixture state %s\n' "$1" >&2
  return 1
}

php -r '
require "app/Support/MediaWriterGate.php";
$gate = getenv("SOURCE_GATE");
exit(App\Support\MediaWriterGate::run($gate, function () use ($gate) {
    touch($gate."/accepted");
    $deadline = hrtime(true) + 10_000_000_000;
    while (! file_exists($gate."/finish")) {
        if (hrtime(true) >= $deadline) {
            return 1;
        }
        usleep(50_000);
    }
    file_put_contents($gate."/upload", "completed upload");
    return 0;
}, fn () => 1));
' &
upload=$!
wait_for "$SOURCE_GATE/accepted"

"$handover" "$SOURCE_GATE" "$DESTINATION_GATE" 5 5 bash -ec '
  test "$(cat "$SOURCE_GATE/upload")" = "completed upload"
  cp "$SOURCE_GATE/upload" "$DESTINATION_GATE/upload"
  touch "$DESTINATION_GATE/reconciled"
' > "$scratch/plan.log" 2>&1 &
plan=$!
wait_for "$SOURCE_GATE/closed"
test ! -e "$DESTINATION_GATE/reconciled"

php -r '
require "app/Support/MediaWriterGate.php";
foreach (["SOURCE_GATE", "DESTINATION_GATE"] as $name) {
    if (App\Support\MediaWriterGate::run(getenv($name), fn () => false, fn () => true) !== true) {
        exit(1);
    }
}
'
touch "$SOURCE_GATE/finish"
wait "$upload"
wait "$plan"
cmp "$SOURCE_GATE/upload" "$DESTINATION_GATE/upload"
test -e "$SOURCE_GATE/closed"
test -e "$DESTINATION_GATE/closed"

restore_after_transfer

touch "$SOURCE_GATE/r2-mutations/pending-delete.json"
if "$handover" "$SOURCE_GATE" "$DESTINATION_GATE" 2 2 touch "$scratch/unexpected-copy" > "$scratch/pending.log" 2>&1; then
  echo 'The handover succeeded with an unresolved source mutation' >&2
  exit 1
fi
rg -q 'unresolved R2 writes' "$scratch/pending.log"
test ! -e "$scratch/unexpected-copy"
test ! -e "$SOURCE_GATE/transfer-started"
test ! -e "$SOURCE_GATE/closed"
rm -- "$SOURCE_GATE/r2-mutations/pending-delete.json"

if "$handover" "$SOURCE_GATE" "$DESTINATION_GATE" 2 1 sleep 5 > "$scratch/timeout.log" 2>&1; then
  echo 'A stalled copy was reported as successful' >&2
  exit 1
fi
test -e "$SOURCE_GATE/closed"
test -e "$DESTINATION_GATE/closed"
restore_after_transfer

exec 7< "$SOURCE_GATE/writers.lock"
flock --shared 7
if "$handover" "$SOURCE_GATE" "$DESTINATION_GATE" 1 1 touch "$scratch/unexpected-copy" > "$scratch/drain.log" 2>&1; then
  echo 'The handover was reported as successful with a writer in flight' >&2
  exit 1
fi
test ! -e "$scratch/unexpected-copy"
test ! -e "$SOURCE_GATE/closed"
test -e "$DESTINATION_GATE/closed"
flock --unlock 7

mkdir "$scratch/interrupted"
# Stop the helper after it opens the staging file and before it writes the ID.
cat > "$scratch/interrupted/cat" <<'SH'
#!/usr/bin/env bash
if [[ $1 == /proc/sys/kernel/random/uuid ]]; then
  exec 8<&- 9<&-
  kill -KILL "$PPID"
  exit 1
fi
exec /usr/bin/cat "$@"
SH
chmod +x "$scratch/interrupted/cat"
status=0
{
  PATH="$scratch/interrupted:$PATH" "$handover" "$SOURCE_GATE" "$DESTINATION_GATE" 2 2 \
    touch "$scratch/unexpected-copy" || status=$?
} > "$scratch/interrupted.log" 2>&1
test "$status" -eq 137
test -e "$SOURCE_GATE/closed"
test ! -e "$SOURCE_GATE/transfer-started"
test ! -e "$scratch/unexpected-copy"
"$release" restore "$SOURCE_GATE" "$DESTINATION_GATE" "$scratch/seal" true
test ! -e "$SOURCE_GATE/closed"
test -e "$DESTINATION_GATE/closed"

printf 'Accepted upload drained. Both gates rejected new work. Drain timeout reopened the source. Copy timeout kept both gates closed. The source recovered after an interrupted record write.\n'
