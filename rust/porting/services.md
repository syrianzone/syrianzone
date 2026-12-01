# Appendix: services

Cache, file storage and R2, HTTP client, events and observers, broadcasting, jobs, schedule, console commands, processes, logging, Sentry, metrics, backups. Read `PORTING.md` first. In a table cell, `\|` stands for `|` (a closure is `async \|\| { .. }`).

Citation prefixes. `docs/` is the docs folder of `laravel-rust-0.1.3`. `cache/`, `http/`, `core/`, `events/`, `qmac/` are `laravel-rust-{cache,http,core,events,queue-macros}-0.1.3/src/`. `client/` is `laravel-rust-client-0.1.3/src/http/`. `sched/` is `laravel-rust-schedule-0.1.3/src/schedule/`. `cons/` is `laravel-rust-console-0.1.3/src/console/`. `fwtests/` is `laravel-rust-0.1.3/tests/`. `reqwest/` is `reqwest-0.13.5/src/`. `jiff/` is `jiff-1.0.3/src/` (the framework crates depend on `jiff` 1.0, not the 0.2 copy in the lock file).

## 1. What the app uses (measured in `app/`, `routes/`, `config/`, `tests/`)

| PHP idiom | Count | Evidence |
|---|---|---|
| `Cache::remember` / `forget` / `get` / `put` | 38 / 38 / 24 / 21 | `app/Models/SiteSetting.php:140` |
| `Cache::lock`, `add`+`increment`, `many`, `has`, `forever`, `rememberForever` | 5, 1, 1, 2, 2, 1 | `app/Support/Google/PlacesBudget.php:39` |
| `Cache::tags`, `flexible`, `Cache::store` | 0 | Do not port tags. Keys carry the namespace |
| `Storage::disk('r2')`, media disk (`MEDIA_DISK`, default `public`), `public`, a variable | 12, 5, 6, 4 | `app/Services/Admin/AssetLibrary.php:34` |
| `File::` (local filesystem: `put`, `allFiles`, `exists`, `glob`, `move`, `delete`, `ensureDirectoryExists`, `isDirectory`) | 14 | `app/Support/Seo/Og/CardCache.php:49` to `60` |
| `Http::` (`timeout` 24, `withHeaders` 5, `acceptJson` 2, `pool` 1, `connectTimeout` 1) | 33 in 24 files | `app/Services/Weather/WeatherService.php:46` |
| `Log::warning` / `error` / `info` | 22 / 8 / 4 | `app/Services/ExternalData/ExternalSheetCache.php:81` |
| `report($e)` | 25 | `app/Console/Commands/SyncHalaSyriaHotels.php:28` |
| `app(X::class)`, `resolve(X::class)` | 409, 45 | `app/Http/Controllers/MetricsController.php:31` |
| `broadcast()`, `dispatch()` of a job, `Process::` | 1, 1, 1 | `GuessWhoController.php:371`, `TierlistSocialOutbox.php:21`, `NodeCardRenderer.php:28` |
| `event()`, `defer()`, `Bus::`, `Mail::`, `Notification::`, `Lottery`, `Redis::`, `dispatchAfterResponse`, `->delay(` | 0 | Do not port what the app does not use |
| Jobs, events, listeners, console commands | 1, 1, 0, 27 | `app/Jobs/PostTierlistChangeToX.php`, `app/Events/GuessWhoStateEvent.php` |
| Model observers (`::observe`) and `Model::saved`/`deleted` closures | 9, 7 | `app/Providers/AppServiceProvider.php:80` to `98` |
| Scheduled entries in `routes/console.php` | 9 (6 gated to production) | `routes/console.php:18` to `45` |
| Tests: `Http::fake` 212, `Storage::fake` 84, `Cache::flush` 51, `artisan(` 99, `Queue::fake` 11, `Event::fake` 1, `Log::spy` 2 | | `tests/Feature/` |

## 2. What Laravel Rust 0.1.3 lacks (hand-written shapes are in the sections below)

| Need | Status |
|---|---|
| `Cache::forever`, `rememberForever` | NO EQUIVALENT. Use a 365 day TTL (4.1) |
| Cache tags | NO EQUIVALENT. Not needed |
| `ShouldBeUnique` jobs | NO EQUIVALENT. Cache `add` guard (8.3) |
| `WithoutOverlapping` job middleware | NO EQUIVALENT. A `#[middleware]` over a cache lock (8.4) |
| Per-request `connectTimeout`, `withoutRedirecting`, `CURLOPT_RESOLVE`, the `progress` option | Only through `configure_transport` (reqwest) or `stream()` (5.2) |
| `Storage::path()`, `url('')`, per-object visibility, S3 `listObjectsV2` cursor paging | NO EQUIVALENT (11.2) |
| Production Reverb server | The bundled one is for local development only (7.2). DECISION D3 |
| `spatie/laravel-backup`, Prometheus registry, `Log::spy`, Sentry breadcrumbs and `sentry_logs` | NO EQUIVALENT (11.2 to 11.4) |
| The `cache`, `cache_locks`, `jobs`, `job_batches`, `failed_jobs` tables | The framework has its own schema, which differs from the PHP tables. DECISION D1 |

## 3. Cargo features and config files this topic needs (the coordinator edits them)

| Item | Why |
|---|---|
| `laravel-rust` feature `s3` | R2 disks. The current `Cargo.toml` has only `database-mysql`, `database-sqlite`. `docs/filesystem.md#s3-compatible-disks` |
| Feature `opentelemetry` | Traces to Sentry over OTLP. `docs/tracing.md#exporting-traces` |
| Feature `reverb` | Only if `reverb:start` is used (D3). `docs/websockets.md#installation` |
| `src/config/filesystems.rs` | Adds `r2`, `backups`, `r2-backups` disks (11.1) |
| `src/config/services.rs` and others | `config('services.x')` becomes a `#[derive(Clone, Section)]` struct. The core appendix owns the shape |
| Migrations `cache::tables!()`, `queue::tables!()` | `docs/cache.md#the-database-store`, `docs/queues.md#the-jobs-table` |
| Every `#[command]`, `#[job]`, `#[listener]`, `#[middleware]` module needs a `mod` line | Rust skips an undeclared file without a warning |

## 4. Cache (`use laravel::cache; use laravel::prelude::*;`)

### 4.1 Rows

