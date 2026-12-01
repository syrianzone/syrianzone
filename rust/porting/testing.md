# Appendix: testing (Pest to `#[laravel::test]`)

Read `PORTING.md` first. This appendix says where each ported test goes, how the shared helpers look, and how each Pest and Laravel test idiom maps to Laravel Rust 0.1.3.

Citations: `docs/` is the docs folder of the `laravel-rust-0.1.3` crate. `fw/` is `laravel-rust-0.1.3/src/`. `fwtests/` is `laravel-rust-0.1.3/tests/`. `macros/` is `laravel-rust-macros-0.1.3/src/`. `inertia/` is `inertia-laravel-rust-0.1.1/src/`. `client/` is `laravel-rust-client-0.1.3/src/`. `httpc/` is `laravel-rust-http-0.1.3/src/`. `dbc/` is `laravel-rust-database-0.1.3/src/`. `core/` is `laravel-rust-core-0.1.3/src/`. In a table cell, `\|` stands for `|`.

## 1. The suite, measured

257 files, 2,057 tests (`test(` 1,204, `it(` 853), 34 `describe`, 99 `beforeEach` in 85 files, 9 `afterEach`, 17 named datasets (38 uses) and 76 inline `->with([..])`, 0 `uses()`, 2,270 `expect()`. `Pest.php` applies `RefreshDatabase` to `Feature` and `Unit`, so every PHP test boots the app and has a migrated SQLite database.

| Directory | Files | PHP lines |
|---|---|---|
| `Feature/` (root) | 151 | 25,612 |
| `Feature/Agent`, `Seo`, `Tooling` | 18, 21, 16 | 4,662, 4,154, 2,410 |
| `Feature/Places`, `GovtCvs`, `Contract`, `Promises`, `Transit` | 5, 4, 4, 5, 3 | 1,400, 1,459, 1,183, 758, 683 |
| `Feature/Mcp`, `Compass`, `Polls`, `Civic`, `Pwa`, `Wildlife`, `Ministries` | 2, 5, 4, 2, 1, 2, 1 | 559, 473, 338, 256, 187, 164, 83 |
| `Unit` (with `Unit/Places`) | 9 | 485 |

## 2. Layout: 19 test binaries

Cargo builds every `tests/*.rs` and every `tests/<dir>/main.rs` as its own crate and links the whole app into each (Cargo target auto-discovery; `rust/Cargo.toml` has no `autotests = false`). Other files under `tests/<dir>/` are modules, not binaries. The framework groups its own tests the same way: `fwtests/suite_http.rs` declares `mod storage;` and `tests/storage.rs` holds `#[laravel::test]` functions (`fwtests/storage.rs:30`).

**Rule.** Convert names as `PORTING.md` "File placement" says (snake_case, acronyms one word) and drop the `Test` suffix.

| PHP file | Rust module file | Binary (`main.rs`) |
|---|---|---|
| `tests/Feature/<Name>Test.php`, `<Name>` starts with A to F | `rust/tests/feature_a_f/<name>.rs` | `tests/feature_a_f/main.rs` |
| same, G to R | `rust/tests/feature_g_r/<name>.rs` | `tests/feature_g_r/main.rs` |
| same, S to Z | `rust/tests/feature_s_z/<name>.rs` | `tests/feature_s_z/main.rs` |
| `tests/Feature/<Dir>/<Name>Test.php` | `rust/tests/<dir>/<name>.rs` (`GovtCvs` is `govt_cvs`) | `tests/<dir>/main.rs` |
| `tests/Unit/<Name>Test.php` | `rust/tests/unit/<name>.rs` | `tests/unit/main.rs` |
| `tests/Unit/Places/<Name>Test.php` | `rust/tests/unit/places/<name>.rs`, declared in `tests/unit/places/mod.rs` | `tests/unit/main.rs` |
| `tests/Pest.php` helpers, `tests/Support/Fixtures.php`, `tests/Support/Contract.php` | `rust/tests/support/pest.rs`, `fixtures.rs`, `contract.rs` | shared, see below |
| `tests/TestCase.php` | nothing. Its `actingAs` override exists because PHP guards are sticky. Rust `acting_as` is per request | |
| `tests/Fixtures/*.kml` | stay where they are. Read them with `repo_path("tests/Fixtures/x.kml")` | |

Binaries: `feature_a_f` (52 files), `feature_g_r` (63), `feature_s_z` (36), `agent`, `civic`, `compass`, `contract`, `govt_cvs`, `mcp`, `ministries`, `places`, `polls`, `promises`, `pwa`, `seo`, `tooling`, `transit`, `wildlife`, `unit`. The coordinator writes each `main.rs` and `mod.rs` (`PORTING.md` rule 7). The skeleton files `tests/api.rs` and `tests/welcome.rs` are two more binaries (decision D3).

`tests/<dir>/main.rs`:

```rust
//! Pest directory tests/Feature/Promises.

#[path = "../support/mod.rs"]
mod support;

mod promise_policy;
mod promises_api;
// one `mod` line per ported file, in file name order
```

`tests/support/mod.rs` (not a binary: it has no `main.rs`). `#[path]` to a file named `mod.rs` makes its child modules resolve in `tests/support/`:

```rust
#![allow(dead_code, unused_imports, reason = "each test binary uses part of the support module")]

pub mod contract; // tests/Support/Contract.php
pub mod fixtures; // tests/Support/Fixtures.php
pub mod http; // request and JSON helpers, section 5
pub mod pest; // tests/Pest.php helpers

pub use self::contract::*;
pub use self::fixtures::*;
pub use self::http::*;
pub use self::pest::*;
```

Every test module starts with:

```rust
//! tests/Feature/Promises/PromisePolicyTest.php

use laravel::testing::prelude::*;

use crate::support::*;
use app::models::{Promise, User};
```

