#!/bin/sh
set -e

# Runs before nginx and PHP-FPM start, so the container serves nothing until
# this finishes. Keep it to what a request needs; idempotent syncs that can
# run while the site is already serving live in docker/s6/post-boot-run.

echo "🚀 Running production startup tasks..."

# In fast-release mode, app code is mounted over the runtime image with a
# hard-linked vendor/ tree; refresh the optimized classmap for any new PHP classes.
if [ "${RELEASE_FAST:-0}" = "1" ]; then
  echo "🧩 Refreshing Composer autoloader for fast release..."
  composer dump-autoload --working-dir=/var/www/html --no-dev --optimize --classmap-authoritative --no-scripts
fi

# A failed migration must kill the boot (set -e): the container stays
# unhealthy, compose up --wait fails, and deploy.sh keeps the previous
# container serving instead of switching to a half-migrated one.
echo "🔄 Running database migrations..."
php /var/www/html/artisan migrate --force

# First rows of bundled datasets, once in the life of an installation (a no-op
# on every later boot, and when the tables already have rows). Combined into one
# artisan invocation to avoid extra PHP CLI boots before the container serves.
echo "📦 Seeding bundled datasets if never seeded..."
php /var/www/html/artisan datasets:seed-once crossings abroad sites jobs news || echo "⚠️ Bundled datasets first seed failed; it is retried on the next boot."

# Docker layers don't preserve symlinks.
php /var/www/html/artisan storage:link || true

# Staging demo data. Runs after storage:link so seeded image paths resolve.
# StagingSeeder refuses to run when APP_ENV=production, so the guard here is the
# second of two; a failure must not brick the boot, hence the || echo.
if [ "${APP_ENV}" = "staging" ]; then
  echo "🧪 Seeding staging demo data..."
  php /var/www/html/artisan db:seed --class=StagingSeeder --force || echo "⚠️ Staging seeding failed."
fi

echo "⚡ Optimizing Laravel application..."
php /var/www/html/artisan optimize
