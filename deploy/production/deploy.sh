#!/usr/bin/env bash
# Installed at /opt/syrianzone/deploy.sh on the production VPS.
# deploy.sh <image-sha|tag> : start the release next to the running one, switch
# when it is healthy, stop the old one, prune.
# Invoked by GitHub Actions on push to main; run by hand to roll back to an
# older sha (history in deploy.log).
#
# Two app containers exist (docker-compose.yml): syrianzone-app-blue and
# syrianzone-app-green. Caddy proxies to both and sends traffic only to one
# that passes /healthcheck. A release always starts in the colour that is not
# serving, so the running container keeps answering until the new one is
# ready. If the new one never becomes healthy it is stopped and the old one
# keeps serving: a failed deploy is not an outage.
#
# The name of the serving container is written to active-container, for
# scripts that need `docker exec` (the deploy workflow reads it).
set -euo pipefail
cd /opt/syrianzone
# shellcheck source=media-writer-deploy-lock.sh
source ./media-writer-deploy-lock.sh

TAG="${1:?usage: deploy.sh <image tag>}"

running() {
  [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = "true" ]
}

# The single-container layout this replaced; stopped once the first
# blue/green container is serving.
LEGACY=syrianzone-app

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

PREV_CONTAINER="${LEGACY}"
[ -n "$ACTIVE" ] && PREV_CONTAINER="syrianzone-app-${ACTIVE}"
PREV_TAG="$(docker inspect --format '{{.Config.Image}}' "$PREV_CONTAINER" 2>/dev/null | sed 's|^ghcr.io/syrianzone/syrianzone:||' || true)"

# Persist the tag per colour: a restart or a manual compose command keeps
# using exactly the image each colour was deployed with. Clear any fast-release
# override for this colour so Docker Compose runs the immutable image directly.
IDLE_UP="$(echo "$IDLE" | tr '[:lower:]' '[:upper:]')"
VAR="IMAGE_TAG_${IDLE_UP}"
FAST_VAR="FAST_RELEASE_${IDLE_UP}"
set_env() {
  local key="$1" val="$2"
  if grep -q "^${key}=" .env; then
    sed -i "s|^${key}=.*|${key}=${val}|" .env
  else
    printf '%s=%s\n' "$key" "$val" >> .env
  fi
}
set_env "$VAR" "$TAG"
set_env "$FAST_VAR" ""
set_env "BASE_DOCKER_TAG" "$TAG"
[ -x /opt/syrianzone/render-override.sh ] && /opt/syrianzone/render-override.sh

echo "serving: ${ACTIVE:-${LEGACY}} (${PREV_TAG:-none}); starting ${IDLE} with ${TAG}"
docker compose pull -q "app_${IDLE}"
if ! docker compose up -d --no-deps --wait --wait-timeout 300 "app_${IDLE}"; then
  echo "app_${IDLE} did not become healthy; it is stopped and the previous release keeps serving" >&2
  docker compose logs --tail 80 "app_${IDLE}" >&2 || true
  docker compose stop "app_${IDLE}" || true
  exit 1
fi

# Caddy probes /healthcheck every 2s; wait 3s so at least one probe marks the
# new container healthy before the old one starts draining.
sleep 3

if [ -n "$ACTIVE" ]; then
  # Drain: the old container's /healthcheck now answers 503, so Caddy stops
  # sending it new requests within one probe (2s).
  docker exec "syrianzone-app-${ACTIVE}" touch /var/www/html/storage/framework/draining || true
fi
echo "syrianzone-app-${IDLE}" > active-container
echo "$(date -Is) deployed ${TAG} (${IDLE})" >> deploy.log
echo "deployed ${TAG} to ${IDLE}"

# Finish draining, stopping the old container, and pruning old images in the
# background so CI does not wait ~23s after traffic has already switched.
KEEP_OTHER="$(grep -E '^IMAGE_TAG_(BLUE|GREEN)=' .env | grep -v "^${VAR}=" | cut -d= -f2 || true)"
nohup bash -c '
  set -euo pipefail
  cd /opt/syrianzone
  ACTIVE="$1"
  LEGACY="$2"
  TAG="$3"
  PREV_TAG="$4"
  KEEP_OTHER="$5"
  IDLE="$6"

  if [ -n "$ACTIVE" ]; then
    sleep 8
    # Guard against a rapid follow-up deploy having re-activated this colour.
    if [ "$(tr -d "[:space:]" < active-container 2>/dev/null || true)" != "syrianzone-app-${ACTIVE}" ]; then
      docker compose stop "app_${ACTIVE}" >/dev/null 2>&1 || true
    fi
  elif [ "$(docker inspect -f "{{.State.Running}}" "$LEGACY" 2>/dev/null || true)" = "true" ]; then
    docker stop "$LEGACY" >/dev/null 2>&1 && docker rm "$LEGACY" >/dev/null 2>&1 || true
  fi

  # Pre-extract vendor/ and node_modules/ for subsequent fast-release deploys,
  # and prune old deps/ directories no longer referenced by blue/green/base.
  DEPS_DIR="/opt/syrianzone/deps/${TAG}"
  if [ ! -d "${DEPS_DIR}/vendor" ] || [ ! -d "${DEPS_DIR}/node_modules" ]; then
    mkdir -p "${DEPS_DIR}.tmp"
    if docker cp "syrianzone-app-${IDLE}:/var/www/html/vendor" "${DEPS_DIR}.tmp/vendor" >/dev/null 2>&1 \
      && docker cp "syrianzone-app-${IDLE}:/var/www/html/node_modules" "${DEPS_DIR}.tmp/node_modules" >/dev/null 2>&1; then
      rm -rf "$DEPS_DIR" && mv "${DEPS_DIR}.tmp" "$DEPS_DIR"
    else
      rm -rf "${DEPS_DIR}.tmp"
    fi
  fi
  ls -1d /opt/syrianzone/deps/* 2>/dev/null | while read -r d; do
    b="$(basename "$d")"
    case "$b" in
      "$TAG"|"$PREV_TAG"|"$KEEP_OTHER"|*.tmp) ;;
      *) rm -rf "$d" ;;
    esac
  done

  docker images "ghcr.io/syrianzone/syrianzone" --format "{{.Repository}}:{{.Tag}}" \
    | while read -r img; do
        t="${img##*:}"
        case "$t" in
          "$TAG"|"$PREV_TAG"|"$KEEP_OTHER"|staging-*|base-*|latest|"<none>") ;;
          *) docker rmi "$img" >/dev/null 2>&1 || true ;;
        esac
      done
  docker image prune -f >/dev/null 2>&1 || true
' _ "$ACTIVE" "$LEGACY" "$TAG" "$PREV_TAG" "$KEEP_OTHER" "$IDLE" </dev/null >/dev/null 2>&1 &
