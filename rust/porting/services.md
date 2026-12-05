# Appendix: services

Cache, file storage and R2, HTTP client, events and observers, broadcasting, jobs, schedule, console commands, processes, logging, tracing, metrics, backups. Read `PORTING.md`, `DECISIONS.md` and `verified.md` sections 0 and 14 first. `verified.md` wins over this file. In a table cell, `\|` stands for `|` (a closure is `async \|\| { .. }`).

Citation prefixes. `V` is `verified.md` (V14.2 is its section 14.2). `docs/` is the docs folder of `laravel-rust-0.1.3`. `cache/`, `http/`, `core/`, `events/`, `qmac/`, `db/` are `laravel-rust-{cache,http,core,events,queue-macros,database}-0.1.3/src/`. `client/` is `laravel-rust-client-0.1.3/src/http/`. `sched/` is `laravel-rust-schedule-0.1.3/src/` (`sched/schedule/`, `sched/process/`). `cons/` is `laravel-rust-console-0.1.3/src/console/`. `fwtests/` is `laravel-rust-0.1.3/tests/`. `reqwest/` is `reqwest-0.13.5/src/`. `jiff/` is `jiff-1.0.3/src/`.

Class or module. A PHP class with a constructor or a non-static property is a `#[singleton]` and is taken as `Inject<T>` (V14.1). Any other class is a module of free functions (DECISIONS "Structure"). So `XApiClient`, `IndexNow`, `PlaceImageService` and `PromiseIndexCache` are modules: call `crate::services::x_api_client::create_post(..)`, never `Inject<XApiClient>`. `AccountDeletion`, `HalaSyriaService`, `TierlistChangeDetector` and `CardRenderer` are singletons.

## 1. What the app uses (measured in `app/`, `routes/`, `config/`, `tests/`)

| PHP idiom | Count | Evidence |
|---|---|---|
| `Cache::remember` / `forget` / `get` / `put` | 38 / 38 / 23 / 21 | `app/Models/SiteSetting.php:140` |
| `Cache::lock`, `add`+`increment`, `many`, `has`, `forever`, `rememberForever`, `cache()->get`/`put` | 5, 1, 1, 2, 2, 1, 2 | `app/Support/Google/PlacesBudget.php:39`, `AppIconController.php:111` |
| `Cache::tags`, `flexible`, `Cache::store` | 0 | Do not port tags. Keys carry the namespace |
| `Storage::disk('r2')`, media disk (`MEDIA_DISK`, default `public`), `public`, a variable | 12, 5, 6, 4 | `app/Services/Admin/AssetLibrary.php:34` |
| `File::` (`put` 3, `ensureDirectoryExists` 3, `allFiles` 2, `exists` 2, `glob`, `move`, `delete`, `isDirectory`) | 14 | `app/Support/Seo/Og/CardCache.php:49` to `60` |
| `Http::` (`timeout` 24, `withHeaders` 5, `acceptJson` 2, `pool` 1, `connectTimeout` 1 as first call) | 33 in 24 files | `app/Services/Weather/WeatherService.php:46` |
| `->connectTimeout(` 5, `->withoutRedirecting()` 3, `->withOptions(` 3, `->retry(` 2 | | `SafeRemoteImageFetcher.php:69`, `CardImages.php:117`, `CheckAbroadLinks.php:94`, `XApiClient.php:78`, `:155` |
| `Log::warning` / `error` / `info` | 22 / 8 / 4 | `app/Services/ExternalData/ExternalSheetCache.php:81` |
| `report($e)` | 25 | `app/Console/Commands/SyncHalaSyriaHotels.php:28` |
| `app(X::class)`, `resolve(X::class)` | 415, 45 | The core appendix maps them |
| `broadcast()`, `dispatch()` of a job, `Process::` | 1, 1, 1 | `GuessWhoController.php:371`, `TierlistSocialOutbox.php:21`, `NodeCardRenderer.php:28` |
| `event()`, `defer()`, `Bus::`, `Mail::`, `Notification::`, `Lottery`, `Redis::`, `dispatchAfterResponse`, `->delay(` | 0 | Do not port what the app does not use |
| Jobs, events, listeners, console commands | 1, 1, 0, 27 | `app/Jobs/PostTierlistChangeToX.php`, `app/Events/GuessWhoStateEvent.php` |
| Model observers (`::observe`), `Model::saved`/`deleted` closures | 9, 10 registrations on 4 lines | `app/Providers/AppServiceProvider.php:80` to `98` |
| Scheduled entries in `routes/console.php` | 9 (6 gated to production) | `routes/console.php:15` to `45` |
| Tests: `Http::fake(` 200, `Storage::fake` 84, `Cache::flush` 51, `artisan(` 99, `Queue::fake` 11, `Event::fake` 1, `Log::spy` 2 | | `tests/Feature/` |

## 2. What Laravel Rust 0.1.3 lacks, and what DECISIONS.md settled

| Need | Rule |
|---|---|
| `Cache::forever`, `rememberForever`, cache tags | NO EQUIVALENT (V16). A 365 day TTL (4.1). Tags are not used |
| `ShouldBeUnique` jobs | NO EQUIVALENT. Cache `add` guard (8.3) |
| `WithoutOverlapping` job middleware | NO EQUIVALENT. A queue `#[middleware]` over a cache lock (8.4) |
| Per-request `connectTimeout`, `withoutRedirecting`, `CURLOPT_RESOLVE`, the `progress` option | `configure_transport` (reqwest) or `stream()` (5.2) |
| `Storage::path()`, `url('')`, per-object visibility, object ETags, S3 `listObjectsV2` paging | NO EQUIVALENT (11.2). DECISION: the R2 asset library lists with `all_files` and slices in memory |
| WebSocket server | DECISION: the Rust app only publishes to Reverb. The production WebSocket server is a deployment choice outside this port. Do not enable the `reverb` feature |
| `spatie/laravel-backup` | DECISION: `backup:run` and `backup:clean` are hand-written (11.4) |
| Sentry SDK, `Log::spy`, Prometheus registry | DECISION: errors and traces go out through OTLP, no Sentry crate (11.3). `Log::spy`: 11.3. Metrics: one info gauge (11.4) |
| `cache`, `cache_locks`, `jobs`, `job_batches`, `failed_jobs` tables | DECISION: the framework's own shape, `cache::tables!()` and `queue::tables!()`. Not the PHP columns |

## 3. Cargo features and config files (the coordinator edits them)

| Item | Why |
|---|---|
| `laravel-rust` features `database-mysql`, `database-sqlite`, `s3`, `opentelemetry` (DECISIONS "Services") | `s3`: the R2 disks (`docs/filesystem.md#s3-compatible-disks`). `opentelemetry`: traces and errors over OTLP (`docs/tracing.md#exporting-traces`). The current `Cargo.toml` has only the first two |
| `src/config/filesystems.rs` | Adds `r2`, `backups`, `r2-backups` disks (11.1) |
| `src/config/services.rs` and others | `config('services.x')` becomes a `#[derive(Debug, Clone, Section)]` struct (V14.1) |
| Migrations `0001_01_01_000001_create_cache_table.rs`, `..._000002_create_jobs_table.rs` | Already exist. Each holds `laravel::cache::tables!();` / `laravel::queue::tables!();` (`docs/cache.md#the-database-store`) |
| `mod.rs` files | `modgen.py` writes every `mod.rs`. Never add a `mod` line by hand (PORTING "File placement"). `#[command]`, `#[job]`, `#[listener]`, `#[singleton]` are found once the file is on disk |

