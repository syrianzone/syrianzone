# ─────────────────────────────────────────────────────────────────────────────
# Stage 1: Build Vite/React assets using Bun
# ─────────────────────────────────────────────────────────────────────────────
FROM oven/bun:alpine AS frontend-builder
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile
COPY . .
# client-visible sentry config baked into the bundle; empty locally = sdk no-op
ARG VITE_SENTRY_DSN
ARG VITE_SENTRY_TRACES_SAMPLE_RATE
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ARG GIT_SHA=dev
ENV VITE_SENTRY_DSN=${VITE_SENTRY_DSN} VITE_SENTRY_RELEASE=${GIT_SHA} \
    VITE_SENTRY_TRACES_SAMPLE_RATE=${VITE_SENTRY_TRACES_SAMPLE_RATE} \
    SENTRY_ORG=${SENTRY_ORG} SENTRY_PROJECT=${SENTRY_PROJECT}
# the upload token must never land in a layer (public image): secret mount, ci-only
RUN --mount=type=secret,id=sentry_auth_token \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" bun run build \
    && bun scripts/precompress-assets.mjs

# ─────────────────────────────────────────────────────────────────────────────
# Stage 1b: Production node_modules for the SSR runtime
# The SSR bundle externalizes its dependencies (react, react-dom, @inertiajs/react,
# the @radix-ui/* primitives, leaflet, maplibre-gl, recharts, ...) and imports
# them from node_modules at render time, so they must ship with the app. Only the
# inertia-ssr service uses them; with SSR off they sit unused.
# ─────────────────────────────────────────────────────────────────────────────
FROM oven/bun:alpine AS ssr-deps
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --production

# ─────────────────────────────────────────────────────────────────────────────
# Stage 2: Production image — pre-baked PHP 8.4 + Nginx + Node 22 + S6 base
# Built by .github/workflows/base-image.yml from Dockerfile.base.
# ─────────────────────────────────────────────────────────────────────────────
FROM ghcr.io/syrianzone/syrianzone:base-php8.4-node22

USER root

# Keep PHP-FPM dynamic pool & OPcache tuning in Dockerfile too so deploys pick
# them up immediately without waiting for a weekly base-image rebuild.
ENV PHP_FPM_PM=dynamic \
    PHP_FPM_PM_START_SERVERS=8 \
    PHP_FPM_PM_MIN_SPARE_SERVERS=4 \
    PHP_FPM_PM_MAX_SPARE_SERVERS=16

# Copy lightweight startup/service scripts here too so edits to docker/ take
# effect immediately on the next deploy without waiting for base-image.yml.
COPY docker/php/zz-opcache-prod.ini /usr/local/etc/php/conf.d/zz-opcache-prod.ini
COPY --chmod=755 docker/10-startup.sh /etc/entrypoint.d/10-startup.sh
COPY docker/server-opts.d/app-websocket.conf /etc/nginx/server-opts.d/app-websocket.conf
COPY docker/server-opts.d/assets-compression.conf /etc/nginx/server-opts.d/assets-compression.conf
COPY --chmod=755 docker/s6/queue-worker-run /etc/s6-overlay/s6-rc.d/queue-worker/run
COPY --chmod=755 docker/s6/laravel-scheduler-run /etc/s6-overlay/s6-rc.d/laravel-scheduler/run
COPY --chmod=755 docker/s6/reverb-server-run /etc/s6-overlay/s6-rc.d/reverb-server/run
COPY --chmod=755 docker/s6/post-boot-run /etc/s6-overlay/s6-rc.d/post-boot/run
COPY --chmod=755 docker/s6/inertia-ssr-run /etc/s6-overlay/s6-rc.d/inertia-ssr/run
COPY docker/s6/ssr-cluster.mjs /etc/s6-overlay/s6-rc.d/inertia-ssr/ssr-cluster.mjs

WORKDIR /var/www/html

# Install PHP and SSR Node dependencies BEFORE copying application code so the
# ~150MB vendor/ and ~304MB node_modules/ layers stay cached whenever lockfiles
# do not change.
COPY composer.json composer.lock ./
RUN --mount=type=cache,target=/tmp/composer-cache \
    COMPOSER_CACHE_DIR=/tmp/composer-cache \
    composer install --no-dev --no-interaction --prefer-dist --no-scripts --no-autoloader --ignore-platform-req=ext-iconv

# The SSR bundle's externalized runtime dependencies (react, radix, leaflet, ...).
COPY --from=ssr-deps --chown=www-data:www-data /app/node_modules ./node_modules

# Application source & compiled frontend/SSR bundles (the only layers that
# change on a typical code-only deploy).
COPY --chown=www-data:www-data . .
COPY --from=frontend-builder --chown=www-data:www-data /app/public/build ./public/build
# SSR render bundle, produced by `bun run build` (vite build --ssr). Read by the
# inertia-ssr service when SSR is enabled. See docs/guidelines/seo.md.
COPY --from=frontend-builder --chown=www-data:www-data /app/bootstrap/ssr ./bootstrap/ssr

RUN composer dump-autoload --no-dev --optimize --classmap-authoritative --no-scripts \
    && chown -R www-data:www-data storage bootstrap/cache vendor/composer \
    && chmod -R 775 storage bootstrap/cache

# Ties backend Sentry events to the deployed image. Placed last so a new commit
# SHA never invalidates the OS, PHP, Node, vendor, or node_modules layers above.
ARG GIT_SHA=dev
ENV SENTRY_RELEASE=${GIT_SHA}

USER www-data

EXPOSE 8080 6001