`crate` is the test binary, `app` is the application library (`[lib] name = "app"` in `rust/Cargo.toml`).

**Test names.** `test('x y')` becomes `fn x_y`. `it('x y')` becomes `fn it_x_y` (Pest prints "it x y"). Lowercase, every run of non-ASCII-alphanumeric characters becomes one `_`, trim `_`. Drop Arabic words (3 names have them). A name that starts with a digit gets `t_`. A duplicate in the same module gets `_2`. `describe('GovtCvs', fn)` becomes an inline `mod govt_cvs { use super::*; .. }`.

## 3. `#[laravel::test]`

| Fact | Source |
|---|---|
| Works in any module of a test binary. The expansion names `::app::testing::create` and `::laravel` by absolute path | `macros/testing.rs:64`, `:68` to `:84` |
| `fn t(app: Application)` gets a fresh app from `app::testing::create()` (our `rust/src/testing.rs`) and runs inside `app.scope(..)`. Name it `_app` when unused | `macros/testing.rs:61` to `:74`, `docs/testing.md#unit-and-application-tests` |
| At most one argument, and only `Application`. No generics, no `self`. So no rstest-style parameters: datasets need section 10 | `macros/testing.rs:41` to `:46` |
| Without an argument and without `app = ..`, the test runs with no app: `laravel::now()`, config, DB and fakes do not work. PHP Unit tests booted the app, so always take `app: Application` or `_app: Application` | `macros/testing.rs:50`, `docs/testing.md#unit-and-application-tests` |
| `async fn` or plain `fn`. Return `()` or `laravel::Result<()>` to use `?` | `docs/testing.md#unit-and-application-tests` |
| Each test runs on its own current-thread Tokio runtime | `fw/testing.rs:75` |
| `#[laravel::test(app = path::to::factory)]` uses another factory, a `fn() -> Application` | `macros/testing.rs:8` to `:31`, `docs/testing.md#configuring-your-tests` |
| The faker is seeded from `module_path!()` plus the test name, so moving a test changes its fake values | `macros/testing.rs:71`, `docs/factories.md#repeatable-values` |
| `#[should_panic]` and `#[ignore = ".."]` pass through. Pest `->skip('why')` (1) is `#[ignore = "why"]` | `fwtests/testing_attribute.rs:122` to `:144` |

## 4. `rust/src/testing.rs`: app, database, speed

`create()` calls `configure().create()`. `configure()` is `crate::configure().for_testing(env!("CARGO_MANIFEST_DIR")).with_envs([..]).refresh_database()`. The skeleton already sets SQLite (`DATABASE_URL=sqlite://storage/app/testing.sqlite?mode=rwc`), `DB_TIME_PRECISION=0`, memory cache and session, sync queue, `INERTIA_SSR=false`.

| Topic | Behavior | Source |
|---|---|---|
| Per-test database | Each test leases a numbered copy (slot) of the file: `storage/app/testing_1.sqlite`, `testing_2.sqlite`, .. A lock file in the temp dir marks it taken. The test runs in a transaction that never commits | `dbc/db/migrations/refresh.rs:1` to `:14`, `:292`, `:416` |
| When migrations run | Once per slot per compiled build. All 19 binaries link the same `app` crate, so they share the slots. Editing only tests does not rebuild slots | `fw/foundation/mod.rs:795` to `:806` |
| Cost of 111 migrations | Slots built = peak parallel tests (Cargo default: one thread per CPU; 4 on a GitHub `ubuntu-latest` runner). So about 4 x 111 migrations per CI run, then a transaction per test. PHP also migrates once per process (`RefreshDatabase::refreshTestDatabase`, `RefreshDatabaseState::$migrated`). UNVERIFIED wall time: measure on the first CI run. If it is slow, dump `database/schema/sqlite-schema.sql` | `docs/migrations.md#squashing-migrations` |
| IDs | On SQLite a rollback also rolls back the rowid counter, as in the PHP suite. Still assert `model.id`, never `1` | `docs/testing.md#refreshing-the-database` |
| `seed_once` | Not needed: `Pest.php` seeds nothing. Rows that migrations insert are in every slot already. A `seed_once` seeder gets slots of its own | `fw/foundation/mod.rs:897`, `dbc/db/migrations/refresh.rs:292` |
| `APP_ENV` | `refresh_database` refuses to boot unless `APP_ENV=testing` | `fw/foundation/mod.rs:1133` |
| Config per test | `config([..])` (75) and `Config::set` (11) have no runtime setter. Use a factory with `app::testing::configure().with_env("ENV_NAME", "v").create()` and `#[laravel::test(app = that_factory)]`. The env name is the one the Rust config section reads (`#[env("..")]` in `rust/src/config/*.rs`) | `fw/foundation/mod.rs:460`, `docs/testing.md#configuring-your-tests` |

Add to `with_envs` to match `phpunit.xml` (decision D4): `("APP_URL", "http://localhost")`, `("API_PREFIX", "api")`, `("AUTO_LOGIN_DEV", "false")`, `("MCP_ENABLED", "true")`. Add `/storage/app/*.sqlite*` to `rust/.gitignore`.

## 5. Requests and acting as a user