| PHP | Rust | Cite |
|---|---|---|
| `Cache::remember('k', 300, fn () => $x)` | `let v: T = cache::remember("k", 300.seconds(), async \|\| { Ok(x) }).await?;` The closure returns `laravel::Result<T>`. `T: Serialize + DeserializeOwned`. An error from the closure caches nothing. A stored value of another shape counts as a miss. The closure may borrow locals. Every key parameter is `&str`: a computed key is `&format!(..)` or `&key`, never a bare `String`. PHP treats a cached `null` as a miss and runs the closure again; Rust caches `None` (JSON `null`) as a hit. Where the PHP closure can return `null`, write `let v: Option<T> = if let Some(v) = cache::get::<T>(k).await? { Some(v) } else { let v = compute().await?; if let Some(x) = &v { cache::put(k, x, ttl).await?; } v };` with `T` the inner type | `cache/cache.rs:508`, `cache/cache/repository.rs:521`, `docs/cache.md#retrieve-and-store` |
| TTL as seconds, `now()->addMinutes(30)`, `addHours(n)` | A span: `300.seconds()`, `30.minutes()`, `n.hours()`. `ToSpan` is for signed ints only (`i8` to `i64`), so declare TTL consts as `i64`. A `std::time::Duration` also works. A zero TTL deletes the key | `jiff/span.rs:3857`, `jiff/zoned.rs:4388`, `cache/cache/repository.rs:205` |
| `Cache::get('k')`, `cache()->get('k')` (24, 2) | `cache::get::<T>("k").await?` returns `Option<T>`. Name the type. A stored value that does not fit `T` is an `Err`, not `None`. `Cache::get($k, '')` becomes `.unwrap_or_default()` | `cache/cache.rs:347` |
| `Cache::put('k', $v, $ttl)`, `cache()->put(..)` | `cache::put("k", &v, 10.minutes()).await?;` `v: impl Serialize`. `?: string` values store `""` | `cache/cache.rs:399` |
| `Cache::forget('k')` | `cache::forget("k").await?;` (returns `bool`) | `cache/cache.rs:481` |
| `Cache::has('k')` | `cache::has("k").await?` | `cache/cache.rs:360` |
| `Cache::many(['a','b'])` returns a map | `cache::many::<T>(["a", "b"]).await?` returns `Vec<Option<T>>` in key order, one `T` for all keys. `SiteSetting::shared` mixes two shapes: use `T = serde_json::Value` and convert, or two `get` calls | `cache/cache.rs:373` |
| `Cache::add($k, 0, $ttl); Cache::increment($k)` (`PlacesBudget.php:39`) | One call: `let used = cache::increment_or_add(key, 1, ttl).await?;` returns the new `i64`. Keep `used <= limit` | `cache/cache.rs:455` |
| `Cache::add($k, $v, $ttl)` alone | `cache::add(k, v, ttl).await?` returns `bool` | `cache/cache.rs:428` |
| `Cache::forever`, `rememberForever` (generation keys in `PromiseIndexCache`, `WildlifeData`) | NO EQUIVALENT. `cache::put(KEY, v, 365.days())`, or `cache::remember(KEY, 365.days(), async \|\| Ok(laravel::str::uuid().to_string()))`. PORT NOTE: an expired generation key only causes one rebuild. `Str::random(12)` is `laravel::str::random(12)` | `docs/strings.md#random-strings-and-identifiers` |
| `Cache::flush()` | `cache::flush().await?` ignores `CACHE_PREFIX` and empties the table | `docs/cache.md#removing-items` |
| `Cache::lock('n', 20)->block(8, fn)` (5) | `cache::lock("n", 20.seconds())?.block(8.seconds()).get(async \|\| { Ok(v) }).await` gives `Result<T>`. `lock()` is sync and fallible. Timeout is `Err` with `error.is::<LockTimeout>()` (`use laravel::cache::LockTimeout`), rendered as 423. PHP `catch (LockTimeoutException)` becomes `Err(e) if e.is::<LockTimeout>() => None`. Uncaught (`IndexNow::withLock`, `TierlistChangeDetector::detect`), PHP gives a reported 500 and Rust an unreported 423: keep `?` and add `PORT NOTE: lock timeout is 423, not 500` | `cache/cache/lock.rs:178`, `:407`, `:459` |
| `Cache::lock('n', 600)->get(fn)` (`UploadStaticMedia.php:89`) | `cache::lock("n", 600.seconds())?.get(async \|\| ..).await?` gives `Option<T>`. `None` when held (PHP `false`). Released even when the closure fails | `cache/cache/lock.rs:139` |
| `DB::afterCommit(fn)` (`PromiseIndexCache::flush`) | `db::after_commit(async move \|\| { .. Ok(()) }).await?` runs at once outside a transaction | `docs/database.md#after-commit-work-from-business-logic` |

### 4.2 Stores and gotchas

| Topic | Rule |
|---|---|
| Stores | PHP `database` in production and `array` in tests. Rust `CACHE_STORE=database` in production, `memory` in tests (default). The memory store is per process. The scheduler, the worker and the web server are separate processes, so `without_overlapping`, `on_one_runner`, debounce and `queue:restart` need `database` or `redis`. `docs/cache.md#configuration` |
| Key prefix, value format | PHP stores PHP-serialized values under its own prefix. Rust stores JSON under a prefix derived from `APP_NAME` (`CACHE_PREFIX`). A shared table is never read across backends. Run `cache:clear` at cutover |
| Table schema | `cache.expiration` is `timestamp` in Rust, `integer` in PHP. See D1 |
| `Cache::get` of an array | PHP returns `mixed`. Rust needs a concrete `T` (a struct or `serde_json::Value`). A struct must derive both `Serialize` and `Deserialize` |
| Tests | Each test has an isolated empty cache. Drop the 51 `Cache::flush()` calls. Time travel (`app.travel(31.days())`) moves expiry. `docs/cache.md#testing` |
| `flexible`, `memo` | Exist (`cache::flexible`, `cache::memo`). `flexible` needs `'static` closures. The app does not use them |

## 5. HTTP client (`use laravel::http::client;`)

### 5.1 Rows

| PHP | Rust | Cite |
|---|---|---|
| `Http::timeout(5)->get($url, ['q' => $q])` (24) | `client::get(url).query([("q", q)]).timeout(5.seconds()).await?` gives `Result<Response, client::Error>`. `query` takes pairs of one value type, a `json!({..})`, or a struct (`None` is dropped). A list value inside fails the request. Use `json!` for mixed types | `client/client/pending.rs:338`, `:466` |
| `Http::post($url, [..])` JSON, `asJson()` | `.json(json!({ .. }))`. PHP posts JSON by default for an array body, Rust needs `.json` | `pending.rs:375` |
| `asForm()->post($url, [..])` | `.form([("k", "v")])` | `pending.rs:389` |
| `withHeaders([..])`, one header | `.headers([("User-Agent", "x")])`, `.header("x-key", v)`. A later set replaces an earlier one | `pending.rs:249`, `:274` |
| `withUserAgent($ua)`, `acceptJson()` | `.user_agent(ua)`, `.accept_json()` | `pending.rs:308`, `:290` |
| `withToken($t)`, `withBasicAuth` | `.token(t)`, `.basic_auth(u, p)` | `pending.rs:295`, `:300` |
| `attach('media', $bytes, $name)->post($url, $fields)` (`XApiClient.php:77`) | `.attach("media", Attachment::from_data(bytes, name)).form([("media_category", "tweet_image")])` with `use laravel::http::client::Attachment` | `docs/http-client.md#attaching-files` |
| `->retry(1, 500)` (`TransitKmlImportService.php:73`, the only use) | `.retry(1, 500.milliseconds())`. `times` counts attempts in both stacks, so 1 means no retry. `retry` also turns a 4xx or 5xx into `Err(Error::Status(..))`, the same as PHP, which throws `RequestException` after `retry` | `pending.rs:549` |
| `->throw()` | `.ensure_successful()` on the request, or `response.ensure_successful()?` | `pending.rs:578` |
| `Http::pool(fn ($pool) => array_map(..))` (`PoiSearch.php:218`) | `let results: Vec<_> = stream::iter(urls).map(\|u\| client::get(u).timeout(8.seconds()).send()).buffered(n).collect().await;` with `use laravel::stream::{self, StreamExt}`. Each element is `Result<Response, Error>`, so the "a dead upstream is one element" logic of the PHP code stays. Use `n = urls.len()` for a full fan out. Do not use `task::map` here, it stops at the first error | `docs/http-client.md#concurrent-requests` |
| `$r->status()`, `successful()`, `failed()`, `serverError()`, `clientError()` | `r.status()` (compares with ints: `== 429`), `successful()`, `failed()`, `server_error()`, `client_error()` | `client/client/response.rs:47` to `74` |
| `$r->body()`, `$r->json()`, `$r->json('data.id')`, `$r->header('x')` | `r.text()` (a `Cow<str>`), `r.bytes()`, `r.json::<serde_json::Value>().unwrap_or(Value::Null)` (PHP `json()` gives `null` on a body that is not JSON; Rust gives `Err`, so never `?` it), `v.pointer("/data/id").and_then(\|v\| v.as_str())`, `r.header("x")` (`Option<&str>`) | `response.rs:94` to `112` |
| `catch (ConnectionException)` | `Err(client::Error::Connection(_))`. Timeout: `e.is_timeout()`. A 4xx or 5xx is `Ok(response)` in both stacks, same as PHP | `client/client/error.rs:37`, `:68` |
| `$e->getMessage()` in a log context | `%error` (`Display`). Credentials and query strings are stripped from the message | `docs/http-client.md#logging` |

