#!/usr/bin/env bash
# Installed at /opt/syrianzone/deploy-fast.sh on the production VPS.
# Fast hybrid deploy: mounts an rsync'd release directory (/opt/syrianzone/releases/<sha>)
# into the idle blue/green container using the last full Docker image as runtime,
# waits for /healthcheck, switches Caddy traffic, and drains the old colour.
set -euo pipefail
cd /opt/syrianzone
# shellcheck source=media-writer-deploy-lock.sh
source ./media-writer-deploy-lock.sh

SHA="${1:?usage: deploy-fast.sh <git sha>}"
TMP_DIR="/opt/syrianzone/releases/${SHA}.tmp"
REL_DIR="/opt/syrianzone/releases/${SHA}"

if [ ! -d "$TMP_DIR" ] && [ ! -d "$REL_DIR" ]; then
  echo "release directory ${TMP_DIR} not found" >&2
  exit 1
fi

running() {
  [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = "true" ]
}

set_env() {
  local key="$1" val="$2"
  if grep -q "^${key}=" .env; then
    sed -i "s|^${key}=.*|${key}=${val}|" .env
  else
    printf '%s=%s\n' "$key" "$val" >> .env
  fi
}

get_env() {
  grep -E "^${1}=" .env 2>/dev/null | tail -n 1 | cut -d= -f2- || true
}

ACTIVE=
if [ -f active-container ]; then
  RECORDED="$(tr -d '[:space:]' < active-container)"
  case "$RECORDED" in
    syrianzone-app-blue)  running syrianzone-app-blue  && ACTIVE=blue  ;;
    syrianzone-app-green) running syrianzone-app-green && ACTIVE=green ;;
  esac
fi
if [ -z "$ACTIVE" ]; then
  if running syrianzone-app-blue; then
    ACTIVE=blue
  elif running syrianzone-app-green; then
    ACTIVE=green
  fi
fi
verify_media_writer_deploy_source "$ACTIVE"
if [ "$ACTIVE" = blue ]; then IDLE=green; else IDLE=blue; fi

if [[ -n $media_writer_source ]]; then
  source_release=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/www/html"}}{{.Source}}{{end}}{{end}}' "syrianzone-app-${ACTIVE}")
  if [[ $source_release == "$REL_DIR" || $source_release -ef $REL_DIR ]]; then
    echo 'The fenced deploy requires a release directory separate from the original source' >&2
    exit 1
  fi
fi

BASE_TAG="$(get_env BASE_DOCKER_TAG)"
if [ -z "$BASE_TAG" ] && [ -n "$ACTIVE" ]; then
  BASE_TAG="$(docker inspect --format '{{.Config.Image}}' "syrianzone-app-${ACTIVE}" 2>/dev/null | sed 's|^ghcr.io/syrianzone/syrianzone:||' || true)"
  [ -n "$BASE_TAG" ] && set_env BASE_DOCKER_TAG "$BASE_TAG"
fi
if [ -z "$BASE_TAG" ]; then
  echo "BASE_DOCKER_TAG is not set; run a full Docker deploy first" >&2
  exit 1
fi

DEPS_DIR="/opt/syrianzone/deps/${BASE_TAG}"
if [ ! -d "${DEPS_DIR}/vendor" ] || [ ! -d "${DEPS_DIR}/node_modules" ]; then
  echo "extracting vendor and node_modules from base image ${BASE_TAG}..."
  mkdir -p "${DEPS_DIR}.tmp"
  cid=$(docker create "ghcr.io/syrianzone/syrianzone:${BASE_TAG}")
  trap 'docker rm -f "$cid" >/dev/null 2>&1 || true' EXIT
  docker cp "${cid}:/var/www/html/vendor" "${DEPS_DIR}.tmp/vendor"
  docker cp "${cid}:/var/www/html/node_modules" "${DEPS_DIR}.tmp/node_modules"
  docker rm -f "$cid" >/dev/null 2>&1 || true
  trap - EXIT
  rm -rf "$DEPS_DIR"
  mv "${DEPS_DIR}.tmp" "$DEPS_DIR"