| PHP (count) | Rust | Source |
|---|---|---|
| `$this->get($u)` (542) | `app.get(u)` then `.await`. Also `post`, `put`, `patch`, `delete` | `fw/testing/request.rs:57` |
| `getJson($u)` (767), `deleteJson($u)` (137) | `get_json(&app, u)`, `delete_json(&app, u)` (support). They add `accept: application/json` and send no body | `fw/testing/request.rs:195` |
| `postJson($u, $d)` (586), `putJson` (121), `patchJson` (105) | `app.post(u).json(json!({..}))`. Without data, send `json!({})`, not `json!([])`: a struct does not deserialize from `[]` | `fw/testing/request.rs:293` |
| `$this->post($u, $d)` (44), `put` (72) | `.form([("k", "v")])` for flat data. Flatten nested data PHP style: `("sources[0][url]", "..")`. `form` uses `serde_urlencoded`, which panics on nested values | `fw/testing/request.rs:313`, `docs/requests.md` "Nested form fields" |
| `$this->post($u, [], ['X-Inertia' => 'true'])`, `withHeader(s)` (52) | `.header("x-inertia", "true")`. Lowercase names | `fw/testing/request.rs:195` |
| `actingAs($user)` (1,014) | `.acting_as(&user)` on the request. It exists on `TestRequest` only. The skill's `app.acting_as(..)` does not compile | `fw/testing/request.rs:384` |
| `withToken($t)` (45), `withHeader('Authorization', 'Bearer '.$t)` (21) | `.token(&plain)`. Mint the token with `sanctum::create_token` (`auth.md` 5.4) or `agent_token` (section 12) | `fw/testing/request.rs:218` |
| `Sanctum::actingAs` | 0 uses. Not needed | |
| `withCookie` (4) | `.cookie("name", "plain value")` | `docs/testing.md#cookies-and-sessions` |
| `from($url)` | `.from("/page")` | `fw/testing/request.rs:411` |
| `UploadedFile::fake()->image('a.jpg', 800, 600)` | `.attach("photo", Attachment::fake_image("a.jpg", 800, 600))`, `use laravel::http::client::Attachment` | `docs/testing.md#uploading-files` |
| `$response->getContent()` (92), `->status()`, `->headers->get('ETag')` (57) | `response.text()`, `response.status().as_u16()`, `response.header("etag")` (`Option<&str>`) | `fw/testing/response.rs:117`, `:283` |
| `$response->json()` (160), `->json('a.b')` (576) | `response.json()` (`serde_json::Value`), `json_at(&response, "a.b")` (support; `Null` when missing). 3 paths use `*`: iterate by hand | `fw/testing/response.rs:293` |

**Users.** `acting_as` presets the user, so no guard runs (`httpc/auth/middleware.rs:145`). This matches PHP `actingAs` on the `web` guard: `auth:sanctum` routes accept the user and `current_access_token()` is `None`. A test that checks token abilities, token expiry or the `mcp` token rules must send a real bearer token with `.token(..)`.

## 6. Response assertions (counts are the whole suite)

| PHP | Rust | Source |
|---|---|---|
| `assertOk` 1,249, `assertCreated` 131, `assertNoContent` 28, `assertForbidden` 172, `assertNotFound` 123, `assertUnauthorized` 64, `assertUnprocessable` 55, `assertMovedPermanently` 18, `assertTooManyRequests` 5, `assertSuccessful` (HTTP) | same name in snake_case. `assert_no_content` also checks an empty body | `fw/testing/response.rs:318` to `:391` |
| `assertStatus(n)` 280 | `.assert_status(n)` | `:306` |
| `assertRedirect()` / `assertRedirect('/x')` 49 | `.assert_redirect()` / `.assert_redirect_to("/x")` | `:435`, `:455` |
| `assertJsonPath('a.0.b', v)` 668 | `.assert_json_path("a.0.b", v)`. With a closure (8): `.assert_json_path_where("p", \|v: T\| ..)`. With an array (54): `json!([..])` | `:971`, `:1008` |
| `assertJsonCount(n, 'path')` 120 / `assertJsonCount(n)` 3 | `.assert_json_count_at("path", n)` (arguments swap) / `.assert_json_count(n)` | `:941`, `:923` |
| `assertJsonValidationErrors(['a','b'])` 78 | `.assert_invalid(&["a", "b"])`. It reads the top-level `errors` key, the app's shape | `:1455` |
| `assertJsonMissingPath` 77 | `.assert_json_missing_path(p)`. `null` counts as present, as in PHP | `:1022` |
| `assertJsonStructure` 24 | `.assert_json_structure(json!(..))`, same `*` syntax | `:1113` |
| `assertJson([..])` 16, `assertExactJson` 16, `assertJsonFragment` 1 | `.assert_json`, `.assert_exact_json`, `.assert_json_fragment` with `json!` | `:857`, `:870`, `:1051` |
| `assertSee` 86, `assertDontSee` 3, `assertSeeText` 2 | `.assert_see`, `.assert_dont_see`. It matches plain and HTML-escaped text | `:757`, `:813` |
| `assertHeader` 14, `assertHeaderMissing` 2, `assertCookieMissing` 2 | `.assert_header(n, v)`, `.assert_header_missing(n)`, `.assert_cookie_missing(n)` | `:658`, `:675`, `:261` |
| `assertGuest` 3, `assertAuthenticatedAs` 1 | `.assert_guest()`, `.assert_authenticated_as(&user)` on the response | `:1758`, `:1776` |
| `Exceptions::fake()` + `assertReported(X::class)` 4 | In a request: `.assert_reported::<X>()`. Outside a request (all 4 are in `TierlistXAutomationTest`, from jobs): NO EQUIVALENT. `TODO(port)`, decision D7 | `:1920`, `docs/errors.md#testing-errors` |
| Key order (`assertSame` on arrays) | No framework assertion checks key order. Use `assert_json_ordered(&response, path, json!(..))` (support) where the order is the contract | section 12 |

## 7. Inertia

`response.assert_inertia()` returns an owned `AssertablePage`. Chain on it in the same statement (`fw/testing/response.rs:1242`, `docs/inertia.md#testing-pages`).