## 4. Cache (`use laravel::cache; use laravel::prelude::*;`)

### 4.1 Rows

| PHP | Rust | Cite |
|---|---|---|
| `Cache::remember('k', 300, fn () => $x)` | `let v: T = cache::remember("k", 300.seconds(), async \|\| { Ok(x) }).await?;` (V14.2). The closure returns `laravel::Result<T>` and may borrow locals. `T: Serialize + DeserializeOwned`. An error from the closure caches nothing. Every key parameter is `&str`: a computed key is `&format!(..)` or `&key`. PHP treats a cached `null` as a miss; Rust caches `None` as a hit. Where the PHP closure can return `null`, write `let v: Option<T> = match cache::get::<T>(k).await? { Some(v) => Some(v), None => { let v = compute().await?; if let Some(x) = &v { cache::put(k, x, ttl).await?; } v } };` | `cache/cache.rs:508`, V14.2 |
| TTL as seconds, `now()->addMinutes(30)`, `addHours(n)` | A span: `300.seconds()`, `30.minutes()`, `n.hours()`. `ToSpan` is for `i8` to `i64` only, so declare TTL consts as `i64`. A `std::time::Duration` also works. A zero TTL deletes the key | `jiff/span.rs:3857`, `cache/cache/repository.rs:205` |
| `Cache::get('k')`, `cache()->get('k')` | `cache::get::<T>("k").await?` returns `Option<T>` (V14.2). Name the type. A stored value that does not fit `T` is an `Err`. `Cache::get($k, '')` becomes `.unwrap_or_default()` | `cache/cache.rs:347` |
| `Cache::put('k', $v, $ttl)` | `cache::put("k", &v, 10.minutes()).await?;` (V14.2) | `cache/cache.rs:399` |
| `Cache::forget('k')`, `has`, `pull` | `cache::forget("k").await?` (`bool`), `cache::has("k").await?`, `cache::pull::<T>("k").await?` (V14.2) | `cache/cache.rs:481`, `:360`, `:386` |
| `Cache::many(['a','b'])` | `cache::many::<T>(["a", "b"]).await?` returns `Vec<Option<T>>` in key order, one `T` for all keys. `SiteSetting.php:163` mixes two shapes: `T = serde_json::Value` and convert, or two `get` calls | `cache/cache.rs:373` |
| `Cache::add($k, 0, $ttl); Cache::increment($k)` (`PlacesBudget.php:39`) | `let used = cache::increment_or_add(&key, 1, ttl).await?;` returns the new `i64` (V14.2). Keep `used <= limit` | `cache/cache.rs:455` |
| `Cache::add($k, $v, $ttl)` alone | `cache::add(k, v, ttl).await?` returns `bool` (V14.2) | `cache/cache.rs:428` |
| `Cache::forever`, `rememberForever` (`PromiseIndexCache.php:55`, `WildlifeData.php:45`, `:61`) | `cache::put(KEY, v, 365.days()).await?`, or `cache::remember(KEY, 365.days(), async \|\| Ok(laravel::str::uuid().to_string())).await?`. PORT NOTE: an expired generation key only causes one rebuild. `Str::random(12)` is `laravel::str::random(12)` | V16, `laravel-rust-0.1.3/src/str.rs:23` |
| `Cache::flush()` | `cache::flush().await?` empties the store | `cache/cache.rs:579` |
| `Cache::lock('n', 20)->block(8, fn)` (`OgCardController.php:78`, `IndexNow.php:317`, `TierlistChangeDetector.php:26`, the job) | `cache::lock(&name, 20.seconds())?.block(8.seconds()).get(async \|\| { Ok(v) }).await` gives `laravel::Result<T>`. `lock()` is sync and fallible. A timeout is an `Err` with `e.is::<LockTimeout>()` (`use laravel::cache::LockTimeout`) and status 423. PHP `catch (LockTimeoutException)` becomes a `match` arm `Err(e) if e.is::<LockTimeout>() => None`. Where PHP does not catch it, keep `?` and write `PORT NOTE: lock timeout is a 423 error, not reported` | `cache/cache/lock.rs:407`, `:463` |
| `Cache::lock('n', 600)->get(fn)` (`UploadStaticMedia.php:89`) | `cache::lock("media:upload-static", 600.seconds())?.get(async \|\| ..).await?` gives `Option<T>`: `None` when another holder has it (PHP `false`). Released even when the closure fails | `cache/cache/lock.rs:139` |
| `DB::afterCommit(fn)` (`PromiseIndexCache.php:53`) | `db::after_commit(async move \|\| { ..; Ok(()) }).await?` with `use laravel::db`. Runs at once outside a transaction. The closure owns its captures | `docs/database.md#after-commit-work-from-business-logic` |

### 4.2 Stores and gotchas

| Topic | Rule |
|---|---|
| Stores | Tests use `memory` and each test has its own empty cache (V14.2). Production sets `CACHE_STORE=database`. The memory store is per process: the scheduler, the worker and the web server are separate processes, so `without_overlapping`, `on_one_runner` and job locks need `database`. `docs/cache.md#configuration` |
| Key prefix, value format | Rust stores JSON under `CACHE_PREFIX` (default from `APP_NAME`). PHP cache rows are never read. Cutover is out of this port (DECISIONS "Not in this port") |
| Tests | Drop the 51 `Cache::flush()` calls. `app.travel(11.minutes())` expires entries (V14.2) |

## 5. HTTP client (`use laravel::http::client;`)

### 5.1 Rows