### 5.2 Options PHP sets that the builder lacks (use `configure_transport`, or stream)

`configure_transport` takes `impl Fn(reqwest::ClientBuilder) -> reqwest::ClientBuilder + Send + Sync + 'static` and makes an isolated connection pool for that request (`pending.rs:515`). Import reqwest as `laravel::http::client::reqwest`.

| PHP | Rust |
|---|---|
| `connectTimeout(3)` (`CardImages.php:117`, `SafeRemoteImageFetcher.php:69`) | `.configure_transport(\|t\| t.connect_timeout(std::time::Duration::from_secs(3)))` (`reqwest/async_impl/client.rs:1475`). The shared `Client` default is 10 s |
| `withoutRedirecting()` | `.configure_transport(\|t\| t.redirect(reqwest::redirect::Policy::none()))` (`reqwest/async_impl/client.rs:1392`) |
| `withOptions(['curl' => [CURLOPT_RESOLVE => ["host:443:ip"]]])` DNS pin | `let (host, addr) = (host.clone(), SocketAddr::new(ip, 443)); .configure_transport(move \|t\| t.resolve(&host, addr))` (`reqwest/async_impl/client.rs:2308`). The closure must own its captures. Combine all of these in one `configure_transport` call chain |
| `withOptions(['progress' => throw above MAX_BYTES])` size cap | `let resp = client::get(url).timeout(6.seconds()).stream().await?; if !resp.successful() { return Ok(None); } let mut s = resp.chunks(); let mut body = Vec::new(); while let Some(c) = s.try_next().await? { body.extend_from_slice(&c); if body.len() > MAX_BYTES { return Ok(None); } }` with `use laravel::stream::TryStreamExt`. `StreamedResponse` has `status()` and `successful()`. While streaming, `timeout` limits each chunk read, not the whole body. For the PHP total limit put the block in `async { ..; Ok::<_, laravel::Error>(Some(body)) }` (its `return Ok(None)` then leaves the block) and await `laravel::task::timeout(6.seconds(), block)`: the outer `Err` is the timeout (status 504), the inner `Result` is the block's. PHP threw on both, so treat both as the PHP `catch` (`docs/http-client.md#streaming-responses`, `core/task.rs:130`) |
| OAuth 1.0a header (`XApiClient::authorizationHeader`, `league/oauth1-client`) | NO EQUIVALENT. Hand-write HMAC-SHA1 signing (`hmac` and `sha1` are already in `Cargo.lock`), then `.header("authorization", h)`. See crates |

### 5.3 Test fakes (`let http = client::fake();` keep the handle alive until the end of the test)

| PHP | Rust |
|---|---|
| `Http::fake(['host/*' => Http::response($arr, 200)])` | `client::fake().with("host/*", client::response().status(200).json(arr))`. A bare `json!(..)`, `&str` or status int is also a response. Patterns match anywhere in the URL, `*` is a wildcard, first match wins. `client/client/fake.rs:133` |
| `Http::fake(fn () => throw new ConnectionException)` | `.with("*", client::failed_connection())` (`fake.rs:97`) |
| `Http::fakeSequence()->push(..)`, `Http::sequence()` | `client::sequence().push(a).push(b).when_empty(c)`. An empty sequence without `when_empty` fails with `Error::Invalid` (`fake.rs:92`) |
| `Http::preventStrayRequests()` | `.prevent_stray_requests()` (`fake.rs:141`) |
| `Http::assertSent(fn ($req) => ..)` | `http.assert_sent(\|r\| r.method() == Method::POST && r.url() == ".." && r.has_header("x", "v") && r.data()["k"] == "v")` with `use laravel::http::Method`. `assert_not_sent`, `assert_sent_count(n)`, `assert_nothing_sent()` |
| `Http::recorded()` | `http.recorded()` gives `Vec<(Request, Response)>` |
| Unmatched URL | Rust answers an empty `200` (`fake.rs:141`). PHP sends the request to the real network (`PendingRequest::buildStubHandler`). A Pest test that silently depended on that is already broken; port it as is with `PORT NOTE: unmatched URL is a fake 200` |
| Two or more `Http::fake([..])` in one test (`beforeEach` plus the test body: `WeatherTest`, `PrayerTest`, `PoiSearchTest` and others) | PHP merges them and the earliest matching pattern wins. Rust keeps only the newest `client::fake()` handle active (`core/testing/fake_stack.rs:25`). Build ONE `client::fake()` chain per test with all patterns in PHP registration order: `beforeEach` patterns first, then the test's own |

## 6. Events, listeners, observers

The app has no `event()` call, no `Event::listen` and no listener class. It has 1 broadcast event (section 7), 9 observers and 7 closures.

| PHP | Rust | Cite |
|---|---|---|
| `Poll::observe(PollObserver::class)` with `created`, `updated`, `deleted` (9, `app/Observers/IndexNow/*`) | File `src/observers/index_now/poll_observer.rs`. One `#[listener]` function per method, with the PHP names: `#[listener] pub async fn created(event: Event<Created<Poll>>, index_now: Inject<IndexNow>) -> laravel::Result<()>`. `updated` takes `Event<Updated<Poll>>`, `deleted` takes `Event<Deleted<Poll>>`. No registration, a `mod` line is enough. The observer's private `pathFor` stays a private `fn` in the same file | `docs/events.md#defining-listeners`, `docs/models.md#events` |
| `$poll->getOriginal('is_active')` | `event.changes.old(Poll::is_active)`. `event.model` is the new row. Not available in a queued listener | `docs/models.md#events` |
| `Model::saved(fn)` and `Model::deleted(fn)` in a loop over 4 classes (`AppServiceProvider.php:80`) | Keep them as closures in `rust/src/app.rs`: inside `.with_events(\|events, _config\| { .. })` write one `events.listen(async \|_: Event<Created<Promise>>\| PromiseIndexCache::flush().await);` per event, three per model (`Created`, `Updated`, `Deleted`; `saved` is created plus updated), five models (4 promise models plus `HouseMember2026`), 15 calls. No macro, no loop. PORT NOTE: Rust cannot loop over types. Never also mark these `#[listener]` (they would run twice). Imports: `laravel::event::Event`, `laravel::model::{Created, Updated, Deleted}` | `docs/events.md#registering-listeners`, `docs/models.md#events` |
| `Event::fake([X::class])`, `Event::assertDispatched(X::class, fn)` | `let events = event::fake().only::<X>();` then `events.assert_dispatched_where::<X>(\|e\| ..)`. Fields the closure reads must be `pub` | `docs/events.md#faking-selected-events` |

Gotchas:
- Listeners inside a database transaction run after commit and are dropped on rollback. PHP observers run at once. Add `#[listener(at_dispatch)]` when the listener must see or write inside the transaction.
- Query-level writes (`Model::query().update`, `.delete`, `insert`, `upsert`) fire no event in both stacks.
- If a listener returns `Err`, later listeners are skipped and the write call returns that error (`docs/events.md#failures-and-cancellation`).
- `Hooks` (`creating`, `updating`, `deleting`) are the models appendix's. Do not use them for observers.

## 7. Broadcasting

### 7.1 The one event (`app/Events/GuessWhoStateEvent.php`, `GuessWhoController.php:371`)

```rust
use laravel::event::Event;

// ShouldBroadcastNow becomes `immediately`: publish now, no queue worker.
// PresenceChannel("guesswho.{room}") becomes `presence`. The wire name is `presence-guesswho.<room>`, as in PHP.
#[derive(Event)]
#[event(broadcast(name = "state", presence = "guesswho.{room_code}", immediately))]
pub struct GuessWhoStateEvent {
  #[event(skip)] // in the channel name, not in the payload (PHP broadcastWith has no room code)
  pub room_code: String,
  // payload keys, in this order: turn, status, winner, guess, remaining
  pub turn: Option<String>,
  pub status: String,
  pub winner: Option<String>,
  pub guess: Option<serde_json::Value>,
  pub remaining: serde_json::Value, // PHP array: {} or {"player_1": n, "player_2": n}
}
```