| PHP closure (`Assert $page`) | Rust | Source |
|---|---|---|
| `->component('Promises/Index')` 106 | `.component("Promises/Index")` | `inertia/testing.rs:147` |
| `->where('a.0.b', v)` 269 | `.equals("a.0.b", v)`. Objects match in any key order | `:259` |
| `->has('p')` / `->has('p', 2)` (71 with a count) | `.has("p")` / `.has_count("p", 2)` | `:187`, `:211` |
| `->missing('p')` 36, `->count('p', n)` 3 | `.missing("p")`, `.has_count("p", n)` | `:247` |
| `->whereNot('p', v)` 1 | `.satisfies("p", \|x: serde_json::Value\| x != json!(v))` | `:282` |
| `->version('v')` 1, `->etc()` 1 | `.version("v")`, `.etc()` (only matters inside `scope`) | `:171` |
| `$response->inertiaProps()` 2, `viewData('page')` 5 | `let page = response.assert_inertia(); page.prop("p")` (`Option<&Value>`), `page.page()` | `inertia/testing.rs:108` |

PHP `ensure_pages_exist` is on (`config/inertia.php:43`). Rust checks the page file only when `rust/resources/js/pages` exists (`fw/testing/response.rs:1261`). It does not: the pages are in `resources/js/Pages` at the repo root, and the check is case sensitive. Decision D5 adds a symlink `rust/resources/js/pages -> ../../../resources/js/Pages`. `assert_inertia` also needs the root view to print the page the way the framework expects (`inertia.md`).

## 8. Database, factories, seeders

| PHP (count) | Rust | Source |
|---|---|---|
| `assertDatabaseHas('t', [..])` 37 | `app.assert_database_has("t", json!({..})).await;` | `fw/testing/database.rs:99` |
| `assertDatabaseMissing` 12, `assertDatabaseCount` 17 | `app.assert_database_missing("t", json!({..})).await;`, `app.assert_database_count("t", n).await;` | `:103`, `:107` |
| `assertSoftDeleted($m)` 1 | `app.assert_database_missing("t", json!({"id": m.id, "deleted_at": null})).await;` | |
| `X::factory()->create()` (1,478 `factory(`) | `X::factory().create().await?`; overrides `create!(X::factory() { col: v }).await?`; `->count(3)` is `.count(3)` after custom states | `docs/factories.md#creating-models-with-factories` |
| `$this->seed(CrossingSeeder::class)` 5 | `app.seed(app::seeders::<name>).await;`. The seeder name is set by `models.md` | `fw/testing/database.rs:92` |
| `$model->fresh()` | `X::find_or_fail(m.id).await?` | `docs/testing.md#database-assertions` |
| `DB::table()->insert` 50, `DB::raw` | `queries.md` | |
| `DB::enableQueryLog`, `getQueryLog`, `listen`, `flushQueryLog` 5, `DB::transactionLevel` 2 | NO EQUIVALENT. `TODO(port)` | |

## 9. Fakes and time

Imports: `use laravel::http::client;` (`HttpFake`, `Request`, `response`, `sequence` live there), `use laravel::{event, queue, storage};`, `use laravel::time::{Timestamp, civil};`. Bind every fake to a named variable (`let _http = ..`). `let _ = client::fake()` drops the guard at once and the fake is off. Create fakes before the first request and before any helper that touches a disk.

| PHP (count) | Rust | Source |
|---|---|---|
| `Http::fake()` 16, `Http::fake(['host/*' => Http::response($body, $status)])` 160 | `let http = client::fake().with("host/*", client::response().status(s).json(json!(..)));` (`use laravel::http::client`). Bare status: `.with("p", 500)`. Text: `.with("p", "text")`. Patterns match anywhere in the URL, in registration order. Build one fake per test | `client/http/client/fake.rs:53`, `:76`, `:133`, `docs/http-client.md#faking-responses` |
| `Http::fake(fn ($request) => ..)` 23 | `client::fake().with("*", \|request: &client::Request\| ..)`. Write `client::Request`: the prelude's `Request` is the server request | `docs/http-client.md#fake-callbacks` |
| `Http::sequence()->push(..)`, `fakeSequence('p')` 15 | `.with("p", client::sequence().push(..).when_empty(..))` | `:92` |
| `Http::preventStrayRequests()` 36 | `.prevent_stray_requests()` on the same builder | `:141` |
| `assertSent(fn)` 22, `assertNotSent` 5, `assertSentCount` 43, `assertNothingSent` 24, `recorded()` 5 | `http.assert_sent(\|r\| ..)`, `.assert_not_sent`, `.assert_sent_count(n)`, `.assert_nothing_sent()`, `.recorded()`. `$r->url()` is `r.url()`, `$r['k']` is `r.data()["k"]` | `:166` to `:231` |
| `Storage::fake('public')` 65, `('r2')` 19 | `let disk = storage::fake("public")?;` (returns `Result`; fails when a disk was already resolved or the name is not configured) | `httpc/storage/testing.rs:84` |
| `Storage::disk('public')->assertExists/assertMissing/put/get/allFiles` | `disk.assert_exists(p).await`, `disk.assert_missing(p).await`, `disk.put(p, bytes).await?`, `disk.get(p).await?`, `disk.all_files(dir)` (a stream) | `httpc/storage/testing.rs:35`, `:48`, `httpc/storage/disk.rs:232`, `:320`, `:704` |
| `Queue::fake()` 11, `assertPushed(J::class)` 2, `assertNothingPushed()` 6 | `let queue = queue::fake();`, `queue.assert_pushed::<J>()`, `queue.assert_nothing_pushed()` | `laravel-rust-queue-0.1.3/src/queue/fake.rs:72`, `:152`, `:361` |
| `Event::fake()` + `assertDispatched(GuessWhoStateEvent::class)` 2 | `let events = event::fake();`, `events.assert_dispatched::<GuessWhoStateEvent>()` | `laravel-rust-events-0.1.3/src/event/fake.rs:50`, `:143` |
| `Mail::fake`, `Notification::fake` | 0 uses | |
| `Cache::flush()` 51 (26 in `beforeEach`) | Drop it at the start of a test (the cache starts empty). Keep a flush between two requests as `cache::flush().await?` | `docs/cache.md#testing`, `services.md` row "Tests" |
| `Cache::put/has/get/forget` | `services.md` cache rows | |
| `artisan('cmd ..')` 99, `expectsOutput(ToContain)` 41 | `services.md` row `$this->artisan`: `app.command("cmd ..").await.assert_successful()`; `info` output is on stderr | `docs/console.md#testing-commands` |
| `$this->travel(5)->days()` 26 | `app.travel(5.days());` (`ToSpan` is in the prelude). Time stays frozen until `app.travel_back()` | `fw/testing.rs:120`, `:164` |
| `travelTo('2026-08-05 12:00:00')` 19, `Carbon::setTestNow(..)`, `Date::setTestNow(..)` 27 | `app.travel_to("2026-08-05T12:00:00Z".parse::<Timestamp>()?);` (`use laravel::time::Timestamp`; the PHP app timezone is UTC). With a zone: `civil::date(2026, 7, 20).at(22, 0, 0, 0).in_tz("Asia/Damascus")?`. `setTestNow()` with no argument: `app.travel_back();` | `fw/testing.rs:138`, `docs/time.md#parsing-dates` |
| `freezeTime()` | `app.freeze_time();` or `app.freeze_second();` to compare with stored seconds | `fw/testing.rs:145`, `:157` |
| `now()` in test code | `laravel::now()`, never `jiff::Zoned::now()` | `docs/testing.md#time-travel` |
| `app()->instance(X::class, $obj)` 10, `$this->mock(X::class)` 3, `Mockery::mock` 11 | `app.swap(X::fake())` returns `Arc<X>`; for a trait, `app.swap_as(Arc::clone(&f) as Arc<dyn T>)`. NO EQUIVALENT for Mockery expectations: the service needs a fake mode or a trait (decision D6) | `fw/testing.rs:198`, `:209`, `docs/testing.md#swapping-services` |
| `Log::spy()` + `shouldHaveReceived` 2 | NO EQUIVALENT. `TODO(port)` | |
| `Process::run(['node', ..])` 3 | Section 13 | |

