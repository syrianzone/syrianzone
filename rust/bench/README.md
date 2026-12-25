# bench: the PHP app versus the Laravel Rust port

One question: is the rewrite worth it? This harness answers it with numbers. It load tests the production PHP image
and the Rust port on the same GitHub Actions runner, against the same MySQL data, under the same CPU limits, one target
at a time. It runs only in CI (`.github/workflows/bench.yml`). Do not run it on a workstation.

## Trigger a run

Edit `rust/bench/RUN` (one line, a free-form label) and push. A push that changes a file under `rust/bench/` or the
workflow file starts a run and cancels a run in progress. Other pushes to the pull request start nothing: the `gate`
job checks what the push itself changed, because the `paths` filter of a pull request is true for every push once the
harness is in the branch. Once the workflow is on `main`, `workflow_dispatch` also works, with an optional `targets`
input.

- `targets.json` picks the targets: `{"php": true, "rust": true}`.
- The Rust target is load tested only when the file `rust/bench/RUST_READY` exists. Until then the summary says
  it was skipped. The release build, the migrations, the schema diff and the data copy still run as a check of the port.

Each target's scenarios take about 19 minutes. Without `RUST_READY` the PHP scenarios run before the Rust build, so
the baseline is done about 35 minutes into a cold run and does not depend on the port; the whole run takes about 50
minutes. With both targets a cold run takes 65 to 75 minutes. The job times out at 80 minutes.

## What a run does

1. Starts MySQL 8.4 with the production flag `--innodb-buffer-pool-size=1G` and the production 2 GB memory limit.
2. Builds the production image from the repo `Dockerfile` (no Sentry values) and boots it in production mode on
   database `sz_php`. The boot runs the migrations and the seed-once datasets (crossings, abroad, sites).
3. Seeds `StagingSeeder` (users, places, polls, transit, guess who, contributors, phonebook) in a one-off container of
   the same image with `APP_ENV=staging`, because the seeder refuses production. It needs no network.
4. Resolves `endpoints.json` against PHP (`prepare.py`): ids and slugs come from list endpoints, and every URL is fetched
   once and kept only when it answers 200 with rows. Both targets get the same URLs.
5. Builds the Rust port with `cargo build --release --locked`, migrates `sz_rust`, and copies every table that exists in
   both databases from `sz_php` with explicit column lists. `rust/schema-diff.md` lists the tables, columns, collations
   and indexes that differ: it doubles as a check of the migration port. Framework tables (`migrations`, `cache`,
   `sessions`, `jobs` and friends) are not copied.
6. With both targets: `parity.py` compares every response (status, content type, a few wire headers, the JSON body by
   deep equality including key order). For the HTML page it compares the embedded Inertia page object.
7. For each target in turn: a fresh start (cold start is measured), a 30 s warm-up, then the scenarios, with CPU and
   memory sampled once per second. With both targets the two load tests run back to back after every build. Without
   `RUST_READY` the PHP load test runs before step 5.

## The scenarios (`k6/bench.js`)

| profile | load | what it shows |
|---|---|---|
| steady | 50 req/s for 2 min | latency at a normal load, per endpoint |
| ramp | 1 to 2,000 req/s over 8 min, 5 s timeout | best sustained throughput: the best full 10 s window with zero failures |
| soak | 3 min at 80 percent of the target's own best ramp window | whether that rate holds, and memory growth |
| spike | 60 s at 50 req/s, 20 s at 500 req/s, 60 s at 50 req/s | error rate under a burst and recovery time |

