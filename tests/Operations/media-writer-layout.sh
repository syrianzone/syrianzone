#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

repo=$PWD
scratch=$(mktemp -d)
source_app=sz170-fixture-source-$$
target_app=sz170-fixture-target-$$
trap 'docker rm -f "$source_app" "$target_app" >/dev/null 2>&1 || true; rm -rf -- "$scratch"' EXIT

source_gate=$scratch/source/gate
target_gate=$scratch/target/gate
seal=$scratch/sealed
mkdir -p "$source_gate" "$target_gate" "$scratch/source/media" "$scratch/target/media" "$scratch/backups"
mkdir "$source_gate/r2-mutations" "$target_gate/r2-mutations"
touch "$source_gate/writers.lock" "$target_gate/writers.lock" "$target_gate/closed"
printf 'private backup fixture' > "$scratch/backups/archive"
backup_before=$(sha256sum "$scratch/backups/archive")
fixture_secret="fixture-secret-$$"
fixture_image=serversideup/php@sha256:0009943ee6b569a45dda65378d89a61cb9f45f96846fa69c7ce3d895eecaf025
cat > "$scratch/router.php" <<'PHP'
<?php
require '/fixture/MediaWriterGate.php';

$key = basename($_SERVER['REQUEST_URI']);
if ($key === 'healthcheck') {
    echo 'OK';
    return;
}
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if (is_file('/media/'.$key)) {
        echo file_get_contents('/media/'.$key);
    } else {
        http_response_code(404);
    }
    return;
}

App\Support\MediaWriterGate::run('/gate', function () use ($key): void {
    if ($_SERVER['REQUEST_METHOD'] === 'DELETE') {
        unlink('/media/'.$key);
    } else {
        file_put_contents('/media/'.$key, file_get_contents('php://input'));
    }
    echo 'accepted';
}, function (): void {
    http_response_code(503);
    header('Retry-After: 5');
});
PHP

start() {
  local app=$1 side=$2
  local args=(
    --network none --name "$app" -u "$(id -u):$(id -g)"
    -e "R2_MEDIA_SECRET_ACCESS_KEY=$fixture_secret"
    -v "$scratch/$side/gate:/gate:ro" -v "$scratch/$side/media:/media"
    -v "$scratch/backups:/backups:ro" -v "$scratch/router.php:/fixture/router.php:ro"
    -v "$repo/app/Support/MediaWriterGate.php:/fixture/MediaWriterGate.php:ro"
  )
  docker run -d "${args[@]}" --entrypoint php "$fixture_image" -S 127.0.0.1:8080 /fixture/router.php >/dev/null
}

request() {
  local app=$1 method=$2 path=$3
  docker exec "$app" php -r '
    [$method, $path] = array_slice($argv, 1);
    $context = stream_context_create(["http" => ["method" => $method, "ignore_errors" => true,
        "timeout" => 1, "content" => $method === "POST" ? "image bytes" : ""]]);
    $response = @file_get_contents("http://127.0.0.1:8080/".$path, false, $context);
    if ($response === false) exit(1);
    echo explode(" ", $http_response_header[0])[1], " ", $response;
  ' "$method" "$path"
}

ready() {
  for ((attempt=0; attempt<50; attempt++)); do
    [[ $(request "$1" GET healthcheck) == '200 OK' ]] && return
    sleep .1
  done
  return 1
}

prepare=deploy/production/media-writer-handover.sh
release=deploy/production/media-writer-release.sh
start "$source_app" source
start "$target_app" target
ready "$source_app"
ready "$target_app"
printf '%s\n' "$source_app" > "$scratch/active-container"
test "$(request "$source_app" POST late-upload)" = '200 accepted'
test "$(request "$target_app" POST blocked)" = '503 '
test "$(request "$source_app" POST previously-deleted)" = '200 accepted'
test "$(request "$source_app" DELETE previously-deleted)" = '200 accepted'

copy_and_seal() {
  "$prepare" "$source_gate" "$target_gate" 2 3 bash -ec '
    cp -- "$1/media/late-upload" "$2/media/late-upload"
    sha256sum "$1/media/late-upload" > "$3"
  ' _ "$scratch/source" "$scratch/target" "$seal" >> "$scratch/ops.log" 2>&1
}

copy_and_seal
if "$release" activate "$source_gate" "$target_gate" "$seal" false >> "$scratch/ops.log" 2>&1; then
  echo 'An unhealthy target admitted writes' >&2
  exit 1