fi

if [ -d "$TMP_DIR" ]; then
  # Hard-link vendor/ (0 extra disk space, ~0.1s), but keep vendor/composer as a
  # real copy so `composer dump-autoload` never mutates the shared deps tree.
  rm -rf "${TMP_DIR}/vendor"
  cp -al "${DEPS_DIR}/vendor" "${TMP_DIR}/vendor"
  rm -rf "${TMP_DIR}/vendor/composer"
  cp -a "${DEPS_DIR}/vendor/composer" "${TMP_DIR}/vendor/composer"

  mkdir -p \
    "${TMP_DIR}/storage/framework/cache/data" \
    "${TMP_DIR}/storage/framework/sessions" \
    "${TMP_DIR}/storage/framework/views" \
    "${TMP_DIR}/storage/logs" \
    "${TMP_DIR}/bootstrap/cache" \
    "${TMP_DIR}/node_modules"

  chown -R 33:33 \
    "${TMP_DIR}/storage" \
    "${TMP_DIR}/bootstrap/cache" \
    "${TMP_DIR}/vendor/composer" \
    "${TMP_DIR}/public"
  chmod -R 775 "${TMP_DIR}/storage" "${TMP_DIR}/bootstrap/cache"

  rm -rf "$REL_DIR"
  mv "$TMP_DIR" "$REL_DIR"
fi

IDLE_UP="$(echo "$IDLE" | tr '[:lower:]' '[:upper:]')"
set_env "IMAGE_TAG_${IDLE_UP}" "$BASE_TAG"
set_env "FAST_RELEASE_${IDLE_UP}" "$SHA"
/opt/syrianzone/render-override.sh

echo "serving: ${ACTIVE:-none}; fast-starting ${IDLE} with release ${SHA} (runtime ${BASE_TAG})"
if ! docker compose up -d --no-deps --force-recreate --wait --wait-timeout 300 "app_${IDLE}"; then
  echo "app_${IDLE} did not become healthy; stopping it so the previous release keeps serving" >&2
  docker compose logs --tail 80 "app_${IDLE}" >&2 || true
  docker compose stop "app_${IDLE}" || true
  exit 1
fi

# Caddy probes /healthcheck every 2s; wait 3s so at least one probe marks the
# new container healthy before the old one starts draining.
sleep 3

if [ -n "$ACTIVE" ]; then
  docker exec "syrianzone-app-${ACTIVE}" touch /var/www/html/storage/framework/draining || true
fi
echo "syrianzone-app-${IDLE}" > active-container
echo "$(date -Is) deployed ${SHA} (${IDLE}, fast)" >> deploy.log
echo "fast-deployed ${SHA} to ${IDLE}"

# Drain/stop old container and prune older release directories in the background.
nohup bash -c '
  set -euo pipefail
  cd /opt/syrianzone
  ACTIVE="$1"
  KEEP_BLUE="$(grep -E "^FAST_RELEASE_BLUE=" .env 2>/dev/null | tail -n 1 | cut -d= -f2- || true)"
  KEEP_GREEN="$(grep -E "^FAST_RELEASE_GREEN=" .env 2>/dev/null | tail -n 1 | cut -d= -f2- || true)"

  if [ -n "$ACTIVE" ]; then
    sleep 8
    if [ "$(tr -d "[:space:]" < active-container 2>/dev/null || true)" != "syrianzone-app-${ACTIVE}" ]; then
      docker compose stop "app_${ACTIVE}" >/dev/null 2>&1 || true
    fi
  fi

  # Keep the 3 newest releases plus any referenced by blue/green.
  ls -1dt /opt/syrianzone/releases/* 2>/dev/null | tail -n +4 | while read -r dir; do
    base="$(basename "$dir")"
    case "$base" in
      "$KEEP_BLUE"|"$KEEP_GREEN"|*.tmp) ;;
      *) rm -rf "$dir" ;;
    esac
  done
' _ "$ACTIVE" </dev/null >/dev/null 2>&1 &