| PHP | Rust | Cite |
|---|---|---|
| `Http::timeout(5)->get($url, ['q' => $q])` (24) | `client::get(url).query([("q", q)]).timeout(5.seconds()).await?` gives `Result<client::Response, client::Error>` (V14.3). `query` takes pairs of one value type, a `json!({..})`, or a struct (a `None` field is dropped). Use `json!` for mixed value types. The default timeout is 30 s | V14.3, `client/client/pending.rs:338`, `:466` |
| `Http::post($url, [..])` | `client::post(url).json(json!({ .. }))`. PHP posts an array as JSON by default, Rust needs `.json` | `pending.rs:375` |
| `asForm()->post($url, [..])` | `.form([("k", "v")])` | `pending.rs:389` |
| `withHeaders([..])`, one header | `.headers([("User-Agent", ua), ("Accept-Language", "ar,en;q=0.8")])`, `.header("x-key", v)` (V14.3) | `pending.rs:249`, `:274` |
| `withUserAgent($ua)`, `acceptJson()`, `withToken($t)` | `.user_agent(ua)`, `.accept_json()`, `.token(t)` (V14.3) | `pending.rs:308`, `:290`, `:295` |
| `attach('media', $bytes, $name)->post($url, $fields)` (`XApiClient.php:81`) | `.attach("media", Attachment::from_data(bytes, name)).form([("media_category", "tweet_image")])` with `use laravel::http::client::Attachment` | `client/client/attachment.rs:57`, `pending.rs:446` |
| `->retry(1, 500)` (`TransitKmlImportService.php:73`), `->retry(2, 500)` (`ExternalSheetCache.php:78`) | `.retry(1, 500.milliseconds())`, `.retry(2, 500.milliseconds())`. `times` counts attempts in both stacks. `retry` also turns a non-2xx answer into `Err(client::Error::Status(..))` after the last attempt, as PHP throws `RequestException` | `pending.rs:549` |
| `->throw()` | `.ensure_successful()` on the request, or `response.ensure_successful()?` | `pending.rs:578`, `response.rs:130` |
| `Http::pool(fn ($pool) => array_map(..))` (`PoiSearch.php:218`) | `let results: Vec<_> = stream::iter(urls).map(\|u\| client::get(u).timeout(8.seconds()).send()).buffered(n).collect().await;` with `use laravel::stream::{self, StreamExt}`. Each element is `Result<Response, client::Error>`, so one dead upstream stays one element. `n = urls.len()` for a full fan out | `laravel-rust-0.1.3/src/stream.rs`, `pending.rs:599` |
| `$r->status()`, `ok()`, `successful()`, `failed()`, `serverError()`, `clientError()` | `r.status()` is a `StatusCode`: compare `r.status() == 429`, print `r.status().as_u16()` (V14.3). `ok()` is `r.status() == 200`. `successful()`, `failed()`, `server_error()`, `client_error()` | `client/client/response.rs:47` to `74` |
| `$r->body()`, `$r->json()`, `$r->json('data.id')`, `$r->header('x')` | `r.text()` (`Cow<str>`), `r.bytes()`. Typed: `let f: Forecast = r.json()?;` (V14.3). PHP `json()` gives `null` for a body that is not JSON, Rust gives `Err`: where PHP read it loosely write `let v = r.json::<serde_json::Value>().unwrap_or(serde_json::Value::Null);`. A dotted path `'weather.0.icon'` is `v.pointer("/weather/0/icon")`. `r.header("x")` is `Option<&str>` | `response.rs:94` to `112` |
| `catch (ConnectionException)` | `Err(client::Error::Connection(_))`. Timeout: `e.is_timeout()`. The enum is `#[non_exhaustive]`, so a `match` needs a `_` arm. A 4xx or 5xx is `Ok(response)` unless `retry` or `ensure_successful` is set (V14.3) | `client/client/error.rs:37`, `:68` |

### 5.2 Options PHP sets that the builder lacks

`configure_transport` takes `impl Fn(reqwest::ClientBuilder) -> reqwest::ClientBuilder + Send + Sync + 'static` and builds a transport for that request only (`pending.rs:515`). Import reqwest as `use laravel::http::client::reqwest;`. Put every transport option of one request in one closure.

| PHP | Rust |
|---|---|
| `connectTimeout(n)` (5 sites, section 1) | `.configure_transport(move \|t\| t.connect_timeout(std::time::Duration::from_secs(n)))` (`reqwest/async_impl/client.rs:1475`). `n: u64`. The client default is 10 s |
| `withoutRedirecting()` (3) | `.configure_transport(\|t\| t.redirect(reqwest::redirect::Policy::none()))` (`client.rs:1392`) |
| `withOptions(['curl' => [CURLOPT_RESOLVE => ["host:443:ip"]]])` | `let (host, addr) = (host.clone(), std::net::SocketAddr::new(ip, 443));` then `.configure_transport(move \|t\| t.resolve(&host, addr))` (`client.rs:2308`). The closure owns its captures. `CheckAbroadLinks.php:84` adds the option only when `resolve` is set: build the closure with an `Option` and `match` inside it |
| `withOptions(['progress' => throw above MAX_BYTES])` (`SafeRemoteImageFetcher.php:73`) | `let resp = client::get(url).timeout(8.seconds()).stream().await?; if !resp.successful() { return Ok(None); } let mut s = resp.chunks(); let mut body = Vec::new(); while let Some(c) = s.try_next().await? { body.extend_from_slice(&c); if body.len() > MAX_BYTES { return Ok(None); } }` with `use laravel::stream::TryStreamExt`. While streaming, `timeout` limits each wait for the body, not the whole body (`client/client/stream.rs:23`). For the PHP total limit wrap the block in `async { ..; Ok::<_, laravel::Error>(Some(body)) }` and await `laravel::task::timeout(8.seconds(), block)`: the outer `Err` is the timeout (504), the inner `Result` is the block's. Treat both as the PHP `catch` (`core/task.rs:130`) |
| OAuth 1.0a header (`XApiClient::authorizationHeader`) | NO EQUIVALENT. Hand-written HMAC-SHA1 with the `hmac` and `sha1` crates of `Cargo.toml`, then `.header("authorization", h)`. See the crates appendix |

### 5.3 Test fakes (`let http = client::fake();` keep the handle alive until the end of the test)

| PHP | Rust |
|---|---|
| `Http::fake(['host/*' => Http::response($arr, 200)])` | `client::fake().with("host/*", json!({..}))` (V14.3). Another status: `.with("host/*", 503)` or `client::response().status(201).json(arr)`. First matching pattern wins (`client/client/fake.rs:133`) |
| `Http::fake(fn () => throw new ConnectionException)`, `Http::failedConnection()` | `.with("*", client::failed_connection())` (`fake.rs:97`) |
| `Http::fakeSequence()->push(..)`, `Http::sequence()` | `client::sequence().push(a).push(b).when_empty(c)`. An empty sequence without `when_empty` fails the request (`fake.rs:347`) |
| `Http::preventStrayRequests()` | `.prevent_stray_requests()` (V14.3) |
| `Http::assertSent(fn ($req) => ..)`, `assertNotSent`, `assertSentCount`, `assertNothingSent` | `http.assert_sent(\|r\| r.url() == "https://host/path?q=x" && r.has_header("x", "v"))` (V14.3). `r.url()` has the query string. `r.method() == laravel::http::Method::POST`, `r.data()["k"] == "v"`. `assert_not_sent`, `assert_sent_count(n)`, `assert_nothing_sent()` |
| `Http::recorded()` | `http.recorded()` gives `Vec<(Request, Response)>` (`fake.rs:166`) |
| Unmatched URL | Rust answers an empty `200` (`fake.rs:18`). PHP sends a real request. Port the test as it is with `PORT NOTE: unmatched URL is a fake 200` |
| Two or more `Http::fake([..])` in one test (`beforeEach` plus the test body) | PHP merges them. Rust records into the newest fake only (`core/testing/fake_stack.rs:5`). Build ONE `client::fake()` chain per test with all patterns in PHP order: `beforeEach` patterns first |

## 6. Events, listeners, observers

The app has no `event()` call, no `Event::listen` and no listener class. It has 1 broadcast event (section 7), 9 observers and 10 closure registrations.