## 10. Pest structure

| Pest | Rust |
|---|---|
| `beforeEach(fn () => ..)` with `$this->x = ..` | `async fn set_up(app: &Application) -> laravel::Result<SetUp>`; `struct SetUp { x: User, .. }` with one field per `$this->` property. Call it on the first line: `let s = set_up(&app).await?;`. A `beforeEach` that only fakes returns the guard: `fn fake_http() -> HttpFake` (`use laravel::http::client::HttpFake`), `let _http = fake_http();` |
| `afterEach` (9) | Drop it when it resets time, cache or config (each test has its own app). File cleanup: a `Drop` guard struct. Otherwise `TODO(port)` |
| `describe('x', fn)` (34) | inline `mod x { use super::*; .. }`. Its `beforeEach` becomes that module's `set_up` |
| Named `dataset('d', [..])` (17) and inline `->with([..])` (76) | One `#[laravel::test]` per case. The body moves to `async fn <test>(app: &Application, case: Case) -> laravel::Result<()>`. Data-only cases: `const D: &[&str] = &[..]` and wrappers that pass `D[0]`, `D[1]`. Closure cases (10 datasets): `match name { "create" => .., _ => unreachable!() }` inside the body. Generate the wrappers with the `cases!` macro below. Do not loop over cases in one test: the cases would share one database |
| `expect($a)->toBe($b)` 2,252, `toEqual` 13, `not->toBe` 60 | `assert_eq!(a, b)`, `assert_ne!`. Compare JSON as `Value`: `assert_eq!(json_at(&r, "p"), json!(..))` |
| `toBeTrue` 332, `toBeFalse` 225, `toBeNull` 172, `not->toBeNull` 141 | `assert!(x)`, `assert!(!x)`, `assert!(x.is_none())` or `assert!(v.is_null())`, `is_some()` |
| `toContain` 522, `not->toContain` 161 | `assert!(s.contains("x"))`, `assert!(list.contains(&x))` |
| `toHaveKey('a.b')` 40, `not->toHaveKey` 154, `toHaveKeys` 14 | `assert!(value_at(&v, "a.b").is_some())` (support; Pest keys use dots) |
| `toHaveCount(n)` 138, `toBeEmpty`, `not->toBeEmpty` 94 | `assert_eq!(x.len(), n)`, `assert!(x.is_empty())` |
| `toThrow(X::class)` 73 | `let error = f().await.unwrap_err(); assert!(error.is::<X>(), "{error}");` (`core/error.rs:227`) |
| `toMatch('/re/')` 27, `toStartWith` 28, `toEndWith` 15 | `regex::Regex::new(r"re").unwrap().is_match(&s)` (crate D8), `starts_with`, `ends_with` |
| `toBeGreaterThan(OrEqual)`, `toBeLessThan(OrEqual)` 101 | `assert!(a > b)` and so on |
| `toEqualCanonicalizing` 28, `toMatchArray` 38 | sort both `Vec`s, then `assert_eq!`; for `toMatchArray`, `assert_eq!` each listed key |
| `->and($x)` 2,312 | a new `assert` line |
| custom message `toBe($b, 'msg')` | `assert_eq!(a, b, "msg")` |

