#!/usr/bin/env bash
# The harness driver. One subcommand per workflow step, so a red step names what broke. Built for the ubuntu-latest
# runner (4 vCPU); never run it on a workstation without reading README.md first.
set -euo pipefail

BENCH=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$BENCH/../.." && pwd)
RESULTS=${RESULTS:-$BENCH/results}
# Env files with the throwaway APP_KEY stay out of the uploaded artifact.
STATE=${STATE:-${RUNNER_TEMP:-/tmp}/sz-bench}
mkdir -p "$RESULTS/php" "$RESULTS/rust" "$STATE"

# CPU layout on 4 vCPUs: the app under test 0-1, MySQL 2, k6 and the sampler 3. The same for both targets.
APP_CPUS=0-1
DB_CPUS=2
GEN_CPUS=3
APP_MEM=4g # the production mem_limit of the app container
DB_MEM=2g  # the production mem_limit of MySQL
NET=sz-bench
SUBNET=172.30.0.0/16 # inside 172.16.0.0/12, which both apps trust as a proxy range
MYSQL_IMAGE=mysql:8.4
RUST_RUNTIME_IMAGE=ubuntu:24.04 # the glibc of the ubuntu-latest runner that builds the binary
PHP_IMAGE=sz-php:bench
RUST_BIN=rust/target/release/syrianzone
DB_ROOT_PW=bench-root
DB_USER=sz
DB_PW=bench
RUST_DB_POOL=${RUST_DB_POOL:-20}
SPIKE_BASE=${SPIKE_BASE:-50}
COOLDOWN=15
K6_VERSION=v2.3.0
K6_SHA256=39c3117b6af817592dcd0ce4242105c0a7af10948c2a425306f0be8f7a8a8ab1
K6=$STATE/k6/k6
# The host of APP_URL. Every request carries it as its Host header, for both targets: in production mode Laravel Rust
# answers 400 to any other host (TrustHosts), and production traffic arrives with the site's own host anyway.
APP_HOST=bench.test
export BENCH_HOST=$APP_HOST # benchlib.py reads it