| PHP | Rust | Cite |
|---|---|---|
| `Poll::observe(PollObserver::class)` with `created`, `updated`, `deleted` (9 files in `app/Observers/IndexNow/`) | File `src/observers/index_now/poll_observer.rs`, a module. One function per PHP method, with the PHP name. DECISION: `#[listener(at_dispatch)]` on each, because PHP ran observers inside the write: `#[listener(at_dispatch)] pub async fn created(event: Event<Created<Poll>>) -> laravel::Result<()>`. `updated` takes `Event<Updated<Poll>>`, `deleted` takes `Event<Deleted<Poll>>`. `IndexNow` is a module, so the body calls `crate::services::index_now::index_now::queue(..)`. The private `pathFor` stays a private `fn`. Imports: `use laravel::event::{Event, listener}; use laravel::model::{Created, Deleted, Updated};` | V14.5, `docs/events.md#running-listeners-in-the-transaction`, `docs/models.md#events` |
| `$poll->getOriginal('is_active')` | `*event.changes.old(Poll::is_active)` (`&T` of the row before the update, changed or not). `event.model` is the new row | `db/model/lifecycle.rs:270` |
| Soft-deleted `Promise`, `GovApp` | DECISION: `trash()` dispatches `Deleted`, so the `deleted` listener runs as in PHP | DECISIONS "Database" |
| `Model::saved(fn)`, `Model::deleted(fn)` (`AppServiceProvider.php:80` to `87`) | In `rust/src/app.rs`, inside `.with_events(\|events, _config\| { .. })`, one call per event: `events.listen(async \|_: Event<Created<Promise>>\| crate::services::promises::promise_index_cache::flush().await);` `saved` is `Created` plus `Updated`, so three calls per model (`Created`, `Updated`, `Deleted`). Models `Promise`, `PromiseUpdate`, `PromiseSpeaker`, `PromiseSector` call `promise_index_cache::flush()`. `HouseMember2026` calls `crate::models::house_member2026::HouseMember2026::forget_roster_cache()`. 15 calls, no loop: PORT NOTE: Rust cannot loop over types. `events.listen` runs after commit inside a transaction: PORT NOTE. Never also mark these `#[listener]` (they would run twice). The app.rs owner adds them | `docs/events.md#registering-listeners` |
| `Event::fake([X::class])`, `Event::assertDispatched(X::class, fn)` | `let events = event::fake().only::<X>();` then `events.assert_dispatched_where::<X>(\|e\| ..)` (V14.5). Fields the closure reads must be `pub` | `events/event/fake.rs:91`, `:162` |

Gotchas: a listener without `at_dispatch` inside a transaction runs after commit and is dropped on rollback. Query-level writes (`query().update`, `.delete`, `insert`, `upsert`) fire no event in both stacks (V0.22). A listener's `Err` becomes the write call's error (`docs/events.md#failures-and-cancellation`). Model `Hooks` belong to the models appendix, not to observers.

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

Dispatch: `GuessWhoStateEvent { .. }.dispatch().await?;` (V14.5) replaces `broadcast(new GuessWhoStateEvent(..))`. The PHP call has no `toOthers()`. Every `pub` field that is not skipped is in the payload and must be `Serialize` (`docs/broadcasting.md#the-payload`). `immediately`: `qmac/event.rs:107`. `skip`: `qmac/event.rs:177`. Room codes may contain only `A-Za-z0-9_-=@,.;`, and a `.` splits channel segments (`http/broadcast/mod.rs:123`). UNVERIFIED by V18: no broadcast was probed.

Test: `Event::fake([GuessWhoStateEvent::class])` becomes `let events = event::fake().only::<GuessWhoStateEvent>();`. An event fake does not publish (`docs/broadcasting.md#testing`).

### 7.2 Channels and auth (`routes/channels.php` to `src/routes/channels.rs`, signature `pub fn routes(channel: &mut Channels)` with `use laravel::broadcast::Channels`)

| PHP | Rust | Cite |
|---|---|---|
| `Broadcast::channel('App.Models.User.{id}', fn ($user, $id) => (int) $user->id === (int) $id)` | `channel.private("App.Models.User.{id}", user_channel);` with `async fn user_channel(Params(id): Params<i64>, user: Authenticated<User>) -> bool { user.id == id }`. `Authenticated` denies guests with 403 before the callback | `http/broadcast/channels.rs:137` |
| `Broadcast::channel('guesswho.{roomCode}', fn (?object $user, $roomCode) => array\|false)` | `channel.presence("guesswho.{room_code}", guess_who_room);` Take `Params(room_code): Params<String>`, `auth: Auth<User>` (optional user, `auth.user().await?`, V0.3) and `request: Request` last (header `X-Guess-Who-Session-ID`). Return `laravel::Result<Option<Member>>`: `Ok(Some(Member::new(id, json!({..}))?))` or `Ok(None)` for 403. `use laravel::broadcast::Member` | `channels.rs:41`, `:167`, `:371` |
| `GuessWhoController::authenticateBroadcasting` (hand-signs with `hash_hmac('sha256', ..)`) | Keep the route, its Arabic error bodies and its hand signing. `grant` is `pub(crate)` in the facade (`laravel-rust-0.1.3/src/broadcast.rs`), do not call it. Sign with `php::hmac_sha256_hex` (crates appendix section 4) over `socket_id:channel_name:channel_data`. Key and secret: `let config = laravel::config();` first (V0.16), then `match config.broadcasting.connection("reverb") { Ok(ConnectionConfig::Reverb(s)) => (s.key.clone(), s.secret.clone()), _ => .. }` with `use laravel::config::broadcasting::ConnectionConfig`. `connection` returns `Result<&ConnectionConfig, String>`. The enum is `#[non_exhaustive]` | `core/config/broadcasting.rs:83`, `:99`, `:127` |
| `channels: __DIR__.'/../routes/channels.php'` | `routing.channels(routes::channels::routes)` in `app.rs`, already there | `channels.rs:471` |

## 8. Jobs (`app/Jobs/PostTierlistChangeToX.php`)

### 8.1 Rows

| PHP | Rust | Cite |
|---|---|---|
| `class X implements ShouldQueue { use Queueable; }` with a ctor | `use laravel::queue::{Queueable, job};` then `#[derive(Queueable)] pub struct PostTierlistChangeToX { pub post_id: String, pub poll_id: String }` plus `#[job(..)] impl PostTierlistChangeToX { async fn handle(self) -> laravel::Result<()> { .. } }` (V14.6). File `src/jobs/post_tierlist_change_to_x.rs` | V14.6 |
| `$tries = 5; $timeout = 45; backoff(): [60, 300, 900, 3600]` | `#[job(tries = 5, timeout = 45.seconds(), backoff = [60.seconds(), 300.seconds(), 900.seconds(), 3600.seconds()])]`. A timeout cancels at the next `.await` | `docs/queues.md#retries-and-timeouts` |
| `handle(XApiClient $client)` | `XApiClient` is a module: no parameter, call `crate::services::x_api_client::verify_expected_user().await?` in the body. A singleton would be `name: Inject<T>` after `self` | `docs/queues.md#creating-jobs` |
| `X::dispatch($a, $b)` | `PostTierlistChangeToX { post_id, poll_id }.dispatch().await?;` (V14.6). `.on_queue("q")`, `.delay(10.minutes())` chain before `.await`. `dispatchSync` is `.dispatch_sync().await?` | `docs/queues.md#dispatching-jobs` |
| `failed(?Throwable $e)` with `report($e)` | `async fn failed(self, error: &laravel::Error) -> laravel::Result<()>` and `laravel::report(error.clone())`. `failed` gets a fresh copy of the job | `docs/queues.md#handling-failures`, `core/error.rs:926` |
| `throw $e` to retry, `report($e); return;` to stop | `return Err(e.into())` retries (up to `tries`). `laravel::report(e); return Ok(())` stops. `attempt.fail(error)` fails at once (`attempt: &Attempt` parameter) | `docs/queues.md#releasing-deleting-and-failing` |
| `Queue::fake()`, `assertPushed(X::class, fn)`, `assertNothingPushed` | `let queue = queue::fake();` then `queue.assert_pushed_where::<X>(\|j\| j.post_id == ..)`, `assert_nothing_pushed()`. One attempt: `app.job(X { .. }).await.assert_succeeded()` (V14.6) | V14.6 |