Dispatch: `GuessWhoStateEvent { .. }.dispatch().await?;` replaces `broadcast(new GuessWhoStateEvent(..))`. The PHP call has no `toOthers()`, so do not use `broadcast::event(..).to_others()`. Citations: `qmac/event.rs:177` (`skip`), `docs/broadcasting.md#delivery-and-transactions` (`immediately`; a Reverb error comes back from `dispatch`, as PHP `ShouldBroadcastNow` throws), `docs/broadcasting.md#the-payload`. A skipped field still fills a `{placeholder}` (`qmac/event.rs:284`). `Option::None` serializes to `null`, as PHP `null`. An `Option` field cannot fill a channel placeholder, so `room_code` is a `String`. Room codes may contain only `A-Za-z0-9_-=@,.;`, and a `.` splits channel segments (`http/broadcast/mod.rs:123`).

Test: `Event::fake([GuessWhoStateEvent::class])` becomes `event::fake().only::<GuessWhoStateEvent>()`. An event fake does not publish, so do not combine it with `broadcast::fake()` (`docs/broadcasting.md#testing`).

### 7.2 Channels and auth (`routes/channels.php`, `routes/channels.rs`)

| PHP | Rust | Cite |
|---|---|---|
| `Broadcast::channel('App.Models.User.{id}', fn ($user, $id) => (int) $user->id === (int) $id)` | `channel.private("App.Models.User.{id}", user_channel);` with `async fn user_channel(Params(id): Params<i64>, user: Authenticated<User>) -> bool { user.id == id }`. `Authenticated` denies guests with 403 before the callback | `http/broadcast/channels.rs:137`, `docs/broadcasting.md#authorizing-subscriptions` |
| `Broadcast::channel('guesswho.{roomCode}', fn (?object $user, $roomCode) => array\|false)` | `channel.presence("guesswho.{room_code}", guess_who_room);` Take `Params(room_code): Params<String>`, `user: Auth<User>` (optional user) and `request: Request` (header `X-Guess-Who-Session-ID`, input, session). Return `laravel::Result<Option<Member>>`: `Ok(Some(Member::new(role, json!({"id": role, "player": role, "name": name}))?))` or `Ok(None)` for 403. Handlers may take the same extractors as route handlers. An extractor that reads the body must come last | `channels.rs:167`, `:36`, `:114` |
| `GuessWhoController::authenticateBroadcasting` (custom route `api.v1.guesswho.broadcasting.auth`, hand-signs with `hash_hmac('sha256', ..)`) | Keep the route, its Arabic error bodies and its hand signing. Do NOT call `grant`: it exists (`http/broadcast/mod.rs:266`) but the facade only re-exports it `pub(crate)` (`laravel-rust-0.1.3/src/broadcast.rs`), so `laravel::broadcast::grant` does not compile. Port `hash_hmac('sha256', ..)` with `php::hmac_sha256_hex` (crates appendix, section 4) over `socket_id:channel_name:channel_data`. Read key and secret from `laravel::config().broadcasting.connection("reverb")` (`Result<&ConnectionConfig, String>`), `match` with `ConnectionConfig::Reverb(s) => (&s.key, &s.secret)` and a `_ =>` arm (the enum is `#[non_exhaustive]`). Import `laravel::config::broadcasting::ConnectionConfig` | `core/config/broadcasting.rs:83`, `:99`, `:127` |
| `channels: __DIR__.'/../routes/channels.php'` | `routing.channels(routes::channels::routes)` in `app.rs`, already there. It serves `POST /broadcasting/auth` with CSRF and the `web` group | `channels.rs:471` |

Gotchas:
- No JS change. The React pages keep their Echo code and listen to `.state` as before. The wire event name and channel names are the same.
- `BROADCAST_CONNECTION` is `reverb`, `log` or `discard` (unset means `discard`). Tests need nothing.
- Broadcasts go through the queue unless the event says `immediately`. The Guess Who event does, so no worker is needed for it.
- The bundled `reverb:start` is "for local development" and holds all state in one process (`docs/websockets.md#production`). Production needs a Pusher-protocol server. Rust only publishes (signed HTTP to `REVERB_HOST`). The existing PHP Reverb server can keep running next to the Rust app. DECISION D3.

## 8. Jobs (`app/Jobs/PostTierlistChangeToX.php`)

### 8.1 Rows

| PHP | Rust | Cite |
|---|---|---|
| `class X implements ShouldQueue { use Queueable; }` with a ctor | `use laravel::queue::{Queueable, job};` then `#[derive(Queueable)] pub struct X { pub post_id: String, pub poll_id: String }` plus `#[job(..)] impl X { async fn handle(self, ..) -> laravel::Result<()> }`. File `src/jobs/post_tierlist_change_to_x.rs`. Auto discovered | `docs/queues.md#creating-jobs` |
| `$tries = 5; $timeout = 45; backoff(): [60, 300, 900, 3600]` | `#[job(tries = 5, timeout = 45.seconds(), backoff = [60.seconds(), 300.seconds(), 900.seconds(), 3600.seconds()])]`. A timeout cancels only at the next `.await` | `docs/queues.md#job-options` |
| `handle(XApiClient $client)` | `client: Inject<XApiClient>` after `self`. The service must be registered (`#[singleton]`) | `docs/queues.md#creating-jobs` |
| `X::dispatch($a, $b)` | `X { post_id, poll_id }.dispatch().await?;` returns the `JobId`. Chain `.on_queue("q")`, `.on_connection("c")`, `.delay(10.minutes())` before `.await`. `X::dispatchSync` is `.dispatch_sync().await?` | `docs/queues.md#dispatching-jobs` |
| `failed(?Throwable $e)` with `report($e)` | `async fn failed(self, error: &laravel::Error) -> laravel::Result<()>` and `laravel::report(error.clone())` (`Error` is `Clone`). `failed` gets a fresh copy of the job | `docs/queues.md#handling-failures`, `core/error.rs:926` |
| `throw $exception` to retry, `report($e); return;` to stop | `return Err(e.into())` retries (up to `tries`). `laravel::report(e); return Ok(())` stops quietly. `attempt.fail(error)` fails at once (needs `attempt: &Attempt`) | `docs/queues.md#releasing-deleting-and-failing` |
| `Queue::fake()`, `assertPushed(X::class, fn)`, `assertNothingPushed` | `let queue = queue::fake();` then `queue.assert_pushed_where::<X>(\|j\| j.post_id == ..)`, `assert_nothing_pushed()`. Run one attempt: `app.job(X { .. }).await.assert_succeeded()` | `docs/queues.md#testing` |
| `QUEUE_CONNECTION=sync` in tests | The default in Rust tests too | `docs/queues.md#drivers` |

### 8.2 Differences that bite

- PHP `after_commit` is `false` (`config/queue.php`), so a job dispatched inside `DB::transaction` is pushed at once. Rust always waits for the commit and drops the job on rollback. The only dispatch site (`TierlistSocialOutbox::relayPending`) is outside a transaction, so nothing changes today.
- Model fields in a job are stored by key and reloaded. A deleted row deletes the job silently. The job above stores ids as `String`, so it is unaffected.
- A job needs `#[serde(default)]` on any field added later (`docs/queues.md#job-names`).
- Not used by the app, so do not port: chains, batches, `afterCommit`, `dispatchAfterResponse`, `defer()`. The nearest Rust forms are `queue::chain`, `queue::batch`, and `task::background(async move { .. Ok(()) })?` (not retried, lost on crash).

### 8.3 `ShouldBeUnique` (`uniqueFor = 300`, `uniqueId = postId`): NO EQUIVALENT