```rust
// tests/support/mod.rs. Expands to one #[laravel::test] per case.
macro_rules! cases {
  ($body:ident { $($name:ident => $case:expr),+ $(,)? }) => {
    $(
      #[laravel::test]
      async fn $name(app: Application) -> laravel::Result<()> {
        $body(&app, $case).await
      }
    )+
  };
}
pub(crate) use cases;

// tests/promises/promise_policy.rs
async fn it_refuses_a_write_without_its_capability(app: &Application, case: &str) -> laravel::Result<()> { .. }
cases!(it_refuses_a_write_without_its_capability {
  it_refuses_a_write_without_its_capability_create => "create",
  it_refuses_a_write_without_its_capability_edit => "edit",
});
```

UNVERIFIED: an attribute macro inside `macro_rules!` output is standard Rust, but no framework test does it. If CI rejects it, write the wrappers out by hand.

## 11. Things PHP tests do that have no runtime switch

| PHP | Rust |
|---|---|
| `$this->app['env'] = 'production'`, `config(['app.env' => ..])` (11, in `MetricsAccessTest`, `DevAutoLoginEnvironmentTest`, `AdminApiRoutesTest`, `OpenApiSpecTest`) | A factory without `refresh_database` (section 4): `crate::configure().for_testing(..).with_envs([..]).with_env("APP_ENV", "production").create()`. Such a test has no database. A route that queries fails. Decision D2 |
| `withoutMiddleware(AutoLoginDevUser::class)` 8 | Drop it: `AUTO_LOGIN_DEV=false` in `src/testing.rs` makes it a no-op. `PORT NOTE` |
| `withoutMiddleware(ThrottleRequests::class)` 1, `(ModuleCapabilityGuard::class)` 1 | NO EQUIVALENT. `TODO(port)` |
| Middleware called directly with `Request::create` (`Unit/MiddlewareTest.php`, 17 `setUserResolver`) | Send a request to a real route that has the middleware, with `.acting_as(..)`. `PORT NOTE` |
| Sticky state: `actingAs`, `withHeaders`, `withToken` apply to every later request in the PHP test | Rust state is per request. Repeat `.acting_as(&u)` and `.header(..)` on every request that PHP sent after the call |

## 12. Support module signatures

Bodies follow the PHP helpers line by line, under the rows of this appendix, `models.md`, `queries.md` and `auth.md`. `tests/support/http.rs` is complete (rustfmt clean):

```rust
//! Request and JSON helpers that the Pest suite got from Laravel's TestCase.

use laravel::Application;
use laravel::testing::{MakesHttpRequests, TestRequest, TestResponse};
use serde_json::Value;

/// `$this->getJson($uri)`: a GET that asks for JSON, with no body.
pub fn get_json(app: &Application, uri: impl AsRef<str>) -> TestRequest {
  app.get(uri).header("accept", "application/json")
}

/// `$this->deleteJson($uri)` without data.
pub fn delete_json(app: &Application, uri: impl AsRef<str>) -> TestRequest {
  app.delete(uri).header("accept", "application/json")
}

/// `data_get($value, 'a.0.b')` without wildcards. `None` when a segment is missing.
pub fn value_at<'a>(value: &'a Value, path: &str) -> Option<&'a Value> {
  if path.is_empty() {
    return Some(value);
  }
  path.split('.').try_fold(value, |value, segment| match value {
    Value::Object(object) => object.get(segment),
    Value::Array(items) => segment.parse::<usize>().ok().and_then(|index| items.get(index)),
    _ => None,
  })
}

/// `$response->json('a.b')`: the value at the path, or `null` when it is missing, as PHP returns.
pub fn json_at(response: &TestResponse, path: &str) -> Value {
  value_at(&response.json(), path).cloned().unwrap_or(Value::Null)
}

/// Value and key order at a path. The framework's JSON assertions ignore key order.
#[track_caller]
pub fn assert_json_ordered(response: &TestResponse, path: &str, expected: Value) {
  let actual = serde_json::to_string(&json_at(response, path)).expect("JSON serializes");
  let expected = serde_json::to_string(&expected).expect("JSON serializes");
  assert_eq!(actual, expected, "`{path}` differs in value or key order");
}

/// The repository root, where the PHP app, `docs/` and `tests/Fixtures/` live.
pub fn repo_path(relative: &str) -> std::path::PathBuf {
  std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(relative)
}
```

`tests/support/pest.rs` (from `Pest.php`; uses: `callTool` 312, `agentToken` 186, `toolPayload` 167, `capabilityUser` 158, `moduleStaff` 137, `toolText` 92, `agentUser` 89, `mcp*` 64):

```rust
/// PHP `$attributes` arrays hold only these keys (78 `permissions`, 11 `role`, 2 `is_banned`, 1 `permission_scopes`).
#[derive(Default)]
pub struct UserAttrs { pub role: Option<&'static str>, pub permissions: Option<Vec<&'static str>>, pub is_banned: Option<bool>, pub permission_scopes: Option<serde_json::Value> }
pub async fn agent_user(attrs: UserAttrs) -> laravel::Result<User>; // role defaults to "user"
pub async fn capability_user(capabilities: &[&str], transit_cities: Option<&[&str]>) -> laravel::Result<User>;
pub async fn module_staff(module: &str, attrs: UserAttrs) -> laravel::Result<User>;
/// Returns the plain token for `.token(..)`. TODO(port): the AgentContext binding depends on `mcp.md`.
pub async fn agent_token(user: &User, abilities: &[&str], ttl: &str) -> laravel::Result<(PersonalAccessToken, String)>;
pub async fn mcp_call(app: &Application, plain_token: &str, payload: serde_json::Value) -> TestResponse; // POST /mcp/admin
pub async fn mcp_tool_names(app: &Application, plain_token: &str) -> Vec<String>;
pub async fn mcp_search_tool_names(app: &Application, plain_token: &str, query: &str) -> Vec<String>;
pub async fn mcp_execute_tool(app: &Application, plain_token: &str, tool: &str, arguments: serde_json::Value) -> serde_json::Value; // parses the SSE `data:` lines of response.text()
// call_tool, tool_payload, tool_text: TODO(port), signatures follow the tool type that `mcp.md` defines.
```