### 8.2 Differences that bite

- PHP `after_commit` is `false`, so a job dispatched inside `DB::transaction` is pushed at once. Rust waits for the commit and drops the job on rollback. DECISION: one `PORT NOTE` where PHP dispatched inside a transaction. The only site (`TierlistSocialOutbox::relayPending`) is outside one.
- A job field added later needs `#[serde(default)]` (`docs/queues.md#job-names`).
- Not used by the app, do not port: chains, batches, `afterCommit`, `dispatchAfterResponse`, `defer()`.

### 8.3 `ShouldBeUnique` (`uniqueFor = 300`, `uniqueId = postId`): NO EQUIVALENT

Hand-written. `impl PostTierlistChangeToX { fn unique_key(post_id: &str) -> String { format!("laravel_unique_job:post-tierlist:{post_id}") } }` in a plain `impl` block next to the `#[job]` one. At the dispatch site: `if cache::add(&PostTierlistChangeToX::unique_key(&id), true, 300.seconds()).await? { PostTierlistChangeToX { .. }.dispatch().await?; }`. PHP frees the key when the job finishes or fails for good, not between retries: in `handle`, `cache::forget(&Self::unique_key(&self.post_id)).await?;` before each `return Ok(())` and at the end (not before a `return Err(..)`); in `failed`, always. The 300 s TTL frees a key that a crash left.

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
// in the #[job] impl: fn middleware(&self) -> impl IntoMiddleware { without_overlapping(format!("laravel-queue-overlap:tierlist-social-poll:{}", self.poll_id)) }
// with `use laravel::queue::IntoMiddleware;`
```

Citations: `docs/queues.md#defining-middleware`, `#assigning-middleware-to-jobs`, `cache/cache/lock.rs:107`, `:194`. PHP `shared()` prefixes the key with `laravel-queue-overlap:`, so it differs from the key `handle` locks (`tierlist-social-poll:{id}`). Keep them different: with one key, `handle`'s `block(10)` waits on the middleware's own lock and ends in `LockTimeout`. A lock taken with `acquire` is not released on drop or panic, so keep the 120 s expiry. UNVERIFIED: no queue middleware was probed (V18).

## 9. Schedule (`routes/console.php` goes to `src/console/schedule.rs`, DECISIONS "Structure")

All 9 entries. Times are UTC in both stacks. `withoutOverlapping(N)` takes minutes in PHP: `without_overlapping_for(N.minutes())`. `onOneServer()` is `on_one_runner()`. Both need the shared `database` cache store. The production `if` becomes `.environments(["production"])` on each task. `schedule.command(..)` runs the command in a fresh process. The skeleton's `inspire` task in `src/console/mod.rs` goes away with that file, which `modgen.py` rewrites.

```rust
use laravel::prelude::*;
use laravel::schedule::{self, Schedule};

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
  // production only (routes/console.php:15 to 33)
  schedule.command("backup:clean").daily_at("01:00").environments(["production"]);
  schedule.command("backup:run --only-db").every_six_hours().environments(["production"]);
  schedule.command("population:update-climate").hourly().environments(["production"]);
  schedule
    .command("tierlist:detect-rank-changes")
    .every_five_minutes()
    .without_overlapping_for(10.minutes())
    .on_one_runner()
    .environments(["production"]);
  schedule
    .command("indexnow:submit")
    .every_five_minutes()
    .without_overlapping_for(10.minutes())
    .on_one_runner()
    .environments(["production"]);
  schedule
    .command("abroad:check-links")
    .monthly_on(1, "04:00")
    .without_overlapping_for(60.minutes())
    .on_one_runner()
    .environments(["production"]);
  // every environment
  schedule.command("hotels:sync").cron("0 3 */2 * *");
  schedule.command("guesswho:prune").daily();
  schedule.command("accounts:purge-deleted").daily().without_overlapping_for(30.minutes());
}
```

Citations: V14.7 (`#[schedule::tasks]`, `command`), `sched/schedule/frequencies.rs:26` (`cron`), `:107`, `:172`, `:197`, `:202`, `:207`, `:273`; `sched/schedule/task.rs:192` (`on_one_runner`), `:231`, `:260`. A command that is not registered stops the application from starting, even when `.environments` would skip it (`sched/schedule/task.rs:456`, `sched/schedule/mod.rs:246`). So `backup:run` (with an `--only-db` flag) and `backup:clean` must exist in the same build (11.4). A scheduled command needs no `.name(..)`. Ops: cron runs `./app schedule:run` every minute, the worker runs `./app queue:work`.

## 10. Console commands

### 10.1 Signature mapping (`docs/console.md#arguments-and-options`, V14.7)

File `src/console/<snake>.rs`. Function form, found by its attribute. Name the function `handle`, like the PHP method. The macro needs an `async fn` and a plain identifier for each argument (`laravel-rust-macros-0.1.3/src/command.rs:137`, `:193`). Imports: `use laravel::console::{Console, command};` and `use laravel::container::Inject;` when a singleton is injected.

| PHP signature | Rust parameter |
|---|---|
| `name` | `#[command("name")]`. The PHP `$description` is the `///` doc comment of the function |
| `{id}` | `id: i64` (or `String`, `PathBuf`) |
| `{id?}` | `id: Option<String>` |
| `{year=1448}` | `#[arg(default_value_t = 1448)] year: i64` (`{hijriYear=1448}` becomes `hijri_year`, still positional) |
| `{ids*}`, `{path?*}` | `#[arg(required = true)] ids: Vec<String>` for `*`, plain `Vec<String>` for `?*` |
| `{--dry-run}`, `{--all}` | `#[arg(long)] dry_run: bool` (clap writes `--dry-run`) (V14.7) |
| `{--table=}`, `{--path=}` | `#[arg(long)] table: Option<String>` |
| `{--days=7}` | `#[arg(long, default_value_t = 7)] days: i64` (V14.7) |
| `{--slug=*}` | `#[arg(long)] slug: Vec<String>` (`--slug a --slug b`) |
| `{--x : help text}` | `///` doc comment on the parameter (V14.7) |
| `handle(Service $s)` | `s: Inject<Service>` for a singleton, `c: Section<Config>`, `console: &mut Console`, in any order. A module service is no parameter |

Gotchas: PHP `(int) $this->option('days')` gives 0 for junk; clap rejects junk with exit 2. Port `max(1, (int) ..)` as `days.max(1)`. `--quiet`, `--verbose` and `--no-interaction` are built in.

### 10.2 Output, exit codes, tests