Hand-written. Put the key in `impl X { fn unique_key(post_id: &str) -> String { format!("job-unique:post-tierlist:{post_id}") } }`. At the dispatch site: `if cache::add(&X::unique_key(&id), true, 300.seconds()).await? { X { .. }.dispatch().await?; }` (the key is `&str`). PHP frees the lock when the job finishes or fails for good, not between retries. So: in `handle`, `cache::forget(&Self::unique_key(&self.post_id)).await?;` only before each `return Ok(())` and at the end (not before a `return Err(..)`, which retries); in `failed`, always. A middleware release (8.4) never reaches `handle`, so the key stays, as in PHP. The 300 s TTL frees a key that a crash left behind.

### 8.4 `WithoutOverlapping("tierlist-social-poll:{poll}")->shared()->releaseAfter(60)->expireAfter(120)`

```rust
use laravel::cache;
use laravel::prelude::*;
use laravel::queue::{Attempt, Next, middleware};

#[middleware]
pub async fn without_overlapping(attempt: &Attempt, next: Next, key: String) -> laravel::Result<()> {
  let lock = cache::lock(&key, 120.seconds())?; // expireAfter(120)
  if !lock.acquire().await? {
    attempt.release(60.seconds()); // releaseAfter(60); counts toward tries
    return Ok(());
  }
  let result = next.run().await;
  lock.release().await?;
  result
}
// in the job: fn middleware(&self) -> impl IntoMiddleware { without_overlapping(format!("job-overlap:tierlist-social-poll:{}", self.poll_id)) }
```

Citations: `docs/queues.md#defining-middleware`. Use a key that differs from the one `handle` locks (`tierlist-social-poll:{id}`). PHP uses two different keys too. With the same key, `handle`'s `block(10)` would wait on the middleware's own lock and end in `LockTimeout`. A lock taken with `acquire` is not released on panic or drop, so keep the 120 s expiry.

## 9. Schedule (`routes/console.php` goes to `src/console/mod.rs`)

All 9 entries. Times are UTC in both stacks (`APP_TIMEZONE=UTC`). `withoutOverlapping(N)` takes minutes in PHP, so it becomes `without_overlapping_for(N.minutes())`. `onOneServer()` becomes `on_one_runner()`. Both need a shared cache store (`database`). The production `if` becomes `.environments(["production"])` on each task. `schedule.command(..)` runs `./app <command>` in a fresh process (`docs/scheduling.md#scheduling-commands-and-programs`).

```rust
use laravel::prelude::*;
use laravel::schedule::{self, Schedule};

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
  // production only (routes/console.php:18 to 33)
  // TODO(port): D2. The app refuses to start when a scheduled command is not registered, so these stay comments until D2 lands:
  // schedule.command("backup:clean").daily_at("01:00").environments(["production"]);
  // schedule.command("backup:run --only-db").every_six_hours().environments(["production"]);
  schedule.command("population:update-climate").hourly().environments(["production"]);
  schedule
    .command("tierlist:detect-rank-changes")
    .every_five_minutes()
    .without_overlapping_for(10.minutes())
    .on_one_runner()
    .environments(["production"]);
  schedule.command("indexnow:submit").every_five_minutes().without_overlapping_for(10.minutes()).on_one_runner().environments(["production"]);
  schedule.command("abroad:check-links").monthly_on(1, "04:00").without_overlapping_for(60.minutes()).on_one_runner().environments(["production"]);
  // every environment
  schedule.command("hotels:sync").cron("0 3 */2 * *");
  schedule.command("guesswho:prune").daily();
  schedule.command("accounts:purge-deleted").daily().without_overlapping_for(30.minutes());
}
```

Citations: `sched/frequencies.rs:26` (`cron`), `:107`, `:172`, `:197`, `:202`, `:207`, `:273`; `sched/task.rs:231` (`without_overlapping_for`), `:260` (`environments`), `on_one_runner` at `task.rs:192`. Commands (not callbacks) need no `.name(..)`. `schedule.command` names an unregistered command: the application does not start (`sched/mod.rs:135`, `sched/task.rs:456`), even when `.environments` would skip it. Ops: the host cron or systemd timer runs `./app schedule:run` every minute, the worker runs `./app queue:work`, deploy runs `./app queue:restart`.

## 10. Console commands

### 10.1 Signature mapping (`docs/console.md#arguments-and-options`)

Command file `src/console/<snake>.rs`. Use the function form, auto discovered (struct form must be registered in `app.rs`). Name the function `handle`, like the PHP method. A command argument must be a plain identifier, never a pattern (`laravel-rust-macros-0.1.3/src/command.rs:193`).

| PHP signature | Rust parameter |
|---|---|
| `name` | `#[command("name")]`. The PHP `$description` becomes the `///` doc comment of the function |
| `{id}` | `id: i64` (or `String`, `PathBuf`) |
| `{id?}` | `id: Option<String>` |
| `{year=1448}` | `#[arg(default_value_t = 1448)] year: i64` (`{hijriYear=1448}` becomes `hijri_year`) |
| `{ids*}`, `{path?*}` | `ids: Vec<String>` with `#[arg(required = true)]` for `*`, plain for `?*` |
| `{--dry-run}`, `{--all}` | `#[arg(long)] dry_run: bool` (snake case becomes `--dry-run`) |
| `{--table=}`, `{--path=}` | `#[arg(long)] table: Option<String>` |
| `{--days=7}` | `#[arg(long, default_value_t = 7)] days: i64` |
| `{--slug=*}` | `#[arg(long)] slug: Vec<String>` (repeat `--slug a --slug b`) |
| `{--x : help text}` | `///` doc comment on the parameter |
| `handle(Service $s)` | `s: Inject<Service>`, `c: Section<Config>`, `console: &mut Console`, in any order |

Gotchas: PHP options are strings, so `(int) $this->option('days')` quietly gives 0 for junk. Typed clap parameters reject junk with exit 2. Port `max(1, (int) ..)` as `days.max(1)`. `--quiet`, `--verbose` and `--no-interaction` are built in, do not declare them. `command.rs` also takes `long_running` and `with_ticks` (not needed).

### 10.2 Output, exit codes, tests

| PHP | Rust | Cite |
|---|---|---|
| `$this->info(m)` (40), `warn` (14), `error` (43) | `console.info(m)`, `console.warn(m)`, `console.error(m)`. They take `impl AsRef<str>`, so pass `format!(..)`. They write to STDERR, unlike PHP (stdout) | `cons/output.rs:431`, `:464`, `:472` |
| `$this->line(m)` (23), `newLine()` | `console.line(m)`, `console.new_line()`. STDOUT | `cons/output.rs:381`, `:424` |
| `$this->table($headers, $rows)` (2) | `console.table(["A", "B"], rows)`. Headers and each row are arrays of the same length `[C; N]`, cells `AsRef<str>`. Convert cells to `String` first | `cons/output.rs:626` |
| `$this->output->write($json)` (`ExportWildlife`) | `console.line(json)`. PORT NOTE: adds one trailing newline. Raw `print!` would bypass the test capture | `cons/output.rs:381` |
| `return self::SUCCESS` (31), `FAILURE` (42), `Command::INVALID` | Return type `laravel::Result<u8>`: `Ok(0)`, `Ok(1)`, `Ok(2)`. `Err(e)` prints, reports and exits 1 | `docs/console.md#exit-status` |
| `$this->argument('x')`, `option('x')` | the parameter | |
| `confirm`, `ask`, `secret`, `choice`, progress bars, `$this->call` | Not used by any of the 27 commands, do not port | |
| `$this->artisan('x', ['path' => $f])->assertSuccessful()` (99) | `app.command(&format!("x {}", f.display())).await.assert_successful()`. Use `app.command_args(["x", path])` for paths with spaces. `assertFailed` is `assert_failed()`, `expectsOutput` is `assert_output_contains` (line, table) or `assert_error_output_contains` (info, warn, error) | `docs/console.md#testing-commands` |

