# Deployment

Production is a Docker Compose stack on the VPS behind the shared Caddy at
`/opt/caddy` and Cloudflare. Every push to `main` (ignoring `mobile/**` and
`.github/workflows/ios.yml`) deploys automatically through
[`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml):

    push to main
      -> gate-check:
           - skip_tests=true if this exact git tree already passed tests.yml on a PR
           - deploy_mode=fast (code-only diff since last green deploy)
             OR deploy_mode=docker (Dockerfile*, docker/**, deploy/production/**,
             composer.json/lock, package.json, bun.lock, or workflow_dispatch force_docker=true)
      -> parallel:
           - run the gate (tests.yml: frontend gate || 3-shard PHP gate), unless PR-verified
           - build:
               fast   -> build-fast (Vite client + SSR + Brotli-9/Gzip-9 precompression)
               docker -> Buildx builds Dockerfile from base-php8.4-node22 -> ghcr.io:<sha>
      -> VPS blue/green switch:
           fast   -> rsync --link-dest to /opt/syrianzone/releases/<sha>.tmp + deploy-fast.sh <sha>
           docker -> sync deploy/production/* + ensure valkey up + deploy.sh <sha>
      -> start the release in the idle colour (blue/green), wait until /healthcheck passes
      -> wait 3s for Caddy probe, drain old colour, background stop/prune
      -> purge Cloudflare edge cache (if CLOUDFLARE_API_TOKEN is set)

Deploys have no downtime: the running container keeps serving until the new
one passes its healthcheck, and Caddy only routes to a healthy one.

Typical end-to-end wall-clock time is ~1m 05s on PR merges (~1m 25s on direct
pushes) via the fast hybrid path, and ~2m 30s on full Docker builds.

## Hybrid deploy paths

### 1. Fast hybrid release (`deploy-fast.sh`)

Used automatically for code-only pushes to `main` so deploys skip Docker image
build/push/pull while still booting a fresh blue/green container:

1. `build-fast` compiles Vite client + SSR bundles and precompresses assets with
   Brotli-9/Gzip-9 (`scripts/precompress-assets.mjs`), uploading a `.tar.zst`
   artifact in parallel with tests.
2. `deploy-fast` delta-syncs the repository + built assets via `rsync --link-dest`
   against the newest release directory into `/opt/syrianzone/releases/<sha>.tmp/`.
3. `deploy-fast.sh <sha>` hard-links `vendor/` from `/opt/syrianzone/deps/<BASE_DOCKER_TAG>/`
   (`cp -al`, ~0.1s, zero extra disk), keeps `vendor/composer/` as a real copy so
   autoloader refreshes never mutate the shared deps tree, bind-mounts
   `node_modules` read-only, atomically renames `<sha>.tmp` → `<sha>`, and
   regenerates `/opt/syrianzone/docker-compose.override.yml` via `render-override.sh`.
4. Docker Compose force-recreates the **idle** colour (`app_blue` or `app_green`)
   with `RELEASE_FAST=1`. On boot `docker/10-startup.sh` runs
   `composer dump-autoload --no-dev --optimize --classmap-authoritative --no-scripts`
   before migrations and Laravel caching, so PHP-FPM, OPcache, Inertia SSR,
   Reverb, queue worker, and scheduler all start cleanly against the new release
   with zero mixed-release or OPcache symlink risk.
5. The 3 newest releases (plus any referenced by blue/green) are kept on disk;
   older release directories are pruned in the background.

### 2. Full Docker release (`deploy.sh`)

Triggered automatically whenever `Dockerfile`, `Dockerfile.base`, `.dockerignore`,
`docker/**`, `composer.json`, `composer.lock`, `package.json`, `bun.lock`, or
`deploy/production/**` changed since the last successful deploy — or manually via
`workflow_dispatch` with `force_docker=true`:

1. Syncs `deploy/production/{docker-compose.yml,deploy.sh,deploy-fast.sh,render-override.sh}`
   to `/opt/syrianzone/` after validating the staged Compose file with
   `docker compose config -q`, and ensures `valkey` is running without recreating
   `db` or the active app container.
2. `deploy.sh <sha>` clears any fast-release override for the idle colour, updates
   `BASE_DOCKER_TAG=<sha>`, pulls and boots `ghcr.io/syrianzone/syrianzone:<sha>`,
   switches Caddy traffic, and in the background extracts `vendor/` and
   `node_modules/` into `/opt/syrianzone/deps/<sha>/` for future fast releases.

## The image

Production builds on a pre-baked runtime base image
(`ghcr.io/syrianzone/syrianzone:base-php8.4-node22`, built from
[`Dockerfile.base`](../../Dockerfile.base) by
[`.github/workflows/base-image.yml`](../../.github/workflows/base-image.yml)
when `Dockerfile.base` or `docker/**` changes, plus weekly for OS/PHP patches).

Multi-stage application image (see [`Dockerfile`](../../Dockerfile)):

1. **Stage 1 (`frontend-builder`)**: Bun builds the client and SSR Vite bundles (`bun run build`) and precompresses every `.js`, `.css`, and `.svg` asset ≥ 1 KB under `public/build/assets` with Brotli quality 9 (`.br`) and Gzip level 9 (`.gz`) in parallel via `scripts/precompress-assets.mjs`.
2. **Stage 1b (`ssr-deps`)**: installs `--production` `node_modules` for the externalized dependencies imported by the SSR bundle (`bootstrap/ssr`).
3. **Stage 2 (`ghcr.io/syrianzone/syrianzone:base-php8.4-node22`)**: PHP 8.4 FPM (`pm=dynamic`, `start_servers=8`, `min_spare=4`, `max_spare=16`, `max_children=50`) + OPcache with `validate_timestamps=0` and tracing JIT (`docker/php/zz-opcache-prod.ini`) + Nginx + Node.js 22 with s6-overlay longruns for:
   - `queue-worker`
   - `laravel-scheduler`
   - `reverb-server` (websockets, proxied at `/app/`)
   - `inertia-ssr` (`docker/s6/inertia-ssr-run` → `docker/s6/ssr-cluster.mjs`, a multi-worker Node.js SSR cluster defaulting to `min(4, cpus)` workers, overridable with `INERTIA_SSR_WORKERS`; active by default and idles only when `INERTIA_SSR_ENABLED=false`)
   - `post-boot` (`docker/s6/post-boot-run`, runs idempotent syncs once per container while the site serves: R2 asset moves, Guess Who seed, HalaSyria hotel sync, promises research import, share-card renderer check).

`Dockerfile` also copies `docker/php/zz-opcache-prod.ini`, `docker/10-startup.sh`,
`docker/server-opts.d/*`, and `docker/s6/*` directly so runtime tweaks take effect
on the next deploy without waiting for the weekly base-image rebuild.

On boot `docker/10-startup.sh` refreshes Composer's authoritative classmap when
`RELEASE_FAST=1`, runs `migrate --force` (fatal on failure by design), seeds
first-run bundled datasets once, links storage, and runs `php artisan optimize`;
Nginx and PHP-FPM start only after it, so keep it to what a request needs.

### Precompressed static assets

`docker/server-opts.d/assets-compression.conf` is injected into the Nginx `server {}` block and serves the build-time `.br` (Brotli-9) and `.gz` (`gzip_static on`, Gzip-9) files from `public/build/assets/` with zero runtime CPU, `Cache-Control: public, max-age=31536000, immutable`, and `Vary: Accept-Encoding`. It also attaches 1-year `immutable` caching to `/fonts/`, `/quran-data/`, `/flag-replacer/`, `/syid-assets/`, and `/icons/`, and `max-age=86400, stale-while-revalidate=604800` to `/assets/` and `/data/`. Works both behind Cloudflare and direct-to-origin. See [architecture/performance.md](../architecture/performance.md).

### PHP CVE mitigations

`Dockerfile` hardens PHP INI (`/usr/local/etc/php/conf.d/zz-security-mitigations.ini`) and the PHP-FPM pool (`docker-php-serversideup-pool.conf`) using `php_admin_value`/`php_admin_flag` so runtime `ini_set()` or `.env` cannot override them:

- **CVE-2026-109618**: `memory_limit = -1` removes the controllable PHP memory-limit bailout path; the container's cgroup `mem_limit` (`4g`) acts as the hard memory boundary.
- **CVE-2026-109619**: `session.upload_progress.enabled = 0` (`off`) disables upload-progress session state initialization before request parsing.
- Request body caps are bounded at `PHP_UPLOAD_MAX_FILE_SIZE=52M`, `PHP_POST_MAX_SIZE=64M`, and `NGINX_CLIENT_MAX_BODY_SIZE=64M`.

## Server layout

    /opt/syrianzone/
    ├── docker-compose.yml           # app_blue + app_green + db (mysql:8.4) + valkey (valkey:8-alpine)
    ├── docker-compose.override.yml  # auto-generated by render-override.sh for fast-release bind mounts
    ├── .env                         # production env (IMAGE_TAG_*, FAST_RELEASE_*, BASE_DOCKER_TAG); secrets mirrored in 1Password "Syrian Zone VPS"
    ├── deploy.sh                    # full Docker blue/green swap + deps extraction + prune
    ├── deploy-fast.sh               # fast hybrid blue/green swap using /opt/syrianzone/releases/<sha>
    ├── render-override.sh           # renders docker-compose.override.yml from FAST_RELEASE_* & BASE_DOCKER_TAG
    ├── active-container             # name of the serving container (syrianzone-app-blue|green)
    ├── releases/<sha>/              # last 3 fast-release code trees (hard-linked via rsync --link-dest)
    ├── deps/<base-sha>/             # extracted vendor/ and node_modules/ from the active base image
    └── backups/                     # spatie/laravel-backup local zips (also copied to r2)

`deploy/production/{docker-compose.yml,deploy.sh,deploy-fast.sh,render-override.sh}`
are synced automatically to `/opt/syrianzone/` on full Docker deploys (changes to
`deploy/production/**` automatically select the Docker deploy mode). Only the
`syrian.zone` block of `/opt/caddy/Caddyfile` is updated manually on the server.

## Zero-downtime switch

Two app containers exist, `syrianzone-app-blue` and `syrianzone-app-green`;
normally one runs. `deploy.sh` (or `deploy-fast.sh`) starts the release in the
stopped colour and waits for its healthcheck (migrations run there while the old
colour keeps serving; `start_interval: 1s`). After a 3-second wait so Caddy's
2-second active health check registers the new container, it creates
`storage/framework/draining` in the old container, which makes its `/healthcheck`
answer 503 so Caddy (`lb_policy first`, `lb_try_duration 30s`) moves traffic to
the new one. Draining (8s), stopping the old container, and pruning old
images/releases run in the background with an `active-container` guard. If the
new container never becomes healthy it is stopped and the old one keeps serving.

Because old and new code run against the same database and Valkey instance for a
few seconds, migrations must be backward-compatible for one release (add columns,
backfill, drop in a later release). Sessions, cache, and queues are backed by
**Valkey** (`syrianzone-valkey`, `valkey/valkey:8-alpine`, 256 MB `volatile-lru`
with AOF persistence on the internal Compose network), so both colours share
them cleanly.

To run an artisan command in production:

    docker exec "$(cat /opt/syrianzone/active-container)" php artisan <command>

## Rollback

    # Roll back to an older Docker image SHA:
    ssh root@<vps> /opt/syrianzone/deploy.sh <previous-sha>

    # Or re-activate one of the last 3 cached fast releases on disk:
    ssh root@<vps> /opt/syrianzone/deploy-fast.sh <previous-sha>

A rollback is an ordinary deploy of an older release, so it is also
zero-downtime. `deploy.log` holds the SHA history and the colour/mode each
release went to. Migrations are not rolled back: keep them backward-compatible
for one release.

## Operating the blue/green pair

Which container is serving, and which image/release each colour holds:

    cat /opt/syrianzone/active-container
    docker ps -a --format '{{.Names}} {{.Image}} {{.Status}}' | grep syrianzone-app
    grep -E '^(IMAGE_TAG|FAST_RELEASE|BASE_DOCKER_TAG)_?' /opt/syrianzone/.env

The stopped colour shows `Exited (137)`: s6 takes longer than Docker's 10 s
stop timeout, so the container is killed after the drain. That is expected;
the drain has already moved its traffic.

What a deploy printed, and the boot of the serving container (startup, then
the `post-boot:` lines from `docker/s6/post-boot-run`):

    tail /opt/syrianzone/deploy.log
    docker logs --timestamps "$(cat /opt/syrianzone/active-container)" | grep -E 'startup|post-boot|ready'

If a deploy fails, `deploy.sh` / `deploy-fast.sh` prints the last 80 log lines
of the new colour and leaves the old one serving; fix the release and push again.

Caddy logs failed health checks for the stopped colour's name (it does not
resolve while the container is stopped). They are noise, not an outage.

Changing the compose file or deploy scripts: edit `deploy/production/` and push
to `main` (which triggers the Docker deploy path and syncs them automatically).
Changing the Caddy block: edit `deploy/production/Caddyfile`, replace the
`syrian.zone { … }` block in `/opt/caddy/Caddyfile` (the file serves other sites
too), then:

    docker exec caddy-caddy-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
    docker exec caddy-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile

A reload is atomic: an invalid file is rejected and the running config stays.

What the switch relies on, so it is not removed by accident: the
`/healthcheck` route and its `storage/framework/draining` branch
(`routes/web.php`, `tests/Feature/HealthcheckTest.php`), nginx starting only
after `docker/10-startup.sh`, shared backing state in Valkey + MySQL, and
keeping `OPcache` `validate_timestamps=0` safe by always booting a fresh
container per release. The decision and its trade-offs:
[ADR-0003](../adr/0003-zero-downtime-deploys.md).

## Backups

`backup:run --only-db` runs every 6h via the scheduler, writing to
`/opt/syrianzone/backups` and to the private `syrianzone-backups` R2 bucket.
Manual dump: `docker exec "$(cat /opt/syrianzone/active-container)" php artisan backup:run --only-db`.

## CI credentials & edge purge

Repo secrets: `VPS_HOST`, `VPS_SSH_KEY`, `VPS_HOST_FINGERPRINT` (ecdsa),
`SENTRY_AUTH_TOKEN`, `CLOUDFLARE_API_TOKEN` (scoped to `Zone → Cache Purge` on
`syrian.zone`), `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`,
`X_ACCESS_TOKEN_SECRET`, `WEB_PUSH_PUBLIC_KEY` and `WEB_PUSH_PRIVATE_KEY`
([modules/pwa.md](../modules/pwa.md#the-key-pair)). Repo variables: `CLOUDFLARE_ZONE_ID`, `VITE_SENTRY_DSN`,
`VITE_SENTRY_TRACES_SAMPLE_RATE`, `SENTRY_ORG`, `SENTRY_PROJECT`,
`X_TIERLIST_ENABLED`, and `X_EXPECTED_USER_ID`. GHCR push uses the workflow's
`GITHUB_TOKEN`; no other build credentials.

After each production switch (both Docker and fast hybrid), `deploy.yml` calls
Cloudflare's `/purge_cache` API (`purge_everything: true`) when
`CLOUDFLARE_API_TOKEN` is configured so edge-cached HTML never references
previous Vite chunk hashes. The purge step is advisory so a transient Cloudflare
error (or a `pending` zone during DNS migration) does not fail an already-live
deploy. See [runbooks/cloudflare-and-r2.md](../runbooks/cloudflare-and-r2.md).

Optional, only in `/opt/syrianzone/.env`: `JARD_KEY`, the key of Jard's feed for
the news map ([modules/news-map.md](../modules/news-map.md)). Without it the page
reads the official channels alone.

## Tierlist announcements on X

Production samples the `best-ministers` ranking every five minutes. It records
the first snapshot silently, then queues one Arabic post after a changed order
stays stable for fifteen minutes. Posting remains off unless
`X_TIERLIST_ENABLED=true`.

Store `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, and
`X_ACCESS_TOKEN_SECRET` as GitHub repository secrets. Store
`X_EXPECTED_USER_ID` and `X_TIERLIST_ENABLED` as repository variables. The
deployment workflow mirrors the managed values into `/opt/syrianzone/.env` before
starting the new image. It replaces the managed X values atomically, forces the
file to owner-only mode, and treats a missing enable variable as `false`.
Removing a credential clears its production value and leaves the automation
inert. Keep a recovery copy in the matching 1Password item.

When all credentials are present, each production deployment runs
`tierlist:x-status` in the new image before it replaces the live container. The
check is advisory: a failure emits a GitHub warning and deployment continues.
An enabled deployment also runs the detector once after the swap. A successful
deployment therefore proves neither X authentication nor public delivery.

The access token must belong to `@SyrianZone`, and the developer app must have
read and write permission. Before every post, the application asks X which user
owns the token and compares that ID with `X_EXPECTED_USER_ID`. A delegate's
personal token therefore fails closed instead of posting from the wrong account.
The defaults allow no more than one new announcement activity per twelve hours and two
prepared or delivered announcements per day. Override them with
`X_TIERLIST_MIN_POST_INTERVAL_MINUTES` and
`X_TIERLIST_DAILY_POST_LIMIT` only after reviewing expected API spend.

Check the configured account without publishing or changing automation state:

    docker exec "$(cat /opt/syrianzone/active-container)" php artisan tierlist:x-status

The `answers ops` workflow also exposes this check through `action=x-status`.
Failures print a fixed local summary and the numeric HTTP status when known.
They never print X response bodies, authorization headers, or credential values.
A 401 identifies authentication rejection; it doesn't prove which credential
or app setting caused it. `answers:card-status` shows recorded answer outcomes.

To run detection immediately:

    docker exec "$(cat /opt/syrianzone/active-container)" php artisan tierlist:detect-rank-changes

This command writes automation state and can queue a public post. Only a new
installation's first enabled run records a silent baseline. Delivery outcomes live in
`tierlist_social_posts`. The scheduler relays any pending outbox row on every
run, so a process stop between preparation and queueing does not lose it. A
`needs_review` row means X may have accepted a request before the connection
ended or returned an ambiguous response. Check the account before any manual
retry.

The `answers card` workflow runs every six hours and reads new answers from
`answers.syrian.zone`. Pagination stops at the reported count or an empty page;
an unexpected HTTP error still fails the run. Run its regression tests with
`node --test scripts/answers-card/render.test.mjs`. Repairing discovery doesn't
repair X authentication, and existing failed answer rows still require review
before release.
