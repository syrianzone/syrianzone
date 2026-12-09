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
# Stage 2: Production image — serversideup/php with S6 Overlay v3
# ─────────────────────────────────────────────────────────────────────────────
FROM serversideup/php:8.4-fpm-nginx

# Performance & Stability (PHP-FPM)
ENV PHP_FPM_REQUEST_TERMINATE_TIMEOUT=60s
ENV PHP_FPM_PM_MAX_CHILDREN=50
ENV PHP_FPM_PM=ondemand

# Security hardening against PHP RCE advisories CVE-2026-109618 & CVE-2026-109619
# (https://www.php.net/archive/2026.php#2026-10-21-5)
ENV PHP_MEMORY_LIMIT=-1
ENV PHP_POST_MAX_SIZE=64M
ENV PHP_UPLOAD_MAX_FILE_SIZE=52M
ENV NGINX_CLIENT_MAX_BODY_SIZE=64M

# Performance & Stability (Nginx)
ENV NGINX_FASTCGI_READ_TIMEOUT=65s

# Enable OPcache for production performance
ENV PHP_OPCACHE_ENABLE=1

HEALTHCHECK --interval=1m --timeout=10s --retries=3 \
    CMD curl -f http://localhost:8080/healthcheck || exit 1

USER root

# Enforce PHP advisory mitigations at PHP INI and FPM pool levels (cannot be
# overridden at runtime via ini_set() or .env PHP_MEMORY_LIMIT):
# - CVE-2026-109618: php_admin_value[memory_limit] = -1 removes the controllable
#   PHP memory limit bailout path; container mem_limit (4g) acts as cgroup boundary.
# - CVE-2026-109619: session.upload_progress.enabled = 0 disables upload progress
#   session state initialization before request parsing.
RUN printf "; CVE-2026-109618 & CVE-2026-109619 mitigations\nmemory_limit = -1\nsession.upload_progress.enabled = 0\n" \
        > /usr/local/etc/php/conf.d/zz-security-mitigations.ini \
    && printf "\n; CVE-2026-109618 & CVE-2026-109619 mitigations\nphp_admin_value[memory_limit] = -1\nphp_admin_flag[session.upload_progress.enabled] = off\n" \
        >> /usr/local/etc/php-fpm.d/docker-php-serversideup-pool.conf

# mariadb-client: spatie/laravel-backup shells out to mysqldump; without it the
# scheduled db backups fail silently. Debian ships no Oracle mysql-client; the
# mariadb dump works against MySQL 8 (hence no --set-gtid-purged in config/database.php).
RUN apt-get update && apt-get install -y --no-install-recommends \
        curl \
        mariadb-client \
    && rm -rf /var/lib/apt/lists/*

# gd: PlaceImageService encodes uploaded photos to webp; the base image ships without it.
# exif: without it intervention/image cannot read the orientation tag, so phone
# portrait photos come out rotated (it degrades silently, no error).
RUN install-php-extensions intl gd exif

# Node.js runs the Inertia SSR render server (docker/s6/inertia-ssr-run). The
# base image ships no Node. It is only used when INERTIA_SSR_ENABLED=true; with
# it off the app serves the server-rendered PHP meta instead and this is idle.
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# S6 Overlay service definitions & Nginx server-opts (rarely change; kept above
# application code so their layers stay cached across deploys).
# S6 Overlay v3.2.3.2 moved the "user" bundle from /etc/s6-overlay/s6-rc.d to
# /etc/s6-overlay/user-bundles.d; the fallback keeps older base images working.
RUN set -e; \
    S6_USER_BUNDLE=/etc/s6-overlay/user-bundles.d/user; \
    [ -d "$S6_USER_BUNDLE/contents.d" ] || S6_USER_BUNDLE=/etc/s6-overlay/s6-rc.d/user; \
    for svc in queue-worker laravel-scheduler reverb-server post-boot inertia-ssr; do \
        mkdir -p "/etc/s6-overlay/s6-rc.d/${svc}/dependencies.d"; \
        echo "longrun" > "/etc/s6-overlay/s6-rc.d/${svc}/type"; \
        touch "${S6_USER_BUNDLE}/contents.d/${svc}"; \
    done

COPY --chmod=755 docker/10-startup.sh /etc/entrypoint.d/10-startup.sh
# server-opts.d: location blocks injected INSIDE the server {} block
COPY docker/server-opts.d/app-websocket.conf /etc/nginx/server-opts.d/app-websocket.conf
COPY docker/server-opts.d/assets-compression.conf /etc/nginx/server-opts.d/assets-compression.conf
COPY --chmod=755 docker/s6/queue-worker-run /etc/s6-overlay/s6-rc.d/queue-worker/run
COPY --chmod=755 docker/s6/laravel-scheduler-run /etc/s6-overlay/s6-rc.d/laravel-scheduler/run
COPY --chmod=755 docker/s6/reverb-server-run /etc/s6-overlay/s6-rc.d/reverb-server/run
COPY --chmod=755 docker/s6/post-boot-run /etc/s6-overlay/s6-rc.d/post-boot/run
# Inertia SSR render server. Runs by default (SSR is on); idles only when
# INERTIA_SSR_ENABLED=false (see the run script).
COPY --chmod=755 docker/s6/inertia-ssr-run /etc/s6-overlay/s6-rc.d/inertia-ssr/run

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

RUN composer dump-autoload --no-dev --optimize --no-scripts \
    && chown -R www-data:www-data storage bootstrap/cache vendor/composer \
    && chmod -R 775 storage bootstrap/cache

# Ties backend Sentry events to the deployed image. Placed last so a new commit
# SHA never invalidates the OS, PHP, Node, vendor, or node_modules layers above.
ARG GIT_SHA=dev
ENV SENTRY_RELEASE=${GIT_SHA}

USER www-data

EXPOSE 8080 6001