| PHP | Rust | Cite |
|---|---|---|
| `$this->info(m)` (40), `warn` (14), `error` (43) | `console.info(m)`, `console.warn(m)`, `console.error(m)`. `impl AsRef<str>`, so pass `format!(..)`. They write to STDERR, PHP wrote to stdout. `console.error` does not fail the command | `cons/output.rs:431`, `:464`, `:472`, V14.7 |
| `$this->line(m)` (23), `newLine()` | `console.line(m)`, `console.new_line()`. STDOUT. `line` writes the text as given: PHP `<info>` style tags would print literally | `cons/output.rs:381`, `:424` |
| `$this->table($headers, $rows)` (2) | `console.table(["A", "B"], rows)`. The headers and each row are arrays `[C; N]` of the header length; `rows` may be a `Vec<[String; N]>`. A `Vec<String>` row does not compile | `cons/output.rs:626` |
| `$this->output->write($json)` (`ExportWildlife`) | `console.line(json)`. PORT NOTE: adds one trailing newline. `print!` would bypass the test capture | `cons/output.rs:381` |
| `return self::SUCCESS` (27), `FAILURE` (40) | Return type `laravel::Result<u8>`: `Ok(0)`, `Ok(1)`. A PHP `handle` with no return value returns `laravel::Result<()>` (V14.7). `Err(e)` prints, reports and exits 1 | `docs/console.md#exit-status` |
| `$this->argument('x')`, `option('x')` | the parameter | |
| `confirm`, `ask`, `choice`, progress bars, `$this->call` | Not used by the 27 commands | |
| `$this->artisan('x --days=3')->assertSuccessful()` (99) | `app.command("x --days=3").await.assert_successful()` (V14.7). Paths with spaces: `app.command_args(["x", path])`. `assertFailed` is `assert_failed()`, `assertExitCode(n)` is `assert_exit_code(n)`. `expectsOutput` is `assert_output_contains` (line, table) or `assert_error_output_contains` (info, warn, error) | `laravel-rust-0.1.3/src/testing/console.rs:69`, `:333` |

Commands run their real side effects in tests. `task::background` work is not awaited in tests.

### 10.3 The 27 commands (one-line port plans)

| Command (file) | Plan |
|---|---|
| `answers:card-status {answer_id?}` (`AnswersCardStatus`) | `Option<String>`, newest first query, `console.table` |
| `search:backfill-fold {--table=}` (`BackfillSearchFold`) | `Option<String>`, loop queries |
| `abroad:check-links {--slug=*}` (`CheckAbroadLinks`) | `Vec<String>`, `client::get(url).headers(..).timeout(20.seconds())` plus one `configure_transport` (connect 10 s, no redirects, optional resolve), 5.2 |
| `tierlist:detect-rank-changes` (`DetectTierlistRankChanges`) | `Inject<TierlistChangeDetector>` and the other ctor services, scheduled |
| `wildlife:export {--stdout}` (`ExportWildlife`) | `console.line(json)` or `tokio::fs::write` |
| `govtcvs:import-research {--path=} {--dry-run}` (`ImportGovtCvsResearch`) | `Option<String>`, `bool`, `console.table` |
| `promises:import-research {path?} {--dry-run}` (`ImportPromisesResearch`, 326 lines) | `Option<String>`, `bool`, `console.table`, port in one piece |
| `indexnow:submit {--all} {path?*}` (`IndexNowSubmit`) | `bool` and `Vec<String>`, calls the `index_now` module |
| `tierlist:migrate-to-r2 {--dry-run}` (`MigrateTierlistAssetsToR2`) | `storage::disk("r2")?.put`, local files read with `tokio::fs` |
| `wildlife:mirror-images {--write} {--dry-run}` (`MirrorWildlifeImages`) | `client::get(..).user_agent(..)`, `put` to R2 |
| `og:doctor` (`OgDoctor`) | `renderer: Inject<CardRenderer>`, time with `std::time::Instant` |
| `answers:post-card {image} {meta}` (`PostAnswerCard`) | two `PathBuf` arguments, `x_api_client` module functions |
| `tierlist:post-card {image} {caption}` (`PostTierlistCard`) | two `PathBuf` arguments, `x_api_client` module functions |
| `prayer:imsakiya {hijriYear=1448}` (`PrayerImsakiya`) | positional `#[arg(default_value_t = 1448)] hijri_year: i64`, `client::get(..).query(..).timeout(15.seconds())`, `tokio::fs::write` of the JSON under `resources/data/imsakiya/` |
| `guesswho:prune {--days=7} {--lobby-hours=24}` (`PruneGuessWhoRooms`) | Section 13, the worked example |
| `media:pull {--module=}` (`PullStaticMedia`) | `Option<String>`, `client::get(..).timeout(120.seconds())`, `tokio::fs::write`. Path segments via `.url_parameters([..])` (`pending.rs:362`) |
| `accounts:purge-deleted {--dry-run}` (`PurgeDeletedAccounts`) | `bool`, `console.line` per row, `Inject<AccountDeletion>`. The PHP description embeds `AccountDeletion::GRACE_DAYS`: write the number into the `///` text, PORT NOTE |
| `answers:release-card {answer_id}` (`ReleaseAnswerCard`) | `answer_id: String` |
| `syofficial:repair-socials {--dry-run}` (`RepairSyOfficialSocials`) | `bool`, JSON value rewrite with `serde_json` |
| `places:reprocess-photos {--place=}` (`ReprocessPlacePhotos`) | `Option<String>`, `place_image_service` module functions |
| `places:sanitize-originals {--dry-run} {--place=}` (`SanitizePlacePhotoOriginals`) | `bool`, `Option<String>`, ordered by id |
| `datasets:seed-once {dataset?*}` (`SeedDatasetsOnce`) | `Vec<String>`, empty means all, exit 1 if any failed |
| `hotels:sync` (`SyncHalaSyriaHotels`) | `Inject<HalaSyriaService>`, `laravel::report(e)` then `Ok(1)` on error |
| `population:update-climate` (`UpdateSyriaClimate`) | no arguments, `tracing::info!` and `error!` with fields. Check the PHP returns for the return type |
| `geojson:upload-to-r2 {--dry-run}` (`UploadGeojsonToR2`) | `bool`, `storage::disk("r2")?.put` |
| `media:upload-static {--module=} {--dry-run}` (`UploadStaticMedia`) | `cache::lock("media:upload-static", 600.seconds())?.get(async \|\| ..)`; `None` means another run holds it. `listContents` with ETags: 11.2 |
| `tierlist:x-status` (`VerifyTierlistXAccount`) | `x_api_client` module, errors via `console.error`, `Ok(1)` |

`backup:run` and `backup:clean` are not among the 27. They are hand-written (11.4).

## 11. Storage, process, logging, tracing, metrics, backup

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
  // PHP env('A', env('B'))
  let or = |a: &str, b: &str| {
    let v = get(a);
    if v.is_empty() { get(b) } else { v }
  };
  let backup = r2(
    get("R2_BACKUP_BUCKET"),
    or("R2_BACKUP_ACCESS_KEY_ID", "R2_ACCESS_KEY_ID"),
    or("R2_BACKUP_SECRET_ACCESS_KEY", "R2_SECRET_ACCESS_KEY"),
  );
  filesystems.add_disk("r2-backups", backup);
  filesystems
}
```

`MEDIA_DISK` (`config('filesystems.media_disk')`) is not a framework key: a `#[derive(Debug, Clone, Section)]` struct with `#[env("MEDIA_DISK", default = "public")] pub disk: String` (V14.1), then `storage::disk(&media.disk)?`. The `s3` disk is unused. Citations: `docs/filesystem.md#s3-compatible-disks`, `docs/configuration.md` (`#[config::section] fn x(env: &Env)`), `core/config/filesystems.rs:71`, `:93`, `:140`, `:243` to `279`. Needs the `s3` feature (section 3). UNVERIFIED: S3 disks were not probed (V18).