Commands run their real side effects in tests. `task::background` work is not awaited in tests.

### 10.3 The 27 commands (one-line port plans)

| Command (file) | Plan |
|---|---|
| `answers:card-status {answer_id?}` (`AnswersCardStatus`) | `Option<String>`, newest first query, `console.table` |
| `search:backfill-fold {--table=}` (`BackfillSearchFold`) | `Option<String>`, loop queries |
| `abroad:check-links {--slug=*}` (`CheckAbroadLinks`) | `Vec<String>`, `client::get(url).user_agent(UA).timeout(..)`, statuses 401/403/429/503 are "blocked" |
| `tierlist:detect-rank-changes` (`DetectTierlistRankChanges`) | three `Inject<..>` services, scheduled |
| `wildlife:export {--stdout}` (`ExportWildlife`) | `console.line(json)` or `tokio::fs::write` |
| `govtcvs:import-research {--path=} {--dry-run}` (`ImportGovtCvsResearch`) | `Option<String>`, `console.table` |
| `promises:import-research {path?} {--dry-run}` (`ImportPromisesResearch`, 326 lines) | `Option<String>`, `console.table`, biggest file, port in one piece |
| `indexnow:submit {--all} {path?*}` (`IndexNowSubmit`) | `bool` and `Vec<String>` |
| `tierlist:migrate-to-r2 {--dry-run}` (`MigrateTierlistAssetsToR2`) | `storage::disk("r2")?.put`, local files read with `tokio::fs` |
| `wildlife:mirror-images {--write} {--dry-run}` (`MirrorWildlifeImages`) | `client::get(..).user_agent(..)`, `put` to R2 |
| `og:doctor` (`OgDoctor`) | one `Inject<CardRenderer>` call, time with `std::time::Instant` |
| `answers:post-card {image} {meta}` (`PostAnswerCard`) | two `PathBuf` arguments, `Inject<XApiClient>` |
| `tierlist:post-card {image} {caption}` (`PostTierlistCard`) | two `PathBuf` arguments, `Inject<XApiClient>` |
| `prayer:imsakiya {hijriYear=1448}` (`PrayerImsakiya`) | `default_value_t = 1448`, `client::get(..).query(..).timeout(15.seconds())`, `tokio::fs::write` of the JSON under `resources/data/imsakiya/` |
| `guesswho:prune {--days=7} {--lobby-hours=24}` (`PruneGuessWhoRooms`) | See section 13, the worked example |
| `media:pull {--module=}` (`PullStaticMedia`) | `Option<String>`, `client::get(..).timeout(120.seconds())`, `tokio::fs::write`. URL path segments via `url_parameters` or manual percent-encoding |
| `accounts:purge-deleted {--dry-run}` (`PurgeDeletedAccounts`) | `bool`, `console.line` per row, `Inject<AccountDeletion>`. The PHP description embeds `AccountDeletion::GRACE_DAYS`: write the number into the `///` text, PORT NOTE |
| `answers:release-card {answer_id}` (`ReleaseAnswerCard`) | `String` |
| `syofficial:repair-socials {--dry-run}` (`RepairSyOfficialSocials`) | `bool`, JSON value rewrite with `serde_json` |
| `places:reprocess-photos {--place=}` (`ReprocessPlacePhotos`) | `Option<String>`, `Inject<PlaceImageService>` |
| `places:sanitize-originals {--dry-run} {--place=}` (`SanitizePlacePhotoOriginals`) | `bool`, `Option<String>`, ordered by id |
| `datasets:seed-once {dataset?*}` (`SeedDatasetsOnce`) | `Vec<String>`, empty means all, exit 1 if any failed |
| `hotels:sync` (`SyncHalaSyriaHotels`) | `Inject<HalaSyriaService>`, `laravel::report(e)` then `Ok(1)` on error |
| `population:update-climate` (`UpdateSyriaClimate`) | no arguments, `tracing::info!` and `error!` with fields. The PHP `handle` has no return type, check its returns |
| `geojson:upload-to-r2 {--dry-run}` (`UploadGeojsonToR2`) | `bool`, `storage::disk("r2")?.put` |
| `media:upload-static {--module=} {--dry-run}` (`UploadStaticMedia`) | `cache::lock("media:upload-static", 600.seconds())?.get(async \|\| ..)`. `None` means another run holds it |
| `tierlist:x-status` (`VerifyTierlistXAccount`) | `Inject<XApiClient>`, errors via `console.error`, `Ok(1)` |

`backup:run` and `backup:clean` are not among the 27. They come from `spatie/laravel-backup` (11.4).

## 11. Storage, process, logging, Sentry, metrics, backup

### 11.1 Disks (`config/filesystems.php`, `src/config/filesystems.rs`)

```rust
use laravel::config::filesystems::{Filesystems, LocalDisk, S3Disk};
use laravel::config::{self, Env};

#[config::section]
fn filesystems(env: &Env) -> Filesystems {
  let mut filesystems = Filesystems::from_env(env); // local and public exist already
  let get = |k: &str| env.get::<String>(k).unwrap_or_default(); // empty in tests and CI
  // An empty endpoint or public URL fails every use of the disk ("isn't a valid URL"), so set them only when present.
  let r2 = |bucket: String, key: String, secret: String| {
    let disk = S3Disk::new(bucket, "auto").credentials(key, secret).path_style();
    let endpoint = get("R2_ENDPOINT");
    if endpoint.is_empty() { disk } else { disk.endpoint(endpoint) }
  };
  let r2_url = get("R2_URL");
  let media = r2(get("R2_BUCKET"), get("R2_ACCESS_KEY_ID"), get("R2_SECRET_ACCESS_KEY"));
  filesystems.add_disk("r2", if r2_url.is_empty() { media } else { media.public_url(r2_url) });
  filesystems.add_disk("backups", LocalDisk::new("storage/app/backups"));
  let or = |a: &str, b: &str| { let v = get(a); if v.is_empty() { get(b) } else { v } }; // PHP env('A', env('B'))
  let backup = r2(get("R2_BACKUP_BUCKET"), or("R2_BACKUP_ACCESS_KEY_ID", "R2_ACCESS_KEY_ID"), or("R2_BACKUP_SECRET_ACCESS_KEY", "R2_SECRET_ACCESS_KEY"));
  filesystems.add_disk("r2-backups", backup);
  filesystems
}
```

`MEDIA_DISK` (`config('filesystems.media_disk')`, default `public`) is not a framework key: make a `Section` with `#[env("MEDIA_DISK", default = "public")]` and call `storage::disk(&media.disk)?`. The `s3` disk is unused, skip it. `r2-backups` falls back to the R2 keys, as PHP `env('R2_BACKUP_ACCESS_KEY_ID', env('R2_ACCESS_KEY_ID'))` does (the `or` closure). Citations: `docs/filesystem.md#s3-compatible-disks`, `#the-public-disk`, `http/storage.rs:150` (bucket, region and URL checks run when a disk is opened, not at boot). `S3Disk` chain: `credentials`, `endpoint`, `path_style`, `public_url` (`core/config/filesystems.rs:243` to `279`).

### 11.2 Rows

