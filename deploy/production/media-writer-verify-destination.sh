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
target_gate="media-writer-gates/$target_app"
# The release helper holds the destination writer lock on descriptor 9.
if [[ ! /proc/self/fd/9 -ef $target_gate/writers.lock ]]; then
    echo 'Run the verifier through the release helper with the destination writer lock' >&2
    exit 1
fi
lock_identity=$(stat -Lc '%d:%i' /proc/self/fd/9)
marker_identity=$(stat -Lc '%d:%i' "$target_gate/closed")
test "$(cat active-container)" = "$target_app"
test "$(docker inspect -f '{{.State.Running}}' "$source_app")" = false
test "$(docker inspect -f '{{.State.Health.Status}}' "$target_app")" = healthy
source_attempt="media-writer-gates/$source_app/transfer-started"
if [[ ! -s $source_attempt || ! -s .media-cutover-170-dedicated.audited ]] ||
   [[ $(cat .media-cutover-170-dedicated.audited) != "$(printf '%s %s' "$(cat "$source_attempt")" "$(sha256sum .media-cutover-170-dedicated.sealed)")" ]]; then
    echo 'The sealed source inventory must pass the final audit before admitting destination writes' >&2
    exit 1
fi
mounted_release=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/www/html"}}{{.Source}}{{end}}{{end}}' "$target_app")
if [[ -n $mounted_release ]]; then
    test "$mounted_release" = "$PWD/releases/$release"
else
    test "$(docker inspect -f '{{.Config.Image}}' "$target_app")" = "ghcr.io/syrianzone/syrianzone:$release"
fi
test "$(curl -fsS --max-time 10 -H 'Cache-Control: no-cache' "https://syrian.zone/healthcheck?release=$release")" = OK

docker exec -i --user www-data "$target_app" php -d display_errors=0 -d log_errors=0 -- "$lock_identity" "$marker_identity" <<'PHP'
<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$media = config('filesystems.disks.r2');
$backup = config('filesystems.disks.r2-backups');
$legacy = config('filesystems.disks.r2-legacy');
if (config('filesystems.media_disk') !== 'r2'
    || $media['bucket'] !== 'syrianzone-media'
    || $media['endpoint'] !== 'https://d69c5af248d8b85a46b531ad9a43f830.r2.cloudflarestorage.com'
    || $media['url'] !== 'https://media.syrian.zone'
    || config('filesystems.legacy_media_disk') !== 'r2-legacy'
    || $legacy['bucket'] !== 'syrianzone-media'
    || $legacy['endpoint'] !== 'https://d9fdae5f330dc2177f98aecf7725ce71.r2.cloudflarestorage.com'
    || $backup['bucket'] !== 'syrianzone-backups'
    || $backup['endpoint'] !== 'https://d9fdae5f330dc2177f98aecf7725ce71.r2.cloudflarestorage.com') {
    fwrite(STDERR, "Media or backup storage is configured for an unexpected bucket or endpoint\n");
    exit(1);
}

$gate = config('filesystems.media_writer_gate');
$lock = is_string($gate) && $gate !== '' ? @fopen($gate.'/writers.lock', 'rb') : false;
if ($lock === false) {
    fwrite(STDERR, "The destination cannot open its writer lock\n");
    exit(1);
}
$lockStat = fstat($lock);
$markerStat = @stat($gate.'/closed');
if ($lockStat === false || $lockStat['dev'].':'.$lockStat['ino'] !== $argv[1]
    || $markerStat === false || $markerStat['dev'].':'.$markerStat['ino'] !== $argv[2]) {
    fwrite(STDERR, "The destination is using an unexpected writer lock or closed marker\n");
    exit(1);
}
if (flock($lock, LOCK_SH | LOCK_NB, $wouldBlock) || $wouldBlock !== 1) {
    fwrite(STDERR, "The destination did not see the host writer lock held\n");
    exit(1);
}
fclose($lock);

$probe = Illuminate\Support\Facades\Http::acceptJson()->timeout(3)->withoutRedirecting()
    ->post('http://127.0.0.1:8080/api/v1/account/avatar');
if ($probe->status() !== 503 || $probe->header('Retry-After') !== '5') {
    fwrite(STDERR, "The destination HTTP writer gate did not respond\n");
    exit(1);
}

try {
    $client = Illuminate\Support\Facades\Storage::disk('r2')->getClient();
    $request = [
        'Bucket' => $media['bucket'],
        'Key' => '_handover-probe/'.bin2hex(random_bytes(16)),
        '@http' => ['timeout' => 5, 'connect_timeout' => 2],
        '@retries' => 0,
    ];
    $upload = $client->createMultipartUpload($request);
    $request['UploadId'] = $upload['UploadId'];
    try {
        $client->uploadPart($request + ['PartNumber' => 1, 'Body' => 'media writer probe']);
    } finally {
        // Ending without completion keeps the probe out of the public object namespace.
        $client->abortMultipartUpload($request);
    }
} catch (Throwable) {
    fwrite(STDERR, "Destination media write probe failed\n");
    exit(1);
}
echo "Destination media write access, backup configuration and closed writer gate verified\n";
PHP