### 11.2 Rows (`use laravel::storage;`)

| PHP | Rust | Cite |
|---|---|---|
| `Storage::disk('r2')` | `storage::disk("r2")?` (sync, returns `Disk`) (V14.4). A variable name: `storage::disk(&name)?` | `http/storage.rs:248` |
| Return values (every PHP disk has `'throw' => false`) | PHP `put` returns `false` and `get` returns `null` instead of throwing. Where PHP checks the result (`AvatarService.php:28`, `PlaceImageService.php:154`), write `if disk.put(..).await.is_err()`. Where PHP ignores it, keep `?` and add `PORT NOTE: PHP ignored a failed write`. A missing file on `get` is an `Err` with `e.is::<storage::NotFound>()` | `http/storage/disk.rs:320` |
| `$disk->put($path, $bytes[, 'public'])` (15) | `disk.put(path, bytes).await?` (`&str`, `String`, `Vec<u8>`, `Bytes`) (V14.4). The visibility argument is dropped: the framework never sets object ACLs. PORT NOTE | `disk.rs:232` |
| `$disk->put($key, fopen($abs, 'r'))` | `disk.put(key, tokio::fs::read(&abs).await?).await?`. Large files: `disk.write_stream(key, stream)` | `disk.rs:213` |
| `put` options `['ContentType' => ..]`, `['CacheControl' => ..]` (`MirrorWildlifeImages.php:97`, `UploadStaticMedia.php:149`, `:172`) | The S3 disk sets `Content-Type` from the key's extension (`http/storage/s3.rs:212`). `CacheControl`: NO EQUIVALENT. Write `TODO(port): Cache-Control not set on the R2 object` at the call | |
| `$disk->putFileAs($dir, $uploadedFile, $name[, 'public'])` (6) | `disk.put_file_as(dir, &file, name).await?` returns the path `String` (`file: &UploadedFile`). `$file->storeAs($dir, $name, $disk)` is `file.store_as(dir, name).disk("x").await?` | `disk.rs:286`, `http/http/upload.rs:108` |
| `$disk->get($p)`, `exists`, `delete` | `disk.get(p).await?` (`Bytes`, max 8 MiB), `disk.exists(p).await?`, `disk.missing(p).await?`, `disk.delete(p).await?` (returns `()`; a missing file is `Ok`) (V14.4). Never `delete([a, b])`: loop | `disk.rs:320`, `:412`, `:489` |
| `$disk->url($p)` (8) | `disk.url(p).await?` (async, fallible). R2 gives `R2_URL/<p>`. UNVERIFIED (V18) | `http/storage/web.rs:186` |
| `$disk->url('')` (`CardImages.php:167`) | NO EQUIVALENT, an empty path is `InvalidPath`. `disk.url("x").await?` then `trim_end_matches('x')` | `disk.rs:978` |
| `$disk->path('')`, `path($rel)` (`CardImages.php:138`) | NO EQUIVALENT. `laravel::config().app.storage_path("app/public").join(rel)` | `core/config/app.rs:63` |
| `$disk->files($dir)` (`AvatarService.php:68`) | `use laravel::stream::TryStreamExt; let mut f: Vec<String> = disk.files(dir).try_collect().await?; f.sort();` PHP sorts by path; Rust does not promise an order | `disk.rs:697` |
| `$disk->listContents('static', true)` with `fileSize()` and the `ETag` (`UploadStaticMedia.php:195`) | `disk.all_files("static")` collected as above, then `disk.size(&p).await?` per file. ETag: NO EQUIVALENT (`Metadata` has `size`, `content_type`, `last_modified` only). Leave the hash map empty, so the PHP code falls back to sizes: `PORT NOTE: no ETag, sizes only` | `disk.rs:445`, `:704`, `:19` |
| `File::put`, `File::move`, `File::ensureDirectoryExists`, `File::exists`, `File::isDirectory` | `tokio::fs::write(p, bytes).await?`, `tokio::fs::rename(a, b).await?`, `tokio::fs::create_dir_all(d).await?`, `tokio::fs::try_exists(p).await.unwrap_or(false)`, `tokio::fs::metadata(p).await.is_ok_and(\|m\| m.is_dir())` | tokio `fs` feature is on |
| `File::delete($p)` | `let _ = tokio::fs::remove_file(&p).await;` PHP returns `false` and never throws | |
| `File::glob(dirname($f).'/'.$key.'@*.'.$fmt)` (`CardCache.php:58`) | No glob crate. Loop `tokio::fs::read_dir(dir).await?` with `next_entry().await?` and keep names with `starts_with(&format!("{key}@"))` and `ends_with(&format!(".{fmt}"))`. `filemtime` is `entry.metadata().await?.modified()?` | |
| `File::allFiles($abs)` (`UploadStaticMedia.php:115`, `MigrateTierlistAssetsToR2.php:64`) | `storage::build(LocalDisk::new(abs))?.all_files("").try_collect::<Vec<String>>().await?`, drop paths with a segment starting with `.`, then `sort()`. Rust skips symlinks, PHP does not: PORT NOTE. `base_path('public/..')` and `public_path(..)` are `laravel::config().app.base_path.join("public/..")` and `laravel::config().app.public_path(..)`: the Rust base path is `rust/`, and `rust/public` links to the shared `public/` | `http/storage.rs:277`, `core/config/app.rs:52`, `:69` |
| S3 `listObjectsV2` with a continuation token (`AssetUploadController.php:86`) | DECISION: `disk.all_files(prefix)` and slice the sorted list in memory | |
| `Storage::fake('public')`, `$disk->assertExists` | `let disk = storage::fake("public")?;` before the app resolves the disk, then `disk.assert_exists(p).await`, `assert_missing`, `assert_contents` (V14.4). A fake of an S3 disk returns app URLs, so a test that asserts an `R2_URL` string must change | V14.4, `http/storage/testing.rs:35` |

The `public` disk is served at `/storage` (`core/config/filesystems.rs:61`), so no `storage:link`.

### 11.3 Process, logging, tracing