`tests/support/fixtures.rs` (from `Support/Fixtures.php`; uses: `seedCity` 149, `transitRoute` 133, `transitDraft` 74, `seoMetaFor` 53, `promisePayload` 32, `compassRun` 24, `placePhoto` 22, `photonFeature` 22, `spatialValue` 8). PHP `$attributes`/`$overrides` arrays become a `serde_json::Value` object merged over the defaults:

```rust
pub async fn seed_city(id: &str, overrides: serde_json::Value) -> laravel::Result<String>;
pub fn spatial_value(geojson: &serde_json::Value) -> String; // SQLite stores the GeoJSON text; MySQL: queries.md spatial rows
pub async fn transit_draft(city_id: &str, overrides: serde_json::Value) -> laravel::Result<RouteDraft>;
pub async fn transit_route(id: &str, city_id: &str, overrides: serde_json::Value) -> laravel::Result<Route>;
pub async fn place_photo(place_id: i64, sort: i32, name: &str) -> laravel::Result<PlacePhoto>; // Attachment::fake_image(name, 800, 600) through the PlaceImageService port
pub async fn seo_meta_for(app: &Application, uri: &str) -> serde_json::Value; // TODO(port): SeoMeta::resolve takes a Request; see inertia.md
pub fn photon_feature(name: &str, osm_value: &str, lng: f64, lat: f64) -> serde_json::Value;
pub async fn compass_run(overrides: serde_json::Value) -> laravel::Result<CompassResult>;
pub async fn promise_payload(overrides: serde_json::Value) -> laravel::Result<serde_json::Value>;
```

`tests/support/contract.rs` (from `Support/Contract.php`, 173 lines; `assertMatchesContract` 261 uses): port line by line. Do not use a JSON Schema crate: the PHP validator checks a subset on purpose (`$ref`, `type`, `enum`, `properties`, `additionalProperties`, `required`, `items`, `anyOf`, `oneOf`, `allOf`), and a full validator would fail on keywords PHP ignores.

```rust
pub fn contract_spec() -> &'static serde_json::Value; // std::sync::OnceLock, reads repo_path("docs/reference/openapi.json")
pub fn contract_response_schema(method: &str, path: &str, status: u16) -> serde_json::Value;
pub fn contract_resolve(node: &serde_json::Value) -> serde_json::Value;
pub fn contract_violations(value: &serde_json::Value, schema: &serde_json::Value, at: &str) -> Vec<String>;
pub fn contract_json_type(value: &serde_json::Value) -> &'static str;
#[track_caller]
pub fn assert_matches_contract(response: &TestResponse, method: &str, path: &str);
```

PORT NOTE for `contract_json_type`: PHP decodes objects to `stdClass` to tell `{}` from `[]`. `serde_json::Value` keeps them apart already (`Object` and `Array`), so the `stdClass` branch is the `Object` arm.

## 13. PHP test categories that do not translate one to one

| Category (files) | Verdict |
|---|---|
| HTTP and JSON behavior, policies, services, commands (about 210 files) | Port one to one |
| Contract tests (`Contract/*`, `Tooling/ApiContractTest`, `ContractValidatorTest`) | Port. They validate Rust responses against the same `openapi.json` |
| `Tooling/OpenApiSpecTest` (runs `scramble:export`), `DocumentedArrayShapeTest` (Scramble docblock parsing) | Not applicable: PHP tooling. The PHP suite keeps them while PHP lives (decision D1) |
| `Tooling/RouteMapTest` | Replace with a Rust check against the same golden, section 14 |
| `Tooling/ApiSecurityDocsTest`, `A11yRouteCoverageTest`, `Tooling/ApiLayeringTest` route parts | Replace: iterate `app.routes().iter()` (`RouteInfo { methods, uri, handler, middleware }`, `fw/foundation/mod.rs:276`, `httpc/routing/table.rs:148`). Middleware are Rust type names, not PHP aliases. The parts that scan `app/Models/*.php` are not applicable |
| `Tooling/RouteFilesLoadedTest` | Replace: every `rust/src/routes/*.rs` has a `mod` line and a registration in `src/app.rs`. Rust skips an undeclared file silently |
| `Tooling/EnvExampleTest` | Replace: every `#[env("X")]` in `rust/src/config/*.rs` appears in `rust/.env.example` |
| `Tooling/RefusalDocsTest`, `ValidatedInputDocumentedTest`, `McpToolContractTest` | Not applicable as written: they scan PHP source or read validation rules, which Rust cannot list (`validation.md` row `McpToolContractTest`). Decision D1 |
| `Tooling/BuildArgsTest`, `DocsIndexCoverageTest`, `TerminologyPathsTest`, `Unit/CapabilityCatalogueParityTest` (JSON vs catalogue) | Repo files, not PHP code. Port as plain file checks with `repo_path`, except `BuildArgsTest`, which reads the PHP `Dockerfile` (decision D1) |
| `RoleGrantsMigrationPinsTest` (reads two PHP migration files) | Port against the `rust/database/migrations/*.rs` files of the same name |
| `Pwa/ServiceWorkerTest`, `Seo/StaticCardsTest`, `Seo/RecordCardEndpointTest` node parts (run `node`) | Not applicable: they test frontend assets. Keep the HTTP parts |
| Vite (`Vite::useHotFile` 2, `public/build/manifest.json` 4) | Port against the framework's Vite helper (`laravel-vite-rust`); `inertia.md` owns it. `TODO(port)` until it does |
| Blade output (`assertSee` on the root view, `Seo/*` head tags) | Port. Assert the same strings on the MiniJinja root view, or use `assert_head()` (`docs/testing.md#testing-head-metadata`) |
| `PerformanceOptimizationTest`, `QueryCachingAndBatchingTest`, `XStatusReadOnlyTest` query-log parts | NO EQUIVALENT (section 8). Port the rest |