| PHP | Rust | Cite |
|---|---|---|
| `Storage::disk('r2')` | `storage::disk("r2")?` (sync, returns `Disk`). Disk name from a variable: `storage::disk(&name)?`. Default disk helpers: `storage::put`, `storage::url` | `http/storage.rs:248` |
| Return values (every PHP disk has `'throw' => false`, `config/filesystems.php`) | PHP `put` returns `false` and `get` returns `null` instead of throwing. Where PHP checks the result (`if ($disk->put(..) !== true)`, `AvatarService.php:28`, `PlaceImageService.php:154`), write `if disk.put(..).await.is_err()`. Where PHP ignores it, keep `?` and add `PORT NOTE: PHP ignored a failed write`. `get` of a missing file is `Err(NotFound)`: where PHP feeds `null` on, match `Err(e) if e.is::<storage::NotFound>()` | `http/storage/disk.rs:320` |
| `$disk->put($path, $bytes[, 'public'])` (15) | `disk.put(path, bytes).await?` (`&str`, `String`, `Vec<u8>`, `Bytes`). The visibility argument is dropped: the framework never sets object ACLs and R2 has none. PORT NOTE | `http/storage/disk.rs:232`, `:1022` |
| `$disk->put($key, fopen($abs, 'r'))` (`UploadGeojsonToR2`, `MigrateTierlistAssetsToR2`, `UploadStaticMedia`) | `disk.put(key, tokio::fs::read(&abs).await?).await?`. For files over a few MB use `disk.write_stream(key, stream)` | `disk.rs:213` |
| `put` options `['ContentType' => ..]`, `['CacheControl' => ..]` (`MirrorWildlifeImages.php:97`, `UploadStaticMedia.php:149`, `:172`) | The S3 disk sets `Content-Type` from the key's extension (`http/storage/s3.rs:212`, `:344`), so a `.jpg` or `.json` key needs nothing. `CacheControl`: NO EQUIVALENT. Write `TODO(port): Cache-Control not set (D4 b or an R2 bucket rule)` at the call | |
| `$disk->putFileAs($dir, $uploadedFile, $name[, 'public'])` (4) | `disk.put_file_as(dir, &file, name).await?` returns the path `String`. `$file->storeAs($dir, $name, $disk)` is `file.store_as(dir, name).disk("x").await?` | `disk.rs:286`, `docs/filesystem.md#file-uploads` |
| `$disk->get($p)`, `exists`, `delete` | `disk.get(p).await?` (`Bytes`, max 8 MiB, `NotFound` error when missing), `disk.exists(p).await?`, `disk.delete(p).await?` (a missing file is `Ok`). Never `delete([a, b, c])`: loop | `disk.rs:320`, `:412`, `:489` |
| `$disk->url($p)` (6) | `disk.url(p).await?` (async, fallible). R2 gives `R2_URL/<p>`. `public` gives `<origin>/storage/<p>` | `http/storage/web.rs:186` |
| `$disk->url('')` (`CardImages.php:167`) | NO EQUIVALENT, an empty path is `InvalidPath`. Use `disk.url("x").await?` and `trim_end_matches('x')` | `disk.rs:978` |
| `$disk->path('')`, `path($rel)` (`CardImages.php:138`) | NO EQUIVALENT. `laravel::config().app.storage_path("app/public").join(rel)` | `core/config/app.rs:63` |
| `$disk->files($dir)` (`AvatarService.php:68`) | `use laravel::stream::TryStreamExt; let mut f = disk.files(dir).try_collect::<Vec<String>>().await?; f.sort();` PHP sorts by path (`FilesystemAdapter::files`, `sortByPath`); Rust does not promise an order | `disk.rs:697` |
| `File::put`, `File::move`, `File::ensureDirectoryExists`, `File::exists`, `File::isDirectory` | `tokio::fs::write(p, bytes).await?`, `tokio::fs::rename(a, b).await?`, `tokio::fs::create_dir_all(d).await?`, `tokio::fs::try_exists(p).await.unwrap_or(false)`, `tokio::fs::metadata(p).await.is_ok_and(\|m\| m.is_dir())` | Rust std |
| `File::delete($p)` | `let _ = tokio::fs::remove_file(&p).await;` PHP returns `false` and never throws | |
| `File::glob(dirname($f).'/'.$key.'@*.'.$fmt)` (`CardCache.php:58`, the only use) | No glob crate. Loop `tokio::fs::read_dir(dir).await?` with `next_entry()` and keep names with `starts_with(&format!("{key}@"))` and `ends_with(&format!(".{fmt}"))`. `filemtime` is `entry.metadata().await?.modified()?` | |
| `File::allFiles($abs)` (`UploadStaticMedia.php:115`, `MigrateTierlistAssetsToR2.php:64`) | `storage::build(LocalDisk::new(abs))?.all_files("").try_collect::<Vec<String>>().await?`, then drop paths with a segment starting with `.` and `sort()` (PHP Finder skips dot files and sorts by name). Each item is PHP `getRelativePathname()`. Rust skips symlinks, PHP does not: PORT NOTE. `base_path('public/..')` and `public_path(..)` are `laravel::config().app.base_path.join("public/..")` and `.public_path(..)`: the Rust base path is `rust/`, and `rust/public` is the shared `public/` | `docs/filesystem.md#on-demand-disks`, `http/storage/local.rs:286`, `core/config/app.rs:52`, `:69` |
| S3 `listObjectsV2` with a continuation token (`AssetUploadController.php:86`, cursor paging) | NO EQUIVALENT. `disk.all_files(prefix)` streams the whole listing. DECISION D4 | |
| `temporaryUrl` (not used) | `disk.temporary_url(p, 5.minutes()).await?` | `web.rs:220` |
| `Storage::fake('public')`, `$disk->assertExists` | `let disk = storage::fake("public")?;` before the app resolves any disk, then `disk.assert_exists(p).await`, `assert_missing`, `assert_contents`. A fake of an S3 disk returns app URLs, so a test that asserts an `R2_URL` string must change | `http/storage/testing.rs:35`, `docs/filesystem.md#testing` |

The `public` disk is served by the app at `/storage`, so no `storage:link` is needed. If a route has the same path, the route wins.

### 11.3 Process, logging, Sentry

| PHP | Rust | Cite |
|---|---|---|
| `Process::path(base_path())->timeout(10)->input($json)->run([$node, 'scripts/og/render.mjs', '--out', $out])` (`NodeCardRenderer.php:28`) | `let r = Process::new([node.as_str(), "scripts/og/render.mjs", "--out", out.as_str()]).timeout(secs.seconds()).input(json).run().await;` (`node` and `secs: i64` from the `seo.cards` config section, defaults `"node"` and 10; `tempnam` is a path under `std::env::temp_dir()` with `laravel::str::random(8)`) with `use laravel::process::Process`. The default working directory is the base path, so drop `path(..)`. `run` is `Err` on timeout (`ProcessTimedOut`) or a missing binary, `Ok` with a non-zero exit. Then `r.failed()`, `r.error_output()` (`Cow<str>`), `r.exit_code()` (`Option<i32>`). Read the PNG with `tokio::fs::read(&out).await?` and check `starts_with(b"\x89PNG")` | `docs/processes.md#running-processes` |
| `Log::warning('m', ['error' => $e->getMessage()])` (22) | `tracing::warn!(error = %e, "m");` One macro per level: `error!`, `warn!`, `info!`. `%x` is `Display`, `?x` is `Debug`. A bare field needs a number, string or bool | `docs/logging.md#structured-fields` |
| `Log::error($m, ['exception' => $e])` | `tracing::error!(error = %e, "{m}");` | |
| `Log::info("Done {$city->city_name}")` | `tracing::info!("Done {}", city.city_name);` The message takes `format!` arguments; a field path is not allowed inside `{}` | `docs/logging.md#writing-log-messages` |
| `Log::info('x', ['status' => $s, 'count' => $n])` | `tracing::info!(status = s, count = n, "x");` Dotted names are fine (`post.id = 1`) | |
| `report($e)` (25) | `laravel::report(e)`. It logs at `error`, runs reporters, and skips 4xx style and `dont_report` types. Pass an owned error | `core/error.rs:926` |
| `LOG_CHANNEL=stack`, `LOG_STACK=single`, `LOG_LEVEL=debug` | `LOG_CHANNEL=stderr,daily`, `LOG_LEVEL=info`, `LOG_DAILY_LEVEL=warn`. Daily files are `storage/logs/laravel.<date>.log`, 14 days kept (`LOG_DAILY_DAYS`). `LOG_FORMAT=json` is available | `docs/logging.md#configuration` |
| `Log::spy()`, `Log::shouldHaveReceived('warning')` (2, `AdminAuditTest.php:113`) | NO EQUIVALENT. Copy the capture helper of the framework's own tests: a `tracing_subscriber::fmt().json().with_writer(buffer).finish()` installed with `tracing::subscriber::set_default`, then read the JSON lines | `fwtests/support/mod.rs:232` |