The method mirrors the Laravel Rust benchmark ([blog post](https://laravel.com/blog/laravel-rust-benchmark) and its published
k6 scripts): k6 v2.3.0 arrival-rate executors, 200 preallocated and 1,500 maximum VUs, 5 s request timeouts, no
thresholds or abort rules, no k6 log output for failed requests, and the same post-processing. Request samples are
bucketed by their end time into 10 s windows that start at the recorded k6 start time; a window counts when the run
covered it to its end; the best window is the one with the most successful requests among the windows with zero failed
requests. Percentiles interpolate at `(n - 1) * p / 100` and include failures. It differs in four ways: the workload is
this app's endpoint mix, the ramp is 8 minutes instead of 20 to fit a CI job, everything shares one runner instead of
separate machines, and responses are not compressed (theirs pass through gzip at the edge). Compare our ratios with
theirs in spirit, not our absolute numbers.

The mix (`endpoints.json`, one line per endpoint saying why) is 10 JSON API endpoints under `/api/v1`, 3 Inertia page
visits sent with `X-Inertia: true` and the asset version read from the home page, and the home page as a full HTML
document. Only a 200 counts as a success: a redirect, a 304 or a 429 is a failure. Six of the API endpoints read a
cached payload. With the database cache store that is still a MySQL read per request, as in production.

Recovery time in the spike: k6 tags each request with its phase when the request starts, so the burst ends when the
first `post` request starts. Recovery is the first second after that from which 5 seconds in a row each have finished
`post` requests, no failure among them, and a p95 within twice the pre-spike p95 (at least 20 ms).

## Reading the results

The job summary shows `summary.md`. The `bench-results` artifact holds:

- `results.json`: one record per target and scenario (requests, failures by kind, successful req/s, best 10 s window,
  p50/p90/p95/p99/max, per-endpoint percentiles, dropped iterations, peak and average CPU and memory) plus the
  environment block (CPU model, cores, kernel, commit, PHP, Rust, MySQL and k6 versions, cpusets).
- `summary.md`: one table per scenario, with the Rust to PHP ratio when both ran.
- `<target>/<scenario>/`: `k6-summary.json`, `k6.out`, `k6.log` (k6 errors), `samples.csv` (per-second CPU and memory)
  and `points.csv.gz` (every request: end time, endpoint, phase, status, duration).
- `<target>/logs/`: container logs. `mysql.log`, `php/seed.log`, `rust/build.log`, `rust/migrate.log`,
  `rust/schema-diff.md`, `rust/copy.json`, `resolved.json`, `parity.json`.

A scenario with no result has a `note.txt` that says why, the summary repeats it, and the load test step fails after
the other scenarios ran. A k6 run that exits with an error (a failed `setup()`, for example) is such a scenario.

CPU is in percent of one core, so 200 means both pinned cores were busy. Memory is reported twice: the sum of RSS over
every process in the container (PHP: nginx, every FPM child, the queue worker, Reverb and the idle services; it counts
shared pages once per process, so it overstates FPM) and the cgroup working set (what `docker stats` shows).

Parity ignores `generated_at`, `csrf_token`, `_token` and `nonce` at any depth, and `version` at the top of an Inertia
page only: both targets read the same Vite manifest, but PHP hashes it with xxh128 and Laravel Rust with FNV-1a.
`Cache-Control` and `Vary` are compared as sets of directives.

## Fairness rules

- **Same runner, same data, sequential.** Both targets run on one runner against one MySQL server with identical rows,
  never at the same time. Each target starts fresh and gets the same warm-up.
- **Same commit.** The job checks out the head commit of the pull request, not the merge commit, and records it.
- **Same CPU and memory limits.** App under test: cpuset 0-1, 4 GB (the production memory limit; production allows 4
  CPUs). MySQL: cpuset 2, 2 GB. k6 and the sampler: cpuset 3 via `taskset`. The Rust binary runs in a plain
  `ubuntu:24.04` container so it gets the same cpuset, memory limit, network path and cgroup accounting as PHP.
- **Production configuration.** PHP: the production image as built, PHP-FPM ondemand with 50 children, opcache on,
  config, route and view caches, `APP_ENV=production`, `APP_DEBUG=false`. Rust: `cargo build --release`,
  `APP_ENV=production`, `APP_DEBUG=false`, a pool of 20 database connections (the Laravel benchmark's setting; PHP-FPM
  opens up to 50).
- **Same host.** Every request carries `Host: bench.test`, the host of `APP_URL`, for both targets. In production
  mode Laravel Rust answers 400 to any other host, and production traffic arrives with the site's own host.
- **SSR disabled for both.** The PHP image runs a Node SSR server next to PHP-FPM. With it on, the HTML request would
  mostly measure Node, and the Rust port has no SSR yet. Inertia visits never use SSR anyway.
- **Drivers.** Both targets use the database driver for sessions, cache and queue, the defaults in `config/` and in the
  Rust `.env.example`. So the cached reads and the throttles cost a MySQL round trip in both. Secure cookies are off
  because the bench speaks plain HTTP; production terminates TLS at Caddy.
- **Visitors.** Each VU keeps its cookies across requests, like a returning visitor. Each request carries an
  `X-Forwarded-For` address picked at random from a pool of 16,384 in 100.64.0.0/18. Both apps trust private proxy
  ranges, so the throttles key on that address, as they would for real traffic from many addresses. At 2,000 req/s that
  is about 7 requests per address per minute, under the 60 per minute limits; with one client address they would answer
  429 within a second. The throttles still run and still write their counters to the cache table.
- **Compression off for both.** Requests send `Accept-Encoding: identity`; compression belongs to the edge.
- **Disabled PHP services.** The scheduler and the post-boot service are replaced by a sleep: they call third-party
  APIs, upload to R2 and run backups. The queue worker and Reverb run idle, as in production.

## What the Rust port must do

The harness assumes these of the Rust app. `parity.py` and the first Rust run show which one is missing.

- `cargo build --release --locked` in `rust/` gives `rust/target/release/syrianzone`; `Cargo.lock` is up to date.
- The binary with no arguments serves HTTP on `SERVER_HOST`:`SERVER_PORT` (0.0.0.0:8000); `migrate --force` runs the
  migrations on `DATABASE_URL` without a prompt; `GET /up` answers 200.
- It runs from `rust/` with `public/` (the link to `../public`, with the PHP image's `public/build`), `resources/` and
  `storage/` next to it, and needs no `.env` file: the environment carries the configuration. Its root view loads the
  entries of that Vite manifest (`resources/js/app.tsx` and the page entry), as `app.blade.php` does.
- Its migrations create the PHP table and column names, so the data copy finds them. Its own bookkeeping tables are
  either named like Laravel's (`migrations`, `cache`, `cache_locks`, `sessions`, `jobs`, `job_batches`, `failed_jobs`,
  which the copy skips) or do not exist in the PHP schema.
- It trusts the private proxy ranges like `bootstrap/app.php` does (`trust_proxies`), so `X-Forwarded-For` sets the
  client address. Without that every request shares one throttle counter and answers 429.
- It serves the same paths with the same status, content type and JSON as PHP, with `INERTIA_SSR=false`.

## Known limits

- **Shared runner noise.** A GitHub runner is a VM on shared hardware. Expect a few percent of run-to-run variation;
  treat differences under 10 percent as noise.
- **One run.** Each scenario runs once. Rerun before you trust a close result.
- **Generator ceiling.** k6 gets one core and writes one CSV row per metric sample. It may not reach 2,000 req/s, and
  Rust may outrun it. Watch dropped iterations and the generator CPU columns: when the generator sits at 90 percent or
  more of its core, the throughput is a k6 limit, not a server limit. The summary says so when it happens.
- **Small data set.** The staging data is dozens of places and polls, not production volumes. Queries that scan big
  tables in production are cheap here.
- **One MySQL core.** Production gives MySQL 2 CPUs; here it gets one so the generator keeps its own core.
- **Cold start is not symmetric.** The PHP boot runs migrations, seed-once checks and the config caches before it
  serves, as in production. The Rust cold start is process start to the first `/up` answer.
- **The second target runs later.** PHP runs first and Rust about 20 minutes after it, on a MySQL server the PHP run
  already warmed. The 30 s warm-up covers the Rust tables, but runner noise can differ between the two halves.
