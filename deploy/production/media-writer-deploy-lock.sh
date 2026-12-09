#!/usr/bin/env bash
# Sourced by the deploy scripts after changing to the deployment directory.
if [[ ! /proc/$$/fd/7 -ef .media-writer-deploy.lock ]]; then
  exec 7>> .media-writer-deploy.lock
fi
flock --exclusive --nonblock 7 || { echo 'A media or deploy operation is running' >&2; exit 1; }

if compgen -G 'media-writer-gates/*/closed' >/dev/null; then
  if [[ ${MEDIA_WRITER_ACTIVATE:-} != 1 || ! -s .media-cutover-170-dedicated.sealed ]] ||
     [[ ! -f media-writer-gates/syrianzone-app-blue/closed || ! -f media-writer-gates/syrianzone-app-green/closed ]] ||
     compgen -G 'media-writer-gates/*/admitted' >/dev/null; then
    echo 'Media gates are armed. Run the verified handover or retire the gates before deploying' >&2
    exit 1
  fi
fi