Sentry. `\Sentry\Laravel\Integration::handles($exceptions)` (`bootstrap/app.php:130`) becomes the `sentry` crate with its `tracing` feature, a `with_logging` layer filtered to `ERROR`, a `singleton` for the `ClientInitGuard`, and a `booted` hook that resolves it (code in `docs/logging.md#sentry`). `report()` and every 5xx log at `error`, so they reach Sentry through that layer. `SENTRY_LARAVEL_DSN` becomes `SENTRY_DSN`. Traces use the `opentelemetry` Cargo feature and `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` plus `OTEL_EXPORTER_OTLP_TRACES_HEADERS` (`docs/tracing.md#sentry`). `SENTRY_TRACES_SAMPLE_RATE=r` becomes `OTEL_TRACES_SAMPLER=parentbased_traceidratio` and `OTEL_TRACES_SAMPLER_ARG=r`. Do not put secrets in cache keys or paths, they are exported. Not replaced: `sentry_logs` (`SENTRY_ENABLE_LOGS`), breadcrumbs, user context. Crate versions: UNVERIFIED (the `sentry` crate is not in the local registry).

### 11.4 Metrics and backups

Metrics (`MetricsController`, `GET /api/v1/metrics`, `throttle:10,1`). The app registers no metric of its own, but `new CollectorRegistry($pdo)` registers the default `php_info{version="8.4.x"} 1` gauge (`vendor/promphp/prometheus_client_php/src/Prometheus/CollectorRegistry.php:55`, `:374`), so the PHP body is not empty. Port the guard and the content type: token from `Section<Services>`; empty token returns 403 `{"message":"Forbidden"}` unless `env.is_local()` or `Testing`; a wrong bearer returns 401 `{"message":"Unauthorized"}` (`hash_equals` is `bool::from(a.as_bytes().ct_eq(b.as_bytes()))` with `subtle`, crates appendix); a good request returns 200 with `Content-Type: text/plain; version=0.0.4` and an empty body, `PORT NOTE: no php_info gauge` (crates appendix, DECISION 6). The `CollectorRegistry` binding and its 503 branch are dropped. PORT NOTE. If real metrics arrive later, a plain `AtomicU64` service rendered as Prometheus text is enough. `tests/Feature/MetricsAccessTest.php` pins the three rules.

Backups (`spatie/laravel-backup`, `config/backup.php`). It dumps the DB, gzips, zips with a password to disks `backups` and `r2-backups` (when `R2_BACKUP_BUCKET` is set), prunes with keep-all 7 days, daily 16, weekly 8, monthly 4, yearly 2 years, 50000 MB cap, and posts to a Discord webhook. NO EQUIVALENT in Laravel Rust. Options in D2.

## 12. Gotchas that break silently

1. `info`, `warn`, `error` write to stderr. A script that reads `$(artisan foo)` output sees nothing. Anything meant for stdout uses `console.line`.
2. `client::get(..).await?` is `Ok` for 404 and 500. Only a connection failure or timeout is `Err`. Call `ensure_successful()` where PHP called `throw()`.
3. `?` on a `client::Error` inside a handler returns a 500 and logs the URL. Where PHP wrapped `Http::` in `try/catch`, use `match`, never `?`.
4. A dispatch, event or broadcast inside `db::transaction` waits for commit and is dropped on rollback.
5. A lock taken with `acquire` or `block().await` is not released on drop or panic. Prefer `get(..)`.
6. A scheduled callback with `without_overlapping` needs `.name(..)`. A scheduled command does not.
7. `console.table` rows are fixed length arrays. A `Vec` row does not compile.
8. `storage::fake` must run before the app resolves the disk.
9. `Authenticated<User>` on a channel callback denies guests. A guest-capable channel takes `Auth<User>` or only `Request`.
10. Tasks spawned with `tokio::spawn` lose the app context, the cache, the HTTP fake and the span. Use `laravel::task::spawn` or `task::background`.

## 13. Worked example: `app/Console/Commands/PruneGuessWhoRooms.php` (29 lines)

Target `rust/src/console/prune_guess_who_rooms.rs`. It uses rows 10.1 (options with defaults, kebab flags), 10.2 (`info`, exit code) and section 9 (`schedule.command("guesswho:prune").daily();`, already in the block above). The coordinator adds `mod prune_guess_who_rooms;` to `src/console/mod.rs`. rustfmt passed on this file with the repo `rustfmt.toml`.

```rust
use laravel::console::{Console, command};
use laravel::prelude::*;

use crate::models::GuessWhoGame;

/// Delete stale Guess Who rooms so guess_who_games does not grow unbounded
#[command("guesswho:prune")]
pub async fn handle(
  /// Delete rooms not updated within N days
  #[arg(long, default_value_t = 7)]
  days: i64,
  /// Delete never-joined lobbies older than N hours
  #[arg(long, default_value_t = 24)]
  lobby_hours: i64,
  console: &mut Console,
) -> laravel::Result<u8> {
  let days = days.max(1);
  let lobby_hours = lobby_hours.max(1);

  let old = GuessWhoGame::query()
    .filter(GuessWhoGame::updated_at.lt(laravel::now().minus(days.days()).timestamp()))
    .delete()
    .await?;
  let stale_lobbies = GuessWhoGame::query()
    .filter(
      GuessWhoGame::status.eq("lobby")
        & GuessWhoGame::player_2_session.is_null()
        & GuessWhoGame::created_at.lt(laravel::now().minus(lobby_hours.hours()).timestamp()),
    )
    .delete()
    .await?;

  console.info(format!("Pruned {old} old rooms + {stale_lobbies} stale lobbies."));

  Ok(0)
}

// PORT STATUS
//   source:     app/Console/Commands/PruneGuessWhoRooms.php (29 lines)
//   confidence: medium
//   todos:      0
//   notes:      column compare shapes (lt on Timestamp, eq on String, is_null) come from the queries appendix; info goes to stderr
```

Test shape: `app.command("guesswho:prune --days=3").await.assert_successful().assert_error_output_contains("Pruned")`.

## 14. Decisions for the coordinator

| Id | Question | Options |
|---|---|---|
| D1 | The framework's `cache`, `cache_locks`, `jobs`, `job_batches`, `failed_jobs` tables differ from the PHP ones (timestamp columns, `job_id` vs `uuid`, JSON payloads). "Same schema" cannot hold for them | (a) Use `cache::tables!()` and `queue::tables!()`, drain the PHP queue and flush the cache at cutover. Recommended. (b) Point `DB_CACHE_TABLE` and `DB_QUEUE_TABLE` at new names and keep the PHP tables for rollback |
| D2 | `backup:run` and `backup:clean` have no Rust equivalent | (a) Two hand-written commands: `process::run(["mysqldump", ..])`, a `zip` crate archive with AES, `storage::disk("r2-backups")?.write_stream(..)`, retention loop over `files("")`, Discord notice with `client::post`. (b) Move backups out of the app: a host cron with `mysqldump`, `zstd` and `rclone` to R2. Simpler and no new crate |
| D3 | Production WebSocket server | (a) Keep PHP Reverb running next to the Rust app, which only publishes. (b) `reverb:start` (feature `reverb`), documented as local only. (c) Another Pusher-protocol server. UNVERIFIED that Rust's signed publisher works against it |
| D4 | R2 admin library paging (`AssetUploadController::fetch`) | (a) `all_files` and slice in memory with a cache. (b) Add `aws-sdk-s3` directly (it is already a dependency of the `s3` feature) |
| D5 | Sentry parity | (a) Errors through the `sentry` tracing layer, traces through OTLP. (b) OTLP only. Breadcrumbs and `sentry_logs` are lost either way |