| PHP | Rust | Cite |
|---|---|---|
| `Process::path(base_path())->timeout(10)->input($json)->run([$node, 'scripts/og/render.mjs', '--out', $out])` (`NodeCardRenderer.php:28`) | `let r = Process::new([node.as_str(), "scripts/og/render.mjs", "--out", out.as_str()]).path("..").timeout(secs.seconds()).input(json).run().await;` with `use laravel::process::Process`. `node` and `secs: i64` from the `seo.cards` config section (defaults `"node"` and 10). The default working directory is the Rust base path `rust/`, and `scripts/og/` is in the checkout root, so `.path("..")` (relative to the base path): `PORT NOTE: script is one level up`, `TODO(port): production path of scripts/og`. `run` is `Err` on a timeout (`ProcessTimedOut`) or a missing binary, `Ok` with a non-zero exit. Then `r.failed()`, `r.error_output()` (`Cow<str>`), `r.exit_code()` (`Option<i32>`). `tempnam` is a path under `std::env::temp_dir()` with `laravel::str::random(8)`. UNVERIFIED (not probed) | `sched/process/mod.rs:104`, `:155`, `:172`, `:249`, `:309`, `sched/process/result.rs:42` to `66` |
| `Log::warning('m', ['error' => $e->getMessage()])` (22) | `tracing::warn!(error = %e, "m");` One macro per level: `error!`, `warn!`, `info!`. `%x` is `Display`, `?x` is `Debug`. A bare field takes a number, string or bool (V14.8) | V14.8, `docs/logging.md#structured-fields` |
| `Log::error($m, ['exception' => $e])` | `tracing::error!(error = %e, "{m}");` | |
| `Log::info("Done {$city->city_name}")` | `tracing::info!("Done {}", city.city_name);` | `docs/logging.md#writing-log-messages` |
| `Log::info('x', ['status' => $s, 'count' => $n])` | `tracing::info!(status = s, count = n, "x");` Dotted names work: `post.id = 1` (V14.8) | |
| `report($e)` (25) | `laravel::report(e)`: `e: impl Into<laravel::Error>`, owned. Logs at `error` and runs reporters; skips 4xx style errors and `dont_report` types | `core/error.rs:926` |
| `LOG_CHANNEL`, `LOG_LEVEL` | Deploy settings, not code: `LOG_CHANNEL=stderr,daily`, `LOG_LEVEL=info`, `LOG_DAILY_LEVEL=warn`, `LOG_DAILY_DAYS` (default 14), `LOG_FORMAT=json` | `docs/logging.md#configuration` |
| `Log::spy()`, `Log::shouldHaveReceived('warning')` (2, `AdminAuditTest.php:113`) | NO EQUIVALENT. Copy the capture helper of the framework's tests: `tracing_subscriber::fmt().json().with_writer(buffer).finish()` set with `tracing::subscriber::set_default`, then read the JSON lines. UNVERIFIED: `tracing_subscriber` is not a direct dependency | `fwtests/support/mod.rs:232` |

Sentry, by DECISION: no Sentry crate. `\Sentry\Laravel\Integration::handles($exceptions)` (`bootstrap/app.php:130`) has no code port. The `opentelemetry` feature exports traces over OTLP, and a failed span carries the error's summary and `error.type`; log lines inside a span are span events (`docs/tracing.md#whats-traced`, `#your-own-spans`). Deploy sets `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `OTEL_EXPORTER_OTLP_TRACES_HEADERS` (`docs/tracing.md#sentry`). `SENTRY_TRACES_SAMPLE_RATE=r` becomes `OTEL_TRACES_SAMPLER=parentbased_traceidratio` and `OTEL_TRACES_SAMPLER_ARG=r` (`#sampling`). Lost: Sentry issues grouping, breadcrumbs, user context, `sentry_logs`. One `PORT NOTE` in `app.rs`.

### 11.4 Metrics and backups

Metrics (`MetricsController`, `GET /api/v1/metrics`, `throttle:10,1`). DECISION: it prints one info gauge. PHP's `CollectorRegistry` registers only the default `php_info` gauge (`vendor/promphp/prometheus_client_php/src/Prometheus/CollectorRegistry.php:372`). Guard: token from a `Section` (`services.metrics.token`); empty token returns 403 `{"message":"Forbidden"}` unless the environment is `local` or `testing`; a bearer that fails `php::hash_equals(&token, &bearer)` returns 401 `{"message":"Unauthorized"}`; else 200 with `Content-Type: text/plain; version=0.0.4` and the body `"# HELP php_info Information about the PHP environment.\n# TYPE php_info gauge\nphp_info{version=\"8.4\"} 1\n"` as a `const`. `PORT NOTE: static gauge, version label fixed`. The 503 branch is dropped (PORT NOTE). `tests/Feature/MetricsAccessTest.php` pins the three rules.

Backups (`spatie/laravel-backup`, `config/backup.php`), by DECISION hand-written and small. Settings come from the `src/config/backup.rs` section (manifest unit of `config/backup.php`). Commands in `src/console/backup.rs` (no PHP source and no manifest line: the coordinator assigns the unit), two of them: `#[command("backup:run")] pub async fn run(#[arg(long)] only_db: bool, ..)` and `#[command("backup:clean")] pub async fn clean(..)`. `run`: `Process::new(["mysqldump", ..])` to a temp file with `.timeout(..)`, then `Process::new(["gzip", "-f", path])` (no gzip crate in `Cargo.lock`), then `storage::disk("backups")?.put(..)` and, when `R2_BACKUP_BUCKET` is set, `storage::disk("r2-backups")?.put(..)`. `PORT NOTE: PHP wrote a password zip, this writes .sql.gz`. `clean`: list with `disk.files("<APP_NAME>")`, keep all for 7 days, then one per day for 16 days, one per week for 8 weeks, one per month for 4 months, one per year for 2 years, and delete the oldest above 50000 MB. Both post success or failure to `DISCORD_BACKUP_WEBHOOK` with `client::post(url).json(json!({"username": "SyrianZone Backup", "content": ..}))` when it is set. UNVERIFIED: `mysqldump` and `gzip` in the production image.

## 12. Gotchas that break silently

1. `?` on a `client::Error` inside a handler returns a 500. Where PHP wrapped `Http::` in `try/catch`, use `match`.
2. A dispatch, an event (without `at_dispatch`) or a broadcast inside `db::transaction` waits for commit and is dropped on rollback.
3. A lock taken with `acquire` or `block(..).await` is not released on drop or panic. Prefer `get(..)`.
4. A scheduled callback with `without_overlapping` needs `.name(..)`. A scheduled command does not.
5. `tokio::spawn` loses the app context, the cache, the fakes and the span. Use `laravel::task::spawn` or `task::background`.
6. `laravel::config().section::<T>()` or `laravel::config().broadcasting..` borrowed into a `let` does not compile (V0.16). Bind `let config = laravel::config();` first.
7. An HTTP fake handle dropped early (`let _ = client::fake()`) restores real requests at once. Bind it to a name.

## 13. Worked example: `app/Console/Commands/PruneGuessWhoRooms.php` (29 lines)

Target `rust/src/console/prune_guess_who_rooms.rs`. It uses rows 10.1 (options with defaults, kebab flags), 10.2 (`info`, exit code) and section 9 (`schedule.command("guesswho:prune").daily();`). `modgen.py` declares the file. rustfmt passed on this block with the repo `rustfmt.toml`.

```rust
use laravel::console::{Console, command};
use laravel::prelude::*;

use crate::models::guess_who_game::GuessWhoGame;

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
//   notes:      lt on an Option<Timestamp> column is not in verified.md; junk --days exits 2 where PHP clamped to 1
```

Sources of each shape: `#[command]`, doc comments, `#[arg(long, default_value_t = ..)]`, `&mut Console`: V14.7. `Result<u8>` and `Ok(0)`: `docs/console.md#exit-status`. `.filter(a & b)`, `.lt`, `.eq`, `.is_null()`: V11.5. Query `.delete()` returns the row count `u64`: V11.5, `db/db/builder/execute.rs:1391`. `laravel::now().minus(7.days()).timestamp()`: `docs/time.md` (line 263 compares it with `.gt`). `console.info` writes to stderr.

Test shape: `app.command("guesswho:prune --days=3").await.assert_successful().assert_error_output_contains("Pruned 0 old rooms");`