fi
docker stop -t 2 "$target_app" >/dev/null
if "$release" restore "$source_gate" "$target_gate" "$seal" true >> "$scratch/ops.log" 2>&1; then
  echo 'The restore reopened the source without proof of destination isolation' >&2
  exit 1
fi
# Both fixture containers have no public network, and the target has stopped.
cp "$source_gate/transfer-started" "$target_gate/isolation-verified"
"$release" restore "$source_gate" "$target_gate" "$seal" bash -ec '
  test "$(cat "$1")" = "$2"
  test "$(docker inspect -f "{{.State.Running}}" "$3")" = false
' _ "$scratch/active-container" "$source_app" "$target_app" >> "$scratch/ops.log" 2>&1
test "$(request "$source_app" POST late-upload)" = '200 accepted'
test "$(request "$source_app" GET previously-deleted)" = '404 '
test -s "$seal.rolled-back"

docker start "$target_app" >/dev/null
ready "$target_app"
copy_and_seal
if "$release" restore "$source_gate" "$target_gate" "$seal" true >> "$scratch/ops.log" 2>&1; then
  echo 'The restore accepted isolation proof from a previous transfer' >&2
  exit 1
fi
cp "$source_gate/transfer-started" "$target_gate/isolation-verified"
test "$(request "$source_app" POST blocked)" = '503 '
docker stop -t 2 "$source_app" >/dev/null
printf '%s\n' "$target_app" > "$scratch/active-container"
mkdir "$scratch/failing"
printf '#!/bin/sh\nexit 1\n' > "$scratch/failing/sync"
chmod +x "$scratch/failing/sync"
if PATH="$scratch/failing:$PATH" "$release" activate "$source_gate" "$target_gate" "$seal" true >> "$scratch/ops.log" 2>&1; then
  echo 'The destination opened without a durable admission record' >&2
  exit 1
fi
test -e "$target_gate/admitted"
test -e "$target_gate/closed"
test -e "$source_gate/closed"
if "$release" restore "$source_gate" "$target_gate" "$seal" true >> "$scratch/ops.log" 2>&1; then
  echo 'The restore reopened the source after a partial admission' >&2
  exit 1
fi
"$release" activate "$source_gate" "$target_gate" "$seal" bash -ec '
  test "$(cat "$1")" = "$2"
  test "$(docker inspect -f "{{.State.Running}}" "$3")" = false
' _ "$scratch/active-container" "$target_app" "$source_app" >> "$scratch/ops.log" 2>&1
test "$(request "$target_app" GET late-upload)" = '200 image bytes'
test "$(request "$target_app" DELETE late-upload)" = '200 accepted'
sha256sum --status -c "$seal"
test "$(request "$target_app" GET late-upload)" = '404 '

touch "$target_gate/closed"
if "$release" restore "$source_gate" "$target_gate" "$seal" true >> "$scratch/ops.log" 2>&1; then
  echo 'An unsafe rollback after destination admission succeeded' >&2
  exit 1
fi
test -e "$source_gate/closed"
test "$(sha256sum "$scratch/backups/archive")" = "$backup_before"
docker logs "$source_app" >> "$scratch/ops.log" 2>&1
docker logs "$target_app" >> "$scratch/ops.log" 2>&1
scan_status=0
grep -Fq -- "$fixture_secret" "$scratch/ops.log" || scan_status=$?
if ((scan_status != 1)); then
  echo 'The credential scan matched or could not read the logs' >&2
  exit 1
fi
deploy_fixture=$scratch/deploy
mkdir -p "$deploy_fixture/media-writer-gates/"{syrianzone-app-blue,syrianzone-app-green}
touch "$deploy_fixture/media-writer-gates/"{syrianzone-app-blue,syrianzone-app-green}/closed
printf 'superseded seal\n' > "$deploy_fixture/.media-cutover-170.sealed"
(
  cd "$deploy_fixture"
  deploy_lock=$repo/deploy/production/media-writer-deploy-lock.sh
  if MEDIA_WRITER_ACTIVATE=1 bash -ec 'source "$1"' _ "$deploy_lock" >> "$scratch/ops.log" 2>&1; then
    echo 'Activation accepted a seal from the superseded destination' >&2
    exit 1
  fi
  printf 'dedicated seal\n' > .media-cutover-170-dedicated.sealed
  MEDIA_WRITER_ACTIVATE=1 bash -ec 'source "$1"' _ "$deploy_lock"
)

printf 'Isolated handover and pre-admission rollback passed. Post-admission rollback was blocked. Backup, log and activation seal fixtures passed.\n'