die() { echo "::error::$*" >&2; exit 1; }
log() { echo "== $*"; }
fact() { echo "$1=$2" >> "$RESULTS/env.txt"; }
running() { [[ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" == true ]]; }
ip_of() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$1"; }
base_url() { if [[ $1 == php ]]; then echo "http://$(ip_of sz-php):8080"; else echo "http://$(ip_of sz-rust):8000"; fi; }
mysql_root() { docker exec -i -e MYSQL_PWD="$DB_ROOT_PW" sz-mysql mysql -uroot "$@"; }

save_logs() {
  mkdir -p "$RESULTS/$1/logs"
  docker logs "sz-$1" > "$RESULTS/$1/logs/$(date +%H%M%S)-sz-$1.log" 2>&1 || true
}

app_key() {
  [[ -s "$STATE/app_key" ]] || echo "base64:$(openssl rand -base64 32)" > "$STATE/app_key"
  cat "$STATE/app_key"
}

# A subcommand that fails half way (prepare, parity, post-processing) must still leave the container logs in the
# artifact, and must not leave an app container on the app cores for the next step.
on_exit() {
  local status=$? t
  if ((status != 0)); then
    for t in php rust; do
      if docker inspect "sz-$t" > /dev/null 2>&1; then cmd_down "$t"; fi
    done
  fi
  exit "$status"
}
trap on_exit EXIT

# ***** targets and runner *****

cmd_targets() {
  local php='' rust=''
  read -r php rust < <(python3 -c '
import json, sys
cfg = json.load(open(sys.argv[1]))
want = [t.strip() for t in sys.argv[2].split(",") if t.strip()] or [t for t in ("php", "rust") if cfg.get(t)]
print(str("php" in want).lower(), str("rust" in want).lower())' "$BENCH/targets.json" "${INPUT_TARGETS:-}") || true
  [[ $php =~ ^(true|false)$ && $rust =~ ^(true|false)$ ]] || die "cannot read rust/bench/targets.json"
  local rust_load=false
  if [[ $rust == true && -f "$BENCH/RUST_READY" ]]; then rust_load=true; fi
  [[ $php == true ]] || cmd_skip php "not in the targets of this run"
  if [[ $rust == false ]]; then
    cmd_skip rust "not in the targets of this run"
  elif [[ $rust_load == false ]]; then
    cmd_skip rust "rust/bench/RUST_READY is absent: the port does not serve the real routes yet, so it is not load tested. The release build, the migrations, the schema diff and the data copy still run as a check of the port."
  fi
  echo "php=$php rust=$rust rust_load=$rust_load"
  printf 'php=%s\nrust=%s\nrust_load=%s\n' "$php" "$rust" "$rust_load" >> "${GITHUB_OUTPUT:-/dev/null}"
}

cmd_skip() {
  local t=$1; shift
  echo "$*" > "$RESULTS/$t/skipped.txt"
  echo "::notice::$t target skipped: $*"
}

cmd_install_k6() {
  local dir tgz="$STATE/k6.tgz"
  dir=$(dirname "$K6")
  mkdir -p "$dir"
  curl -fsSL --retry 3 -o "$tgz" "https://github.com/grafana/k6/releases/download/$K6_VERSION/k6-$K6_VERSION-linux-amd64.tar.gz"
  echo "$K6_SHA256  $tgz" | sha256sum -c - || die "the k6 download does not match its pinned sha256"
  tar -xzf "$tgz" -C "$dir" --strip-components=1 "k6-$K6_VERSION-linux-amd64/k6"
  echo "$dir" >> "${GITHUB_PATH:-/dev/null}"
  "$K6" version
}

cmd_env() {
  local cores; cores=$(nproc)
  (( cores >= 4 )) || die "the runner has $cores CPUs; the CPU layout needs 4 (app 0-1, MySQL 2, k6 3)"
  [[ -x $K6 ]] || die "k6 is not installed at $K6: the install-k6 step failed"
  : > "$RESULTS/env.txt"
  fact run_label "$(head -n 1 "$BENCH/RUN" 2>/dev/null || echo unlabeled)"
  fact commit "${HEAD_SHA:-$(git -C "$REPO" rev-parse HEAD)}"
  fact cpu_model "$(lscpu | sed -n 's/^Model name: *//p' | head -n 1)"
  fact cores "$cores"
  fact kernel "$(uname -r)"
  fact docker_version "$(docker version -f '{{.Server.Version}}')"
  fact k6_version "$("$K6" version | head -n 1)"
  fact app_cpuset "$APP_CPUS (docker --cpuset-cpus, both targets)"
  fact mysql_cpuset "$DB_CPUS"
  fact generator_cpuset "$GEN_CPUS (taskset, k6 and the sampler)"
  fact app_memory "$APP_MEM"
  fact mysql_memory "$DB_MEM, innodb-buffer-pool-size=1G"
  fact php_fpm "ondemand, 50 children, opcache on (production Dockerfile)"
  fact rust_db_pool "DB_MAX_CONNECTIONS=$RUST_DB_POOL"
  fact drivers "session database, cache database, queue database, for both targets"
  fact host_header "$APP_HOST (the host of APP_URL, sent with every request to both targets)"
  cat "$RESULTS/env.txt"
}

# ***** mysql *****

cmd_mysql_up() {
  docker network inspect "$NET" > /dev/null 2>&1 || docker network create --subnet "$SUBNET" "$NET" > /dev/null
  docker run -d --name sz-mysql --network "$NET" --cpuset-cpus "$DB_CPUS" --memory "$DB_MEM" --memory-swap "$DB_MEM" \
    -e MYSQL_ROOT_PASSWORD="$DB_ROOT_PW" -e MYSQL_DATABASE=sz_php -e MYSQL_USER="$DB_USER" -e MYSQL_PASSWORD="$DB_PW" \
    "$MYSQL_IMAGE" --innodb-buffer-pool-size=1G > /dev/null
  # TCP, not the socket: the image's init server listens on the socket only, so a TCP answer means the real server is up.
  local i
  for i in $(seq 1 180); do
    mysql_root -h127.0.0.1 -e 'SELECT 1' > /dev/null 2>&1 && break
    running sz-mysql || { docker logs sz-mysql 2>&1 | tail -n 50; die "mysql exited during startup"; }
    sleep 1
  done
  mysql_root -h127.0.0.1 -e 'SELECT 1' > /dev/null || die "mysql did not accept TCP connections within 180 s"
  mysql_root -e "CREATE DATABASE IF NOT EXISTS sz_rust; GRANT ALL ON sz_rust.* TO '$DB_USER'@'%';"
  fact mysql_version "$(mysql_root -N -e 'SELECT VERSION()')"
  log "mysql up after $i s"
}

# ***** php *****

write_php_env() {
  cat > "$STATE/php.env" << EOF
APP_NAME=Syrian Zone
APP_ENV=production
APP_DEBUG=false
APP_KEY=$(app_key)
APP_URL=http://$APP_HOST
APP_LOCALE=ar
APP_FALLBACK_LOCALE=ar
APP_TIMEZONE=UTC
LOG_CHANNEL=stderr
LOG_LEVEL=warning
DB_CONNECTION=mysql
DB_HOST=sz-mysql
DB_PORT=3306
DB_DATABASE=sz_php
DB_USERNAME=$DB_USER
DB_PASSWORD=$DB_PW
SESSION_DRIVER=database
SESSION_SECURE_COOKIE=false
CACHE_STORE=database
QUEUE_CONNECTION=database
BROADCAST_CONNECTION=log
FILESYSTEM_DISK=local
MEDIA_DISK=public
MAIL_MAILER=log
INERTIA_SSR_ENABLED=false
AUTO_LOGIN_DEV=false
MCP_ENABLED=false
X_TIERLIST_ENABLED=false
INDEXNOW_ENABLED=false
SENTRY_LARAVEL_DSN=
GA_MEASUREMENT_ID=
REVERB_APP_ID=bench
REVERB_APP_KEY=bench
REVERB_APP_SECRET=bench
EOF
  # The scheduler and post-boot services call third-party APIs, upload to R2 and run backups. Production runs them,
  # but in a benchmark they are noise the Rust target does not carry, so their s6 run scripts are replaced by a sleep.
  printf '#!/bin/sh\nexec sleep infinity\n' > "$STATE/noop-service"
  chmod 755 "$STATE/noop-service"
}

# usage: cmd_php_up [seconds to wait for /up]
cmd_php_up() {
  write_php_env
  docker rm -f sz-php > /dev/null 2>&1 || true
  local t0; t0=$(date +%s%N)
  docker run -d --name sz-php --network "$NET" --cpuset-cpus "$APP_CPUS" --memory "$APP_MEM" --memory-swap "$APP_MEM" \
    --env-file "$STATE/php.env" \
    -v "$STATE/noop-service:/etc/s6-overlay/s6-rc.d/laravel-scheduler/run:ro" \
    -v "$STATE/noop-service:/etc/s6-overlay/s6-rc.d/post-boot/run:ro" \
    "$PHP_IMAGE" > /dev/null
  # The production boot runs migrations, the seed-once datasets and the config, route and view caches before nginx
  # serves, so a fresh container takes a while. That is the cold start production pays on every deploy.
  wait_health php "$(base_url php)/up" "${1:-300}" "$t0"
}

artisan_oneoff() {
  docker run --rm --network "$NET" --env-file "$STATE/php.env" -e APP_ENV=staging --entrypoint php "$PHP_IMAGE" artisan "$@" 2>&1
}

cmd_php_seed() {
  # The first boot runs every migration and the bundled data imports on an empty database, so it gets more time.
  cmd_php_up 600
  fact php_version "$(docker exec sz-php php -r 'echo PHP_VERSION;')"
  # StagingSeeder refuses APP_ENV=production, and the running container cached its config at boot. So the seeder runs
  # in a one-off container of the same image with APP_ENV=staging, against the same database. It needs no network.
  artisan_oneoff db:seed --class=StagingSeeder --force | tee "$RESULTS/php/seed.log"
  grep -q 'staging seed complete' "$RESULTS/php/seed.log" ||
    echo "::warning::StagingSeeder reported failed modules; see php/seed.log in the artifact"
  # Reads before the seed cached empty lists.
  docker exec sz-php php artisan cache:clear
  mysql_root -N -e "SELECT TABLE_NAME, TABLE_ROWS FROM information_schema.TABLES WHERE TABLE_SCHEMA='sz_php' ORDER BY 1" \
    > "$RESULTS/php/rows-approx.txt"
  cmd_down php
}

# ***** rust *****

write_rust_env() {
  cat > "$STATE/rust.env" << EOF
APP_NAME=Syrian Zone
APP_ENV=production
APP_DEBUG=false
APP_KEY=$(app_key)
APP_URL=http://$APP_HOST
APP_LOCALE=ar
APP_TIMEZONE=UTC
LOG_CHANNEL=stderr
LOG_LEVEL=warning
DB_CONNECTION=mysql
DATABASE_URL=mysql://$DB_USER:$DB_PW@sz-mysql:3306/sz_rust
DB_TIME_PRECISION=0
DB_MAX_CONNECTIONS=$RUST_DB_POOL
SESSION_DRIVER=database
SESSION_SECURE_COOKIE=false
CACHE_STORE=database
QUEUE_CONNECTION=database
BROADCAST_CONNECTION=log
FILESYSTEM_DISK=local
MAIL_MAILER=log
INERTIA_SSR=false
SERVER_HOST=0.0.0.0
SERVER_PORT=8000
EOF
}

# The binary runs in a plain container so it gets the same cpuset, memory limit, network path and cgroup accounting as
# the PHP container. It runs from rust/, next to public/ (a link to ../public), resources/ and storage/.
# usage: rust_container <docker run options> -- <command>
rust_container() {
  local opts=()
  while [[ $1 != -- ]]; do opts+=("$1"); shift; done
  shift
  # ubuntu:24.04 ships no tz database, and the scheduler's cron parser looks up `UTC` in it at boot. A deployed image
  # would install tzdata; this lends it the runner's copy.
  docker run "${opts[@]}" --network "$NET" --env-file "$STATE/rust.env" -v "$REPO:/srv/app" -w /srv/app/rust \
    -v /usr/share/zoneinfo:/usr/share/zoneinfo:ro --user "$(id -u):$(id -g)" "$RUST_RUNTIME_IMAGE" "$@"
}

cmd_rust_db() {
  [[ -x "$REPO/$RUST_BIN" ]] || die "no release binary at $RUST_BIN: the build step failed"
  fact rust_version "$(rustc --version)"
  write_rust_env
  # The built frontend exists only inside the PHP image. Copying it gives both targets the same assets and the same
  # Vite manifest. Each framework still hashes that manifest its own way, so the Inertia versions differ.
  local c; c=$(docker create "$PHP_IMAGE")
  rm -rf "$REPO/public/build"
  docker cp "$c:/var/www/html/public/build" "$REPO/public/build"
  docker rm "$c" > /dev/null
  rust_container --rm -- ./target/release/syrianzone migrate --force 2>&1 | tee "$RESULTS/rust/migrate.log"
  MYSQL_ROOT_PASSWORD=$DB_ROOT_PW python3 "$BENCH/copy_data.py" "$RESULTS/rust"
}

cmd_rust_up() {
  write_rust_env
  docker rm -f sz-rust > /dev/null 2>&1 || true
  local t0; t0=$(date +%s%N)
  rust_container -d --name sz-rust --cpuset-cpus "$APP_CPUS" --memory "$APP_MEM" --memory-swap "$APP_MEM" \
    -- ./target/release/syrianzone > /dev/null
  wait_health rust "$(base_url rust)/up" 60 "$t0"
}

# ***** lifecycle *****

wait_health() {
  local t=$1 url=$2 limit=$3 t0=$4
  local deadline=$(($(date +%s) + limit))
  until curl -fs -o /dev/null --max-time 2 -H "Host: $APP_HOST" "$url"; do
    running "sz-$t" || { save_logs "$t"; die "sz-$t exited before $url answered; see $t/logs in the artifact"; }
    (($(date +%s) < deadline)) || { save_logs "$t"; die "$url did not answer 200 within $limit s; see $t/logs"; }
    sleep 0.1
  done
  local ms=$((($(date +%s%N) - t0) / 1000000))
  echo "$ms" > "$STATE/$t.cold_start_ms"
  log "sz-$t healthy after $ms ms at $url"
}

cmd_down() {
  save_logs "$1"
  docker rm -f "sz-$1" > /dev/null 2>&1 || true
}

# ***** workload *****

cmd_prepare() {
  cmd_php_up
  python3 "$BENCH/prepare.py" "$BENCH/endpoints.json" "$(base_url php)" "$RESULTS/resolved.json"
  cmd_down php
}

cmd_parity() {
  cmd_php_up
  cmd_rust_up
  python3 "$BENCH/parity.py" "$RESULTS/resolved.json" "$(base_url php)" "$(base_url rust)" "$RESULTS/parity.json" "$RESULTS/parity.md"
  cmd_down php
  cmd_down rust
}

# One k6 run with its sampler and its post-processing.
# usage: run_profile <target> <profile> <base url> [k6 options]
# Returns 0 with a scenario.json, 1 when this profile gave no usable result, 2 when the target stopped.
# NOTE: the caller tests the status, so errexit is off in here. Every step that can fail is checked by hand.
run_profile() {
  local t=$1 p=$2 base=$3
  shift 3
  local dir="$RESULTS/$t/$p" status=0 started ended
  mkdir -p "$dir"
  log "$t: $p"
  # The windows of the post-processing start at this time, like start-utc.txt in the Laravel benchmark.
  started=$(date +%s.%N)
  # The log goes to a file at level error: under overload k6 warns once per failed request, which costs the one
  # generator core. Microsecond timestamps let the post-processing place the end of the spike.
  taskset -c "$GEN_CPUS" "$K6" run --quiet --no-color --no-usage-report \
    --log-output "file=$dir/k6.log,level=error" --out "csv=fileName=$dir/raw.csv,timeFormat=unix_micro" \
    -e BASE_URL="$base" -e HOST_HEADER="$APP_HOST" -e PROFILE="$p" -e ENDPOINTS="$RESULTS/resolved.json" \
    -e SUMMARY_PATH="$dir/k6-summary.json" -e SPIKE_BASE="$SPIKE_BASE" "$@" "$BENCH/k6/bench.js" > "$dir/k6.out" 2>&1 &
  local k6_pid=$!
  taskset -c "$GEN_CPUS" python3 "$BENCH/sample.py" --container "sz-$t" --out "$dir/samples.csv" --gen-pid "$k6_pid" \
    2> "$dir/sampler.err" &
  local sampler_pid=$!
  wait "$k6_pid" || status=$?
  ended=$(date +%s.%N)
  kill -TERM "$sampler_pid" 2> /dev/null || true
  wait "$sampler_pid" 2> /dev/null || true
  tail -n 5 "$dir/k6.out" || true
  # k6 still writes a summary when setup() throws, so the exit status decides, not the file alone.
  if ((status != 0)) || [[ ! -s "$dir/k6-summary.json" ]]; then
    echo "no result: k6 exited with status $status. $(tail -n 1 "$dir/k6.log" 2> /dev/null | cut -c1-300)" > "$dir/note.txt"
    echo "::error::$t $p: $(cat "$dir/note.txt")"
    rm -f "$dir/raw.csv" "$dir/k6-summary.json"
    running "sz-$t" || { save_logs "$t"; return 2; }
    return 1
  fi
  local samples=0
  if [[ -f "$dir/samples.csv" ]]; then samples=$(wc -l < "$dir/samples.csv"); fi
  if ((samples < 2)); then
    echo "::warning::$t $p: no CPU or memory samples. $(tail -n 1 "$dir/sampler.err" 2> /dev/null)"
  fi
  if ! python3 "$BENCH/process.py" --raw "$dir/raw.csv" --summary "$dir/k6-summary.json" --samples "$dir/samples.csv" \
    --target "$t" --scenario "$p" --start "$started" --end "$ended" --out "$dir/scenario.json" --points "$dir/points.csv.gz"; then
    # The raw CSV is the only evidence left. It runs to hundreds of MB on the ramp, so it is kept compressed.
    gzip -f "$dir/raw.csv" 2> /dev/null || rm -f "$dir/raw.csv"
    rm -f "$dir/scenario.json"
    echo "no result: the post-processing failed; raw.csv.gz is in the artifact" > "$dir/note.txt"
    echo "::error::$t $p: $(cat "$dir/note.txt")"
    return 1
  fi
  # points.csv.gz keeps every request, so the raw CSV can go.
  rm -f "$dir/raw.csv"
  running "sz-$t" || { save_logs "$t"; return 2; }
}

FAILED=()

# Runs one profile and keeps going after a failed one: the other scenarios still give numbers. cmd_scenarios fails
# the step at the end. A stopped target ends the run at once, because nothing is left to measure.
profile() {
  local rc=0
  run_profile "$@" || rc=$?
  if ((rc == 2)); then die "sz-$1 stopped during $2; see $1/logs in the artifact"; fi
  if ((rc != 0)); then FAILED+=("$2"); fi
}

cmd_scenarios() {
  local t=$1
  [[ -s "$RESULTS/resolved.json" ]] || die "no resolved endpoint list: the prepare step failed"
  [[ -x $K6 ]] || die "k6 is not installed at $K6: the install-k6 step failed"
  ulimit -n 65536 2> /dev/null || ulimit -n "$(ulimit -Hn)"
  # A failed earlier step (parity, prepare) can leave an app container behind; it must not share the cores.
  local other
  for other in php rust; do
    if docker inspect "sz-$other" > /dev/null 2>&1; then cmd_down "$other"; fi
  done
  "cmd_${t}_up"
  local base; base=$(base_url "$t")
  {
    echo "cold_start_s=$(awk -v ms="$(cat "$STATE/$t.cold_start_ms")" 'BEGIN { printf "%.2f", ms / 1000 }')"
    if [[ $t == php ]]; then
      echo "image_bytes=$(docker image inspect -f '{{.Size}}' "$PHP_IMAGE")"
    else
      echo "binary_bytes=$(stat -c %s "$REPO/$RUST_BIN")"
      echo "runtime_image_bytes=$(docker image inspect -f '{{.Size}}' "$RUST_RUNTIME_IMAGE")"
    fi
    echo "base_url=$base"
  } > "$RESULTS/$t/facts.txt"
  local p
  for p in warmup steady ramp; do
    profile "$t" "$p" "$base"
    sleep "$COOLDOWN"
  done
  # The ramp ends in overload. A second pause lets the target drain its backlog before the soak measures it.
  sleep "$COOLDOWN"
  # Soak at 80 percent of this target's own best zero-failure window, so each target soaks at its own sustainable load.
  local best
  best=$(python3 -c 'import json, sys; print(int((json.load(open(sys.argv[1])).get("best_window") or {}).get("rps") or 0))' \
    "$RESULTS/$t/ramp/scenario.json" 2> /dev/null || echo 0)
  if ((best > 1)); then
    profile "$t" soak "$base" -e RATE=$((best * 8 / 10))
  else
    mkdir -p "$RESULTS/$t/soak"
    echo "not run: the ramp had no full 10 s window without failures" > "$RESULTS/$t/soak/note.txt"
  fi
  sleep "$COOLDOWN"
  profile "$t" spike "$base"
  cmd_down "$t"
  ((${#FAILED[@]} == 0)) || die "$t: no result for ${FAILED[*]}; see the notes in summary.md and $t/<scenario>/k6.log"
}

cmd_report() {
  docker logs sz-mysql > "$RESULTS/mysql.log" 2>&1 || true
  python3 "$BENCH/report.py" "$RESULTS"
  if [[ -n ${GITHUB_STEP_SUMMARY:-} ]]; then cat "$RESULTS/summary.md" >> "$GITHUB_STEP_SUMMARY"; fi
}

case "${1:-}" in
  targets) cmd_targets ;;
  install-k6) cmd_install_k6 ;;
  env) cmd_env ;;
  mysql-up) cmd_mysql_up ;;
  php-seed) cmd_php_seed ;;
  rust-db) cmd_rust_db ;;
  prepare) cmd_prepare ;;
  parity) cmd_parity ;;
  scenarios) [[ ${2:-} == php || ${2:-} == rust ]] || die "usage: bench.sh scenarios php|rust"; cmd_scenarios "$2" ;;
  skip) [[ $# -ge 3 ]] || die "usage: bench.sh skip php|rust <reason>"; cmd_skip "$2" "${*:3}" ;;
  down) cmd_down "${2:?target}" ;;
  report) cmd_report ;;
  *) die "usage: bench.sh targets|install-k6|env|mysql-up|php-seed|rust-db|prepare|parity|scenarios <t>|skip <t> <why>|down <t>|report" ;;
esac
