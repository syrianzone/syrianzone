#!/usr/bin/env bash
set -euo pipefail

if (( $# != 4 )); then
  echo 'usage: media-writer-verify-destination.sh deploy-dir source-container destination-container release-sha' >&2
  exit 2
fi

cd "$1"
source_app=$2
target_app=$3
release=$4
case "$source_app:$target_app" in
  syrianzone-app-blue:syrianzone-app-green|syrianzone-app-green:syrianzone-app-blue) ;;
  *) exit 2 ;;
esac
[[ $release =~ ^[a-f0-9]{40}$ ]]
test "$(cat active-container)" = "$target_app"
test "$(docker inspect -f '{{.State.Running}}' "$source_app")" = false
test "$(docker inspect -f '{{.State.Health.Status}}' "$target_app")" = healthy
mounted_release=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/www/html"}}{{.Source}}{{end}}{{end}}' "$target_app")
if [[ -n $mounted_release ]]; then
    test "$mounted_release" = "$PWD/releases/$release"
else
    test "$(docker inspect -f '{{.Config.Image}}' "$target_app")" = "ghcr.io/syrianzone/syrianzone:$release"
fi
test "$(curl -fsS --max-time 10 -H 'Cache-Control: no-cache' "https://syrian.zone/healthcheck?release=$release")" = OK

docker exec -i "$target_app" php -d display_errors=0 -d log_errors=0 <<'PHP'
<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$media = config('filesystems.disks.r2');
$backup = config('filesystems.disks.r2-backups');
if (config('filesystems.media_disk') !== 'r2'
    || $media['bucket'] !== 'syrianzone-media'
    || $media['endpoint'] !== 'https://99f83e9e33ea6459cb659ed031ad160b.r2.cloudflarestorage.com'
    || $media['url'] !== 'https://media.syrian.zone'
    || $backup['bucket'] !== 'syrianzone-backups'
    || $backup['endpoint'] !== 'https://d9fdae5f330dc2177f98aecf7725ce71.r2.cloudflarestorage.com') {
    fwrite(STDERR, "Media or backup storage is configured for an unexpected bucket or endpoint\n");
    exit(1);
}

$probe = Illuminate\Support\Facades\Http::acceptJson()->timeout(3)->withoutRedirecting()
    ->post('http://127.0.0.1:8080/api/v1/account/avatar');
if ($probe->status() !== 503 || $probe->header('Retry-After') !== '5') {
    fwrite(STDERR, "The destination HTTP writer gate did not respond\n");
    exit(1);
}
echo "Destination media disk, backup disk and closed writer gate verified\n";
PHP
