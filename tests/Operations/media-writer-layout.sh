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
    if (is_file('/media/draining')) {
        http_response_code(503);
        return;
    }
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
  local expected=${2:-200 OK}
  for ((attempt=0; attempt<50; attempt++)); do
    [[ $(request "$1" GET healthcheck) == "$expected" ]] && return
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
docker exec "$source_app" touch /media/draining
printf '%s\n' "$target_app" > "$scratch/active-container"
docker stop -t 2 "$source_app" >/dev/null
if "$release" restore "$source_gate" "$target_gate" "$seal" true >> "$scratch/ops.log" 2>&1; then
  echo 'The restore reopened the source without proof of destination isolation' >&2
  exit 1
fi
# Neither fixture container has a public network.
cp "$source_gate/transfer-started" "$target_gate/isolation-verified"
docker start "$source_app" >/dev/null
ready "$source_app" '503 '
docker exec "$source_app" rm -- /media/draining
ready "$source_app"
test "$(request "$source_app" POST blocked)" = '503 '
printf '%s\n' "$source_app" > "$scratch/active-container"
docker stop -t 2 "$target_app" >/dev/null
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
  if MEDIA_WRITER_ACTIVATE=1 bash -ec 'source "$1"' _ "$deploy_lock" >> "$scratch/ops.log" 2>&1; then
    echo 'Activation could proceed without an original source transfer record' >&2
    exit 1
  fi
  for colors in 'blue green' 'green blue'; do
    read -r source_color target_color <<< "$colors"
    transfer="media-writer-gates/syrianzone-app-$source_color/transfer-started"
    printf 'fixture-attempt\n' > "$transfer"
    printf 'syrianzone-app-%s\n' "$source_color" > active-container
    MEDIA_WRITER_ACTIVATE=1 bash -ec 'source "$1"; verify_media_writer_deploy_source "$2"' _ "$deploy_lock" "$source_color"
    if MEDIA_WRITER_ACTIVATE=1 bash -ec 'source "$1"; verify_media_writer_deploy_source "$2"' _ "$deploy_lock" "$target_color" >> "$scratch/ops.log" 2>&1; then
      echo 'Activation could recreate the original source after falling back to the destination' >&2
      exit 1
    fi
    printf 'syrianzone-app-%s\n' "$target_color" > active-container
    if MEDIA_WRITER_ACTIVATE=1 bash -ec 'source "$1"' _ "$deploy_lock" >> "$scratch/ops.log" 2>&1; then
      echo 'Another fenced deploy could recreate the original source after switching traffic' >&2
      exit 1
    fi
    rm -- "$transfer"
  done
)

mkdir -p "$deploy_fixture/bin" "$deploy_fixture/releases/"{source,target}
cp "$repo/deploy/production/media-writer-deploy-lock.sh" "$deploy_fixture/"
printf 'syrianzone-app-blue\n' > "$deploy_fixture/active-container"
printf 'fixture-attempt\n' > "$deploy_fixture/media-writer-gates/syrianzone-app-blue/transfer-started"
printf 'original mounted release\n' > "$deploy_fixture/releases/source/original"
cat > "$deploy_fixture/bin/docker" <<'SH'
#!/usr/bin/env bash
if [[ $1 == inspect && $4 == syrianzone-app-blue ]]; then
  case "$3" in
    *State.Running*) echo true; exit 0 ;;
    *Mounts*) echo /opt/syrianzone/releases/source; exit 0 ;;
  esac
fi
exit 1
SH
chmod +x "$deploy_fixture/bin/docker"
fast_deploy() {
  docker run --rm --pull never --network none --user "$(id -u):$(id -g)" \
    -e MEDIA_WRITER_ACTIVATE=1 -v "$deploy_fixture:/opt/syrianzone" -v "$repo/deploy/production:/ops:ro" \
    --entrypoint bash "$fixture_image" -ec 'PATH=/opt/syrianzone/bin:$PATH bash /ops/deploy-fast.sh "$1"' _ "$1"
}
for staged in yes no; do
  if [[ $staged == yes ]]; then
    mkdir "$deploy_fixture/releases/source.tmp"
  fi
  if fast_deploy source > "$scratch/fast-deploy.log" 2>&1; then
    echo 'The fenced fast deploy accepted the original source mount' >&2
    exit 1
  fi
  grep -Fq 'The fenced deploy requires a release directory separate from the original source' "$scratch/fast-deploy.log"
  if [[ $staged == yes ]]; then
    rmdir -- "$deploy_fixture/releases/source.tmp"
  fi
done
if fast_deploy target > "$scratch/fast-deploy.log" 2>&1; then
  echo 'The fenced deploy fixture continued without a base image tag' >&2
  exit 1
fi
grep -Fq 'BASE_DOCKER_TAG is not set' "$scratch/fast-deploy.log"
test -s "$deploy_fixture/releases/source/original"

printf 'Isolated handover and pre-admission rollback passed. Post-admission rollback was blocked. Backup, logs, activation seal and original source preservation passed.\n'