## 14. Golden files: one contract for both backends

| Golden | PHP writes it | Rust reads it |
|---|---|---|
| `docs/reference/openapi.json` | `OpenApiSpecTest` with `UPDATE_OPENAPI=1` (Scramble) | `contract_spec()` via `repo_path`. Read only. Both suites fail when a response breaks it |
| `docs/reference/routes-api-map.md` | `RouteMapTest` with `UPDATE_ROUTE_MAP=1` | `tests/tooling/route_map.rs` parses the Method and Path columns and compares them, as a set, with `app.routes()`: drop `HEAD`, join methods with `\|`, apply the PHP filter regex. Name, Handler and Guards columns are PHP-only. Read only. UNVERIFIED: the Rust URI form of optional parameters |
| `tests/Fixtures/*.kml`, `resources/data/*.json`, `resources/og/cards.json` | committed | `repo_path("..")`. In `Attachment::from_path`, which reads relative to `rust/`, write `"../tests/Fixtures/x.kml"` |

The Rust suite never writes a golden file. While both apps run, PHP stays the writer. After PHP is gone, decision D1.

## 15. Gotchas that fail silently or late

1. `let r = app.get("/").await.assert_ok();` does not compile (E0716): the response is a temporary. Bind first: `let response = app.get("/").await; response.assert_ok();`. A single chained statement is fine.
2. A database assertion without `.await` checks nothing (it is `#[must_use]`, so it warns) (`fw/testing/database.rs:178`).
3. `let _ = x::fake()` disables the fake at once. Use a named binding.
4. `storage::fake` after something resolved a disk returns `Err`. Fake first.
5. Framework JSON equality ignores key order (`assert_exact_json`, `assert_json_path`, Inertia `equals`). PHP `assertSame` on arrays did not. Use `assert_json_ordered` where order matters.
6. Rust JSON in assertions is re-serialized, so PHP escapes (`\/`, `ا`) do not appear. Never compare `response.text()` with a PHP JSON string.
7. `assertJsonCount(n, 'p')` has the count first. `assert_json_count_at("p", n)` has it second.
8. `.form()` panics on nested data. Flatten keys (section 5).
9. A test without an `Application` argument has no app: `laravel::now()` and DB calls fail.
10. `client::fake()` closures take `&client::Request`; the prelude `Request` is a different type.
11. `APP_ENV` other than `testing` plus `refresh_database` fails boot (section 11).
12. Hardcoded IDs pass on SQLite but not on MySQL. Use `model.id`.

## 16. Worked example: `tests/Feature/AboutTest.php`

Target `rust/tests/feature_a_f/about.rs`. The coordinator adds `mod about;` to `tests/feature_a_f/main.rs`. rustfmt passed on this file with the repo `rustfmt.toml`.

```rust
//! tests/Feature/AboutTest.php

use laravel::http::client;
use laravel::testing::prelude::*;

#[laravel::test]
async fn the_about_page_renders_with_non_bot_github_contributors(app: Application) {
  // PORT NOTE: Cache::flush() dropped. Each test starts with an empty memory cache.
  let _http = client::fake().with(
    "api.github.com/*",
    client::response().status(200).json(json!([
      {"login": "hadealahmad", "type": "User", "avatar_url": "https://avatars.githubusercontent.com/u/1", "html_url": "https://github.com/hadealahmad", "contributions": 10},
      {"login": "github-actions[bot]", "type": "Bot", "avatar_url": "https://avatars.githubusercontent.com/u/2", "html_url": "https://github.com/apps/github-actions", "contributions": 1},
    ])),
  );

  app
    .get("/about")
    .await
    .assert_ok()
    .assert_inertia()
    .component("About")
    .has_count("contributors", 1)
    .equals("contributors.0.login", "hadealahmad");
}

#[laravel::test]
async fn the_about_page_still_renders_when_github_is_unavailable(app: Application) {
  // PORT NOTE: Cache::flush() dropped, as above.
  let _http = client::fake().with("api.github.com/*", client::response().status(500).body(""));

  app
    .get("/about")
    .await
    .assert_ok()
    .assert_inertia()
    .component("About")
    .has_count("contributors", 0);
}

// PORT STATUS
//   source:     tests/Feature/AboutTest.php (33 lines)
//   confidence: high
//   todos:      0
//   notes:      needs handlers for /about and the About page; the fake guard must stay bound until the request ends
```

Rows used: section 2 (path, names), 3 (`app: Application`), 7 (`component`, `has('p', 1)` to `has_count`, `where` to `equals`), 9 (`Http::fake` with `Http::response`, `Cache::flush`).

## Decisions for the coordinator

- D1: After the PHP app is removed, who writes `openapi.json` and the route map, and do the PHP-only tooling tests (section 13) get Rust replacements or a deletion.
- D2: Tests that switch `APP_ENV` (11): a DB-less factory, or an app config value (such as `METRICS_REQUIRE_TOKEN`) that the test sets instead of `APP_ENV`.
- D3: Move `tests/api.rs` and `tests/welcome.rs` into a group binary or delete them.
- D4: The `with_envs` additions and the `.gitignore` line of section 4.
- D5: The `rust/resources/js/pages` symlink, so `component()` checks the page file as PHP did.
- D6: Mockery mocks (14): give each mocked service a `fake()` mode or a trait for `swap_as`.
- D7: Error reports outside requests (4): a test reporter through `with_errors(|errors| errors.report_all(..))` in a test factory (UNVERIFIED), or assert the job outcome instead.
- D8: `regex` as a dev-dependency for `toMatch`.
