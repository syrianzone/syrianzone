# Production server files

Source of the files the production VPS runs. Changes under `deploy/production/`
trigger the full Docker deploy path in `.github/workflows/deploy.yml`, which
validates and syncs the `/opt/syrianzone/` files automatically (without slowing
down the Fast Hybrid Release path for code-only commits). `Caddyfile.*` remains
manual because `/opt/caddy/Caddyfile` is shared with other sites on the host.

| File | Installed at | Synced by CI |
|---|---|---|
| `docker-compose.yml` | `/opt/syrianzone/docker-compose.yml` | Yes (validated before swap) |
| `deploy.sh` | `/opt/syrianzone/deploy.sh` (executable) | Yes |
| `deploy-fast.sh` | `/opt/syrianzone/deploy-fast.sh` (executable) | Yes |
| `media-writer-deploy-lock.sh` | `/opt/syrianzone/media-writer-deploy-lock.sh` | Yes |
| `render-override.sh` | `/opt/syrianzone/render-override.sh` (executable) | Yes |
| `Caddyfile.syrian.zone` | the `syrian.zone { … }` block of `/opt/caddy/Caddyfile` | Manual (shared Caddyfile) |

How the blue/green switch works and how to operate it:
[docs/getting-started/deployment.md](../../docs/getting-started/deployment.md).
Why: [docs/adr/0003-zero-downtime-deploys.md](../../docs/adr/0003-zero-downtime-deploys.md).

## Rollback after the dedicated media switch

Once the dedicated writer admits traffic, roll back only to a compatible release.
Finish the [writer handover](media-writer-handover.md) and retire its gate layout
before using this procedure. The handover deployment installs
`media-writer-deploy-lock.sh`. Both deploy scripts use that lock.

Keep the dedicated writer settings. This preflight and `./deploy.sh "$sha"` apply
to full Docker image releases (`ghcr.io/syrianzone/syrianzone:<sha>`). Fast-release
SHAs have no per-SHA image tag; roll back fast releases only to dedicated-compatible
commits using `deploy-fast.sh` as documented in
[docs/getting-started/deployment.md](../../docs/getting-started/deployment.md), which
preserves the dedicated writer settings in `/opt/syrianzone/.env`. Run the preflight
below from the VPS with a full Docker release SHA and an existing test key present
only in the dedicated bucket. It runs the exact image with the production settings in
a one-off container. The host deploy lock covers the preflight and the subsequent
deploy.

```bash
(
set -euo pipefail
cd /opt/syrianzone
test -r ./media-writer-deploy-lock.sh
source ./media-writer-deploy-lock.sh
[[ $sha =~ ^[a-f0-9]{40}$ && -n $probe_key ]]
case "$(cat active-container)" in
  syrianzone-app-blue) idle=green ;;
  syrianzone-app-green) idle=blue ;;
  *) exit 1 ;;
esac
env "IMAGE_TAG_${idle^^}=$sha" docker compose -f docker-compose.yml run --rm --no-deps -T \
  --name syrianzone-media-rollback-check --entrypoint php "app_$idle" \
  -d display_errors=0 -d log_errors=0 -- "$probe_key" <<'PHP'
<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$media = config('filesystems.disks.r2');
$backup = config('filesystems.disks.r2-backups');
if (! method_exists(App\Services\Account\AccountDeletion::class, 'retryPendingAvatarErasures')) {
    fwrite(STDERR, "Rollback image cannot retry incomplete avatar erasures\n");
    exit(1);
}
if (config('filesystems.media_disk') !== 'r2'
    || $media['bucket'] !== 'syrianzone-media'
    || $media['endpoint'] !== 'https://d69c5af248d8b85a46b531ad9a43f830.r2.cloudflarestorage.com'
    || config('filesystems.legacy_media_disk') !== 'r2-legacy'
    || $backup['bucket'] !== 'syrianzone-backups'
    || $backup['endpoint'] !== 'https://d9fdae5f330dc2177f98aecf7725ce71.r2.cloudflarestorage.com') {
    fwrite(STDERR, "Rollback image has incompatible media or backup settings\n");
    exit(1);
}
try {
    Illuminate\Support\Facades\Storage::disk('r2')->getClient()->headObject([
        'Bucket' => $media['bucket'], 'Key' => $argv[1],
    ]);
} catch (Throwable) {
    fwrite(STDERR, "Rollback image could not read the dedicated test object\n");
    exit(1);
}
PHP
./deploy.sh "$sha"
)
```

A source-only release requires separately approved reverse reconciliation of destination
writes and erasures before it can serve traffic.
