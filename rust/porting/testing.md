# Appendix: testing (Pest to `#[laravel::test]`)

Read `PORTING.md`, `DECISIONS.md` and `verified.md` sections 0 and 15 to 19 first. This appendix says where each ported test goes, what the shared helpers look like, and how each Pest idiom maps to Laravel Rust 0.1.3.

Citations: `V n` is a section of `verified.md` (compiled and passed in CI, highest authority). `docs/` is the docs folder of `laravel-rust-0.1.3`, `fw/` its `src/`, `fwtests/` its `tests/`. `macros/` is `laravel-rust-macros-0.1.3/src/`, `inertia/` is `inertia-laravel-rust-0.1.1/src/`, `client/` is `laravel-rust-client-0.1.3/src/`, `httpc/` is `laravel-rust-http-0.1.3/src/`, `dbc/` is `laravel-rust-database-0.1.3/src/`, `core/` is `laravel-rust-core-0.1.3/src/`. A row without a `V` was read in the source and never compiled here. In a table cell, `\|` stands for `|`.

## 1. The suite, measured

253 test files and 4 helper files (`Pest.php`, `TestCase.php`, `Support/Fixtures.php`, `Support/Contract.php`). 2,057 tests (`test(` 1,204, `it(` 853), 34 `describe`, 99 `beforeEach` in 85 files, 9 `afterEach`, 17 named datasets (35 uses), 76 inline `->with([..])`, 1 `->with(retiredRoles())`, 12 `->throws(..)`, 1 `->skip(..)`, 0 `uses()`, 2,270 `expect()`. `Pest.php` applies `RefreshDatabase` to `Feature` and `Unit`. `phpunit.xml` runs SQLite `:memory:`.

| Directory | Files | PHP lines |
|---|---|---|
| `Feature/` (root): names A to F, G to R, S to Z | 52, 63, 36 | 25,612 |
| `Feature/Agent`, `Seo`, `Tooling` | 18, 21, 16 | 4,662, 4,154, 2,410 |
| `Feature/Places`, `GovtCvs`, `Contract`, `Promises`, `Transit` | 5, 4, 4, 5, 3 | 1,400, 1,459, 1,183, 758, 683 |
| `Feature/Mcp`, `Compass`, `Polls`, `Civic`, `Pwa`, `Wildlife`, `Ministries` | 2, 5, 4, 2, 1, 2, 1 | 559, 473, 338, 256, 187, 164, 83 |
| `Unit` (with `Unit/Places`) | 9 | 485 |

## 2. Layout

`porting/tests-manifest.tsv` gives the target of each Pest file. Cargo builds every `tests/*.rs` and every `tests/<dir>/main.rs` as its own binary (`rust/Cargo.toml` has no `autotests = false`). `porting/modgen.py` writes each `tests/<binary>/main.rs` (a `#[path = "../support/mod.rs"] mod support;` line, then one `mod` line per file) and each nested `mod.rs` such as `tests/unit/places/mod.rs`. Nobody edits them.

| PHP file | Rust file |
|---|---|
| `tests/Feature/<Name>Test.php` | `rust/tests/feature_a_f/<name>.rs`, `feature_g_r/` or `feature_s_z/`, by the first letter of `<Name>` |
| `tests/Feature/<Dir>/<Name>Test.php` | `rust/tests/<dir>/<name>.rs` (`GovtCvs` is `govt_cvs`) |
| `tests/Unit/<Name>Test.php`, `tests/Unit/Places/<Name>Test.php` | `rust/tests/unit/<name>.rs`, `rust/tests/unit/places/<name>.rs` |
| `tests/Pest.php`, `Support/Fixtures.php`, `Support/Contract.php` | `rust/tests/support/pest.rs`, `fixtures.rs`, `contract.rs` (section 12) |
| `tests/TestCase.php` | none (manifest `-`). Its `actingAs` override exists because PHP guards are sticky. Rust `acting_as` is per request |
| `tests/Fixtures/*.kml` | stay where they are. Read them with `repo_path("tests/Fixtures/x.kml")` |

Names follow `PORTING.md` "File placement", without the `Test` suffix. The 19 binaries: `feature_a_f` (52 files), `feature_g_r` (63), `feature_s_z` (36), `seo` (21), `agent` (18), `tooling` (16), `unit` (9), `compass`, `places`, `promises` (5 each), `contract`, `govt_cvs`, `polls` (4), `transit` (3), `civic`, `mcp`, `wildlife` (2), `ministries`, `pwa` (1). Also there: `probe` (V 15.1, removed with the probes), `support` (`tests/support/main.rs`, the tests of `src/support`), and the skeleton's `tests/api.rs` and `tests/welcome.rs`, which go away when the first real binary exists (DECISIONS, Tests).

`tests/support/` holds two things. `main.rs` and the files it declares are the `support` binary. `mod.rs`, `http.rs`, `pest.rs`, `fixtures.rs` and `contract.rs` are the shared helpers, which every other binary includes through `#[path]` (a `#[path]` file named `mod.rs` finds its children in its own folder). The coordinator writes them first. DECISIONS.md names `tests/<binary>/support.rs`, but modgen.py would declare such a file as a second `mod support;` (E0428): write none. A test reads `crate::support::..` with either layout.

Every test module starts like this. Import only what the file uses: an unused import fails `clippy -D warnings` in CI.

```rust
//! tests/Feature/Promises/PromisePolicyTest.php

use app::models::{Promise, User};
use laravel::model::create;
use laravel::testing::prelude::*;

use crate::support::*;
```

The prelude brings `Application`, `json!`, `StatusCode`, `Request` (the server request) and `ToSpan` (`5.days()`) (V 15.2, fw/testing/prelude.rs). `create!` needs `use laravel::model::create;` (V 15.1). `app` is the application library (`[lib] name = "app"`), `crate` is the test binary.

**Test names.** `test('x y')` becomes `fn x_y`. `it('x y')` becomes `fn it_x_y` (Pest prints "it x y"). Lowercase, every run of characters that are not ASCII letters or digits becomes one `_`, trim `_`. Drop Arabic words (3 names have them). A name that starts with a digit gets `t_`. A duplicate in the same module gets `_2`. `describe('GovtCvs', fn)` becomes an inline `mod govt_cvs { use super::*; .. }`.

## 3. `#[laravel::test]`

| Fact | Source |
|---|---|
| `async fn t(app: Application)` gets a fresh application from `::app::testing::create()`, already booted, and runs inside `app.scope(..)`. Name it `_app` when the test only needs it to exist. A plain `fn` with the argument works too | V 15.2, V 14.1, macros/testing.rs:61 to :74, fw/foundation/mod.rs:174 |
| At most one argument, and only the application. No generics, no `self`, so no rstest parameters: datasets use section 10 | macros/testing.rs:41 to :46 |
| No argument and no `app = ..`: no application. `laravel::now()`, config, the database and the fakes fail. PHP tests always booted the app, so always take `app` or `_app` | V 15.2, macros/testing.rs:50 |
| Return `()` or `laravel::Result<()>` to use `?` | V 15.2 |
| `#[laravel::test(app = name)]` builds the application with `fn name() -> Application` of the test crate | V 14.1, V 6.3 |
| Each test runs on its own current-thread Tokio runtime | fw/testing.rs:75 |
| The faker is seeded from the module path and the test name: moving a test changes its fake values | macros/testing.rs:71 |
| `#[should_panic]` and `#[ignore = ".."]` pass through. The one Pest `->skip(fn () => ! config('mcp.enabled'), ..)` never skips (`MCP_ENABLED=true` in tests): drop it with a `PORT NOTE` | macros/testing.rs:80 |

## 4. The test application (`rust/src/testing.rs`, written by the coordinator)

| Topic | Behavior | Source |
|---|---|---|
| Factory | `create()` is `configure().create()`. `configure()` is `crate::configure().for_testing(..).with_envs([..]).refresh_database()`. The env list holds the `phpunit.xml` values the Rust config reads: `APP_URL`, `AUTO_LOGIN_DEV=false`, `MCP_ENABLED=true`, sync queue, memory cache and session, `BCRYPT_ROUNDS=4`, `DB_TIME_PRECISION=0`, `INERTIA_SSR=false` | `rust/src/testing.rs` |
| SQLite run | `DATABASE_URL=sqlite::memory:`. Each test boots its own empty database and runs every migration. IDs start at 1 in each test | V 0.19, V 1, fw/foundation/mod.rs:796 |
| MySQL run | CI runs every test again with `TEST_DATABASE_URL` (MySQL 8.4). A test borrows a numbered copy (`sz_test_1`, ..), migrated once per build, in a transaction that never commits. IDs keep counting between tests. DDL commits the transaction | V 19, dbc/db/migrations/refresh.rs:1 to :14, fw/foundation/mod.rs:819, :823 |
| `app::testing::on_mysql()` | `true` in the MySQL run. Branch an assertion on it only where the two databases differ (V 19.1) | V 19 |
| Cost | Every SQLite test runs all migrations (104 Rust files today, 111 in PHP). No squashed schema (DECISIONS, Database). UNVERIFIED wall time | |
| `seed_once` | Not used: `Pest.php` seeds nothing. Rows that migrations insert are in every test | |
| `APP_ENV` | `refresh_database` refuses to boot unless `APP_ENV=testing`. See section 11 | fw/foundation/mod.rs:1133 |
| Config per test | `config([..])` (75) and `Config::set` (11) have no runtime setter. Write `fn name() -> Application { app::testing::configure().with_env("ENV_NAME", "v").create() }` in the test file and use `#[laravel::test(app = name)]`. `ENV_NAME` is the `#[env("..")]` of the Rust config section. A factory takes no argument: one factory per value | V 14.1 |
| A 5xx body | Tests run with `APP_DEBUG=true`, so a 500 has debug keys. A test that asserts `{"message":"Server Error"}` uses `#[laravel::test(app = production)]` (section 12) | V 0.9, V 6.3 |

## 5. Requests and acting as a user

| PHP (count) | Rust | Source |
|---|---|---|
| `$this->get($u)` (about 435) | `app.get(u).await`. Also `post`, `put`, `patch`, `delete`, `app.request(laravel::http::Method::HEAD, u)` | V 15.3 |
| `getJson($u)` 767, `deleteJson($u)` 137 | `get_json(&app, u).await`, `delete_json(&app, u).await` (section 12): `accept: application/json`, no body | fw/testing/request.rs:195 |
| `postJson($u, $d)` 586, `putJson` 121, `patchJson` 105 | `app.post(u).json(json!({..})).await`. It sets `content-type` and `accept`. Without data send `json!({})`: PHP sent `[]`, which a struct does not deserialize from | V 15.3, fw/testing/request.rs:293 |
| `$this->post($u, $d)` 39, `put` 7 | `.form([("k", "v")])`. Flatten nested data as PHP names it: `("sources[0][url]", "..")`. A nested value panics (`serde_urlencoded`). Form values arrive as strings | V 15.3, V 19.5, fw/testing/request.rs:313 |
| `$this->call('PUT', $u, [], [], [], $server, $raw)` 1 | `.header("content-type", "..").body(raw)` | fw/testing/request.rs:340 |
| `withHeader(s)` 52, `post($u, [], ['X-Inertia' => 'true'])` | `.header("x-inertia", "true")`, lowercase names | V 13.3 |
| `actingAs($user)` 1,016 | `.acting_as(&user)` on each request. `app.acting_as(..)` does not exist | V 12.7, fw/testing/request.rs:384 |
| `withToken($t)` 45, `withHeader('Authorization', 'Bearer '.$t)` 21 | `.token(&plain)` (`Authorization: Bearer ..`). The real guard runs | V 12.7 |
| `withCookie(...browserSessionCookie($u))` 4 | Log in through the login route, then `.with_cookies_from(&login)` and `.from("/admin/..")` on `/api` (auth.md section 9) | V 12.1, V 12.6 |
| `UploadedFile::fake()->image('b.png', w, h)` 11 | `.attach("photo", Attachment::fake_image("b.png", w, h))`, `use laravel::http::client::Attachment;`. PHP without a size: 10 by 10 | V 10.8 |
| `->image('a.jpg', ..)` 38, `('x.gif', ..)` 1 | `fake_image` panics unless the name ends in `.png`. Write `Attachment::fake_image("a.png", w, h).named("a.jpg")` and a `PORT NOTE` (the bytes are PNG). UNVERIFIED: `named`, and the extension `store` gives such a file | client/http/client/attachment.rs:108, :124 |
| `UploadedFile::fake()->create('doc.pdf', 100, 'application/pdf')` 5 | `Attachment::fake("doc.pdf", 100).mime("application/pdf")` (100 KB of zeros). UNVERIFIED | attachment.rs:83, :130 |
| `getContent()` 92, `status()`, `headers->get('ETag')` | `response.text()`, `response.status().as_u16()`, `response.header("etag")` (`Option<&str>`) | V 15.3 |
| `->json()` 160, `->json('a.b')` 576 | `response.json()` (a `serde_json::Value`), `json_at(&response, "a.b")` (section 12, `Null` when missing). A path with `*`: iterate by hand | V 15.3 |

**Users.** `acting_as` puts the user on the request, so no guard runs (httpc/auth/middleware.rs:145). This matches PHP `actingAs` on the `web` guard: an `auth:sanctum` route accepts the user and `current_access_token()` is `None`. A test of token abilities, expiry or the MCP token rules sends a real token with `.token(..)`. The test client always sends `sec-fetch-site: same-origin` (fw/testing/request.rs:169).

**Guard check (DECISIONS, Tests).** `acting_as` also passes on a route that has no guard (V 12.7). In each ported file, the first test that calls a guarded API route with `acting_as` gets two more requests, marked `// PORT NOTE: guard check (DECISIONS)`: the same request as a guest, `.assert_unauthorized()`, and the same request with `.token(&token.plain_text_token)` and the status of the `acting_as` request. Mint with `let token = app::support::auth::sanctum::create_token(&user, "test", &["*".to_owned()], None).await?;` (auth.md section 3, UNVERIFIED).

## 6. Response assertions (counts are the whole suite)

Each assertion returns `&TestResponse`, so they chain (V 15.3).

| PHP | Rust | Source |
|---|---|---|
| `assertOk` 1,249, `assertCreated` 131, `assertNoContent` 28, `assertForbidden` 172, `assertNotFound` 123, `assertUnauthorized` 64, `assertUnprocessable` 55, `assertMovedPermanently` 18, `assertTooManyRequests` 5, `assertSuccessful` 88 | the same name in snake case. `assert_no_content` also checks an empty body | V 15.3, fw/testing/response.rs:318 to :391 |
| `assertStatus(n)` 280 | `.assert_status(n)` | V 15.3 |
| `assertRedirect()` / `assertRedirect('/x')` 49 | `.assert_redirect()` / `.assert_redirect_to("/x")` | V 15.3, response.rs:435 |
| `assertJsonPath('a.0.b', v)` 668 | `.assert_json_path("a.0.b", v)`. An array value: `json!([..])`. A closure (8): `.assert_json_path_where("p", \|v: T\| ..)`, the type named in the closure | V 15.3 |
| `assertJsonCount(n, 'p')` 120 / `assertJsonCount(n)` 3 | `.assert_json_count_at("p", n)` (the arguments swap) / `.assert_json_count(n)` | V 15.3, response.rs:923 |
| `assertJsonValidationErrors(['a', 'b'])` 28, `('a')` 50 | `.assert_invalid(&["a", "b"])`, `.assert_invalid(&["a"])`. It reads the top-level `errors` key | V 15.3, response.rs:1455 |
| `assertJsonMissingPath` 77 | `.assert_json_missing_path(p)`. `null` counts as present, as in PHP | V 15.3 |
| `assertJsonStructure` 24 | `.assert_json_structure(json!(..))`, the same `*` syntax | V 15.3, response.rs:1113 |
| `assertJson([..])` 16, `assertExactJson` 16, `assertJsonFragment` 1 | `.assert_json(json!(..))` (a subset), `.assert_exact_json`, `.assert_json_fragment` | V 15.3, response.rs:1051 |
| `assertSee('x', false)` 64 | `.assert_see_html("x")`: the markup exactly | V 15.3 |
| `assertSee('x')` 22, `assertSeeText` 2, `assertDontSee` 3 | `.assert_see("x")` (plain or HTML-escaped), `.assert_dont_see("x")` | response.rs:757, :813 |
| `assertHeader(n, v)` 14, `assertHeader(n)`, `assertHeaderMissing` 2 | `.assert_header(n, v)` (exact), `.assert_header_present(n)`, `.assert_header_missing(n)` | V 15.3 |
| `assertCookieMissing(config('session.cookie'))` 2 | `.assert_cookie_missing(name)` with the Rust session cookie name | response.rs:261 |
| `assertGuest` 3, `assertAuthenticatedAs` 1 | `.assert_guest()`, `.assert_authenticated_as(&user)`. Both read the session, and panic on a route without one (an API route) | V 15.3, response.rs:1758, :1776 |
| Key order (`assertSame` on arrays) | No framework assertion checks key order. Use `assert_json_ordered(&response, path, json!(..))` (section 12) where the order is the contract | |

## 7. Inertia

`response.assert_inertia()` returns an owned `AssertablePage`. Chain on it in the same statement. It reads the HTML of a first visit and the JSON of an `x-inertia` visit (V 13.1, V 13.3).

| PHP closure (`Assert $page`, 134 `assertInertia`) | Rust | Source |
|---|---|---|
| `->component('Promises/Index')` 106 | `.component("Promises/Index")` | V 13.1 |
| `->where('a.0.b', v)` | `.equals("a.0.b", v)`. Objects match in any key order | V 13.1 |
| `->where('p', fn ($v) => ..)` | `.satisfies("p", \|v: serde_json::Value\| ..)` | inertia/testing.rs:282 |
| `->has('p')` 37 / `->has('p', n)` 71, `->count('p', n)` 2 | `.has("p")` / `.has_count("p", n)` | V 13.2 |
| `->missing('p')` 39 | `.missing("p")` | V 13.1 |
| `->whereNot('p', v)` 1 | `.satisfies("p", \|x: serde_json::Value\| x != json!(v))` | inertia/testing.rs:282 |
| `->url('/x')`, `->version('v')`, `->etc()` 1 | `.url("/x")` (the path), `.version("v")`, `.etc()` (only matters inside `scope`) | V 13.1, inertia/testing.rs:171, :385 |
| `$response->inertiaProps()` 2, `viewData('page')` 5 | `let page = response.assert_inertia();`, then `page.prop("p")` (`Option<&Value>`) or `page.page()` | inertia/testing.rs:102, :108 |

Page files: PHP `ensure_pages_exist` is on in tests (`config/inertia.php:43`). Rust checks the file only when `resources/js/pages` exists (fw/testing/response.rs:1262). `rust/resources/js` links to the PHP `resources/js` (DECISIONS), whose folder is `Pages`, and CI is case sensitive: `.component(..)` compares the name only.

## 8. Database, factories, seeders

| PHP (count) | Rust | Source |
|---|---|---|
| `assertDatabaseHas('t', [..])` 37 | `app.assert_database_has("t", json!({..})).await;` `null` is NULL, `false` matches `0`. A timestamp is the stored text, which differs on MySQL | V 15.4, V 19.1 |
| `assertDatabaseMissing` 12, `assertDatabaseCount` 17 | `app.assert_database_missing("t", json!({..})).await;`, `app.assert_database_count("t", n).await;` | V 15.4 |
| `assertSoftDeleted('users', ['id' => $id])` 1 | `app.assert_database_has("users", json!({ "id": id })).await;` then `app.assert_database_missing("users", json!({ "id": id, "deleted_at": null })).await;` | V 15.4 |
| `X::factory()->create()` (1,478 `factory(`) | `X::factory().create().await?` | V 11.9 |
| `->create(['col' => v])` | `create!(X::factory() { col: v }).await?`. With custom states: `X::factory().superadmin().create().name("v").await?` | V 11.9, V 15.1 |
| `->count(3)`, `->for(..)`, `->has(..)` | after the custom states: `.count(3)` (a `Vec`), `.for_(X::rel, &parent)`, `.has(X::rel, Y::factory().count(2))` | V 0.18, V 11.9 |
| `$this->seed(CrossingSeeder::class)` 3, `(PhonebookSeeder::class)` 2 | `app.seed(app::seeders::crossing_seeder::crossing_seeder).await;` (a `#[seeder]` function named as its class, DECISIONS) | V 11.9 |
| `$model->fresh()` 380 | `X::find_or_fail(m.id).await?`. Compared with null: `X::find(m.id).await?.is_none()`. A soft-deleted row is found, as PHP `fresh()` found it | V 11.5 |
| `$model->refresh()` 21 | `m = X::find_or_fail(m.id).await?;` with `let mut m` | V 11.5 |
| `DB::connection()->getDriverName() === 'sqlite'` 16 | `!app::testing::on_mysql()` | V 19 |
| `getPdo()->sqliteCreateFunction(..)` (13 sites, 8 files) | The test runs on MySQL only: first line `if !app::testing::on_mysql() { return; }` and one `PORT NOTE` (DECISIONS, Database) | |
| `require database_path('migrations/..')` then `->up()` (5) | The test checks the migrated database. If it needs the state before the migration: `// NOT PORTED: <reason>` in place of the test (DECISIONS, Database) | |
| `Schema::drop('t')` 3, `dropIfExists` 2 | Raw `DROP TABLE` (`queries.md` raw SQL rows). On MySQL it commits the test's transaction (fw/foundation/mod.rs:823): `TODO(port)` if the MySQL run fails | |
| `DB::table()->insert` 50, `DB::raw` | `queries.md` | |
| `DB::enableQueryLog`, `getQueryLog`, `listen`, `flushQueryLog` 5, `DB::transactionLevel` 2 | NO EQUIVALENT. `TODO(port)` | |

## 9. Fakes, time, services

Imports: `use laravel::http::client;`, `use laravel::{cache, event, queue, storage};`, `use laravel::time::Timestamp;` (V 14, V 15.4). Bind every fake to a name (`let _http = ..`): `let _ = client::fake()` drops it at once and the fake is off (`#[must_use]`, client/http/client/fake.rs:104). Create the fakes on the first lines of the test.

| PHP (count) | Rust | Source |
|---|---|---|
| `Http::fake()` 16 | `let _http = client::fake();`: every request gets an empty 200 | fake.rs:53 |
| `Http::fake(['host/*' => Http::response($body, $s)])` 160 | `client::fake().with("host/*", json!(..))` is a 200 with JSON, `.with("host/*", 503)` a bare status, `.with("host/*", "text")` a 200 with text. Status and body: `client::response().status(201).json(json!(..))`, or `.body("..")`, `.header(n, v)` | V 14.3, fake.rs:76, :278 to :308 |
| Several patterns | One builder, one `.with(..)` per pattern in PHP order. A URL takes the first pattern that matches anywhere in it. A second `client::fake()` hides the first while it lives, where PHP merged the two: merge a `beforeEach` fake and the test's fake into one builder | fake.rs:133, :493 |
| `Http::fake(fn ($request) => ..)` 23 | `.with("*", \|request: &client::Request\| ..)`, returning any form above, the same type in every branch (`client::response()..` when they differ). Write `client::Request`: the prelude's `Request` is the server request | fake.rs:458 |
| `Http::sequence()->push(..)`, `fakeSequence('p')` 15 | `.with("p", client::sequence().push(..).when_empty(..))`. An empty sequence without `when_empty` fails the request | fake.rs:92, :340 |
| `Http::preventStrayRequests()` 36 | `.prevent_stray_requests()` on the builder | V 14.3 |
| `assertSent(fn)` 22, `assertNotSent` 5, `assertSentCount` 43, `assertNothingSent` 24, `recorded()` 5 | `http.assert_sent(\|r\| ..)`, `.assert_not_sent(..)`, `.assert_sent_count(n)`, `.assert_nothing_sent()`, `.recorded()` (`Vec<(Request, Response)>`). `$r->url()` is `r.url()` with the query, `$r['k']` is `r.data()["k"]` (form values are strings), `hasHeader(n, v)` is `r.has_header(n, v)` | V 14.3, fake.rs:166 to :231, client/http/client/request.rs:85 |
| `Storage::fake('public')` 65, `('r2')` 19 | `let disk = storage::fake("public")?;`. It returns `Err` once anything resolved a disk: fake every disk first | V 14.4, httpc/storage.rs:195 |
| `Storage::disk(..)->assertExists`, `assertMissing`, `put`, `get` | `disk.assert_exists(p).await`, `disk.assert_missing(p).await`, `disk.put(p, contents).await?`, `disk.get(p).await?` (bytes), `disk.assert_contents(p, "..").await` | V 14.4 |
| `Queue::fake()` 11, `assertPushed(J::class)` 2, `assertNothingPushed()` 6 | `let queue = queue::fake();`, `queue.assert_pushed::<J>()`, `queue.assert_nothing_pushed()` | V 14.6, laravel-rust-queue-0.1.3/src/queue/fake.rs:361 |
| `Event::fake()` 1, `assertDispatched(X::class)` 2 | `let events = event::fake();`, `events.assert_dispatched::<X>()` | V 14.5 |
| `(new Job(..))->handle(app(X::class))` 13 | `app.job(Job { .. }).await.assert_succeeded()`. Expected to throw: `.assert_failed_with::<E>()` | V 14.6, fw/testing/queue.rs:342 |
| An observer or listener by itself | `app.listener(listener_fn, event).await?` | V 14.5 |
| `Cache::flush()` 51 | At the start of a test: drop it, each test has its own empty cache. Between two requests: `cache::flush().await?` | V 14.2, laravel-rust-cache-0.1.3/src/cache.rs:579 |
| `Cache::put` 37, `has` 41, `get` 4, `forget` 52 | `cache::put(k, v, 1.minute()).await?`, `cache::has(k).await?`, `cache::get::<T>(k).await?`, `cache::forget(k).await?`. Every write takes a lifetime | V 14.2 |
| `$this->artisan('cmd arg --opt=v')` 99 | `app.command("cmd arg --opt=v").await` (split as a shell splits). An argument with spaces: `app.command_args(["cmd", "a b"])` | V 14.7, fw/testing/console.rs:62, :69 |
| `assertSuccessful()`, `assertFailed()` 20, `assertExitCode(n)` 10 | `.assert_successful()`, `.assert_failed()`, `.assert_exit_code(n)` | V 14.7, console.rs:333 |
| `expectsOutput` 11, `expectsOutputToContain` 30, `doesntExpectOutputToContain` 4 | `.assert_output_contains(..)` for `console.line` (stdout), `.assert_error_output_contains(..)` for `info`, `success`, `warn`, `error` (stderr), `.assert_output_missing(..)`. PHP mixed the streams: read the ported command | V 14.7 |
| `$this->travel(5)->days()` 26 | `app.travel(5.days());`. The clock stays where it stopped until `app.travel_back();` | V 15.4 |
| `travelTo('2026-08-05 12:00:00')` 19, `Carbon::setTestNow(..)` 22, `Date::setTestNow(..)` 5 | `app.travel_to("2026-08-05T12:00:00Z".parse::<Timestamp>()?);` (the PHP app runs in UTC). A local time: `civil::date(2026, 7, 20).at(22, 0, 0, 0).in_tz("Asia/Damascus")?` with `use laravel::time::civil;` (UNVERIFIED). `setTestNow()` without an argument: `app.travel_back();` | V 15.4, docs/time.md#parsing-dates, fw/testing.rs:138 |
| `now()` in test code | `laravel::now()`, never the system clock | V 15.4 |
| `app(X::class)->m(..)` 400 | X is a `#[singleton]` (DECISIONS, Structure): `app.resolve::<X>().await.m(..)` (an `Inject<X>`, it panics when X cannot be built). X is a module of functions: `x::m(..)`. Read the ported file | fw/foundation/mod.rs:204, fwtests/authorization.rs:194 |
| `app()->instance(X::class, $o)`, `$this->mock(X::class)` 3, `Mockery::mock(X::class)` of the same services | `let x = app.swap(X { .. });` (an `Arc<X>`) before the first request that uses X. X is a `#[singleton]` of DECISIONS: `SquareWebpImageService`, `SafeRemoteImageFetcher`, `TransitRouteComposer`, `TransitCities`, `PromisePreview`, `CardRenderer`, built with the test constructor its port gives. Mockery expectations (`shouldReceive`, `once`, 39 lines) have no equivalent: assert the outcome. UNVERIFIED | fw/testing.rs:198, docs/testing.md#swapping-services |
| `app()->instance(AgentContext::class, ..)` (2 tests and `agentToken`) | DECISIONS: `AgentContext` lives in the request. The test sends a token request instead, or passes the context to `call_tool` (section 12) | |
| `Socialite::shouldReceive('driver')` 3, `Mockery::mock(FilesystemAdapter::class)` 3 | NO EQUIVALENT, `TODO(port)` (social login: V 18). A disk mock may become `storage::fake("r2")?` with real files | |
| `Log::spy()` + `shouldHaveReceived` 2 | NO EQUIVALENT, `TODO(port)`. See `services.md` row `Log::spy` | |
| `Exceptions::fake()` 5, `assertReported(X::class)` 4 (`TierlistXAutomationTest`, from jobs) | In a request: `.assert_reported::<X>()`. Outside a request: NO EQUIVALENT, `TODO(port)` | fw/testing/response.rs:1920, docs/errors.md#testing-errors |

## 10. Pest structure and expectations

| Pest | Rust |
|---|---|
| `beforeEach(fn () => ..)` with `$this->x = ..` | `async fn set_up() -> laravel::Result<SetUp>` (or `set_up(app: &Application)` when it sends a request or moves the clock) and `struct SetUp { x: User, .. }`, one field per `$this->` property. First line of each test: `let s = set_up().await?;`. A `beforeEach` that only fakes returns the guard: `fn fake_http() -> client::HttpFake`, then `let _http = fake_http();` |
| `afterEach` 9 | Drop it when it resets time, cache or config: each test has its own application. File cleanup: a `Drop` guard struct. Otherwise `TODO(port)` |
| `describe('x', fn)` 34 | `mod x { use super::*; .. }`. Its `beforeEach` becomes the `set_up` of that module |
| Named `dataset('d', [..])` 17 and inline `->with([..])` 76 | One `#[laravel::test]` per case. The body moves to `async fn <test>(app: &Application, case: Case) -> laravel::Result<()>`. Data-only cases: `const D: &[&str] = &[..]` and wrappers that pass `D[0]`, `D[1]`. Closure cases: `match name { "create" => .., _ => unreachable!() }` in the body. Generate the wrappers with `cases!` below. Never loop over cases in one test: they would share one database |
| `})->throws(X::class, 'msg')` 12 | The call that throws is caught as in `toThrow`, and the test returns `Ok(())`. Do not let `?` carry the error out |
| `expect(fn () => ..)->toThrow(X::class)` 73 | `let Err(error) = f().await else { panic!("expected X") };` then `assert!(error.is::<X>(), "{error}");` (core/error.rs:227). `let .. else` compiles where `unwrap_err()` needs `T: Debug`. A `DomainActionException` subclass: `assert!(error.downcast_ref::<DomainActionException>().is_some_and(\|e\| e.class == "DirectoryActionException"));` with `use app::exceptions::domain_action_exception::DomainActionException;` (DECISIONS, core.md section 2). A message: `assert!(error.to_string().contains(".."));`. When `f` returns `Result<_, DomainActionException>`, `error` is the struct: assert `error.class` and `error.kind` |
| `not->toThrow()` 4 | `f().await?;` |
| `toBe($b)` 2,253, `toEqual` 13, `not->toBe` 60 | `assert_eq!(a, b)`, `assert_ne!`. JSON as `Value`: `assert_eq!(json_at(&r, "p"), json!(..))` |
| `toBeTrue` 307, `toBeFalse` 230, `toBeNull` 172, `not->toBeNull` 139 | `assert!(x)`, `assert!(!x)`, `assert!(x.is_none())` or `assert!(v.is_null())`, `is_some()` |
| `toContain` 522, `not->toContain` 161 | `assert!(s.contains("x"))`, `assert!(list.contains(&x))` |
| `toHaveKey('a.b')` 40, `not->toHaveKey` 154, `toHaveKeys` 19 | `assert!(value_at(&v, "a.b").is_some())` (section 12, Pest keys use dots) |
| `toHaveCount(n)` 138, `toBeEmpty` 3, `not->toBeEmpty` 93 | `assert_eq!(x.len(), n)`, `assert!(x.is_empty())` |
| `toMatch('/re/')` 31, `toStartWith` 28, `toEndWith` 16 | `regex::Regex::new(r"re").unwrap().is_match(&s)` (`regex` is a dependency; DECISIONS, Code that needs care), `starts_with`, `ends_with` |
| `toBeGreaterThan(OrEqual)`, `toBeLessThan(OrEqual)` 101 | `assert!(a > b)` and so on |
| `toBeString` 47, `toBeArray` 21, `toBeInt` 6, `toBeInstanceOf` 7 | On a `Value`: `assert!(v.is_string())`, `assert!(v.is_array() \|\| v.is_object())`, `assert!(v.is_i64())`. On a typed value the compiler checks it: drop the line with a `PORT NOTE` |
| `toBeIn([..])` 15 | `assert!([a, b].contains(&x))` |
| `toEqualCanonicalizing` 28, `toMatchArray` 38 | Sort both `Vec`s, then `assert_eq!`. `toMatchArray`: `assert_eq!` each listed key |
| `->and($x)` 2,312, a message `toBe($b, 'msg')` | A new `assert` line, `assert_eq!(a, b, "msg")` |

```rust
// tests/support/mod.rs. One #[laravel::test] per case.
macro_rules! cases {
  ($body:ident { $($name:ident => $case:expr),+ $(,)? }) => {
    $(
      #[laravel::test]
      async fn $name(app: laravel::Application) -> laravel::Result<()> {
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

UNVERIFIED: no framework test puts `#[laravel::test]` in `macro_rules!` output. If CI rejects it, write the wrappers by hand.

## 11. Things PHP tests do that have no runtime switch

| PHP | Rust |
|---|---|
| `$this->app['env'] = 'x'`, `config(['app.env' => ..])` (11: `MetricsAccessTest`, `DevAutoLoginEnvironmentTest`, `AdminApiRoutesTest`; `OpenApiSpecTest` is not ported) | DECISIONS (Tests): the test builds its own application with that `APP_ENV`. Not from `app::testing::configure()`: its `refresh_database` refuses to boot outside `testing` (fw/foundation/mod.rs:1133). UNVERIFIED shape without a database: `app::configure().for_testing(env!("CARGO_MANIFEST_DIR")).with_envs([("DB_CONNECTION", "sqlite"), ("DATABASE_URL", "sqlite::memory:"), ("AUTO_LOGIN_DEV", "false")]).with_env("APP_ENV", "production").create()`. It has no tables: a test that needs rows is `TODO(port)` |
| `withoutMiddleware(AutoLoginDevUser::class)` 8 | Drop it: `AUTO_LOGIN_DEV=false` in `src/testing.rs` makes it a no-op. `PORT NOTE` |
| `withoutMiddleware(ThrottleRequests::class)` 1, `(ModuleCapabilityGuard::class)` 1 | NO EQUIVALENT. `TODO(port)` |
| A middleware called directly with `Request::create` (`Unit/MiddlewareTest.php`, 3) | A request to a real route that has the middleware. `PORT NOTE` |
| `Actor::fromRequest(Request::create('/'))` with `setUserResolver(fn () => $user)` (14, the policy tests) | The session actor of that user. `TODO(port)`: report that `auth.md` needs a constructor for it. Do not build a server `Request` by hand |
| `SeoMeta::resolve(Request::create($uri))` (about 50) | `seo_meta::resolve(&SeoRequest::new(uri)).await?` (`app::support::seo::seo_meta`, inertia.md row `SeoRequest`) |
| Sticky state: `actingAs`, `withHeaders`, `withToken` apply to every later request in the PHP test | Rust state is per request. Repeat `.acting_as(&u)`, `.header(..)` and `.token(..)` on each request that PHP sent after the call |

## 12. The shared helpers (`rust/tests/support/`)

The coordinator ports them line by line under the rows of this appendix, `models.md`, `queries.md`, `auth.md` and `mcp.md`. `mod.rs` starts with `#![allow(dead_code, unused_imports, reason = "each test binary uses part of the shared helpers")]` (an unused helper fails clippy, V 0.20), declares `pub mod contract; pub mod fixtures; pub mod http; pub mod pest;`, re-exports each with `pub use self::x::*;`, and holds `cases!` (section 10). `http.rs` is complete (rustfmt clean):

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

/// The application as production answers a 5xx: `APP_DEBUG=false` (verified.md 6.3).
pub fn production() -> Application {
  app::testing::configure().with_env("APP_DEBUG", "false").create()
}
```

`pest.rs` (from `Pest.php`; uses: `callTool` 311, `agentToken` 185, `toolPayload` 166, `capabilityUser` 157, `moduleStaff` 136, `toolText` 91, `agentUser` 88, `mcp*` 60). The MCP bodies are `mcp.md` section 9:

```rust
/// PHP `$attributes` arrays hold only these keys (78 `permissions`, 11 `role`, 3 `is_banned`, 1 `permission_scopes`).
#[derive(Default)]
pub struct UserAttrs { pub role: Option<&'static str>, pub permissions: Option<Vec<&'static str>>, pub is_banned: Option<bool>, pub permission_scopes: Option<serde_json::Value> }
pub async fn agent_user(attrs: UserAttrs) -> laravel::Result<User>; // role defaults to "user"
pub async fn capability_user(capabilities: &[&str], transit_cities: Option<&[&str]>) -> laravel::Result<User>;
pub async fn module_staff(module: &str, attrs: UserAttrs) -> laravel::Result<User>;
/// Mints the token only: AgentContext is per request (DECISIONS), so nothing is bound. PHP's default ttl is "30d".
pub async fn agent_token(user: &User, abilities: &[&str], ttl: &str) -> laravel::Result<(PersonalAccessToken, String)>;
pub async fn mcp_call(app: &Application, plain_token: &str, payload: serde_json::Value) -> TestResponse; // POST /mcp/admin
pub async fn mcp_tool_names(app: &Application, plain_token: &str) -> Vec<String>;
pub async fn mcp_search_tool_names(app: &Application, plain_token: &str, query: &str) -> Vec<String>;
pub async fn mcp_execute_tool(app: &Application, plain_token: &str, tool: &str, arguments: serde_json::Value) -> serde_json::Value; // last SSE `data:` line of response.text()
// call_tool, tool_payload, tool_text: TODO(port) until mcp.md section 9 compiles. call_tool takes the
// AgentContext::r#for(user, token) that the test builds after agent_token.
```

`fixtures.rs` (from `Support/Fixtures.php`; uses: `seedCity` 148, `transitRoute` 132, `transitDraft` 73, `seoMetaFor` 52, `promisePayload` 31, `compassRun` 23, `placePhoto` 21, `photonFeature` 21, `spatialValue` 5). PHP `$attributes` and `$overrides` arrays become a `serde_json::Value` object merged over the defaults:

```rust
pub async fn seed_city(id: &str, overrides: serde_json::Value) -> laravel::Result<String>;
// spatial_value: TODO(port), the return type follows the queries.md spatial rows (JSON text on SQLite, ST_GeomFromGeoJSON on MySQL).
pub async fn transit_draft(city_id: &str, overrides: serde_json::Value) -> laravel::Result<RouteDraft>;
pub async fn transit_route(id: &str, city_id: &str, overrides: serde_json::Value) -> laravel::Result<Route>;
pub async fn place_photo(place_id: i64, sort: i32, name: &str) -> laravel::Result<PlacePhoto>; // TODO(port): an 800x600 PNG through the PlaceImageService port, its input type decides
pub async fn seo_meta_for(uri: &str) -> laravel::Result<SeoData>; // seo_meta::resolve(&SeoRequest::new(uri)), inertia.md
pub fn photon_feature(name: &str, osm_value: &str, lng: f64, lat: f64) -> serde_json::Value;
pub async fn compass_run(overrides: serde_json::Value) -> laravel::Result<CompassResult>;
pub async fn promise_payload(overrides: serde_json::Value) -> laravel::Result<serde_json::Value>;
```

`contract.rs` (from `Support/Contract.php`, 173 lines; `assertMatchesContract` 260 uses): port line by line. Do not use a JSON Schema crate: the PHP validator checks a subset on purpose (`$ref`, `type`, `enum`, `properties`, `additionalProperties`, `required`, `items`, `anyOf`, `oneOf`, `allOf`), and a full validator fails on keywords PHP ignores. PHP decodes objects to `stdClass` to tell `{}` from `[]`; `serde_json::Value` keeps `Object` and `Array` apart, so the `stdClass` branch is the `Object` arm.

```rust
pub fn contract_spec() -> &'static serde_json::Value; // std::sync::OnceLock, reads repo_path("docs/reference/openapi.json")
pub fn contract_response_schema(method: &str, path: &str, status: u16) -> serde_json::Value; // PHP default status 200
pub fn contract_resolve(node: &serde_json::Value) -> serde_json::Value;
pub fn contract_violations(value: &serde_json::Value, schema: &serde_json::Value, at: &str) -> Vec<String>; // PHP default at "$"
pub fn contract_json_type(value: &serde_json::Value) -> &'static str;
#[track_caller]
pub fn assert_matches_contract(response: &TestResponse, method: &str, path: &str);
```

## 13. PHP test categories that do not translate one to one

DECISIONS (Tests): tests of PHP tooling (Pint, the Scramble export, scans of PHP source, the Dockerfile) are not ported. A test of the OpenAPI contract is ported against `docs/reference/openapi.json`, which stays frozen. A file that is not ported gets no Rust file: report it with its reason, and the coordinator writes `-` in `tests-manifest.tsv`.

| Category (files) | Verdict |
|---|---|
| HTTP and JSON behavior, policies, services, commands (about 210 files) | Port one to one |
| `Contract/*`, `Tooling/ApiContractTest`, `ContractValidatorTest` | Port. They check Rust responses against the same frozen `openapi.json` |
| `Tooling/OpenApiSpecTest`, `DocumentedArrayShapeTest` (Scramble), `BuildArgsTest` (Dockerfile), `RefusalDocsTest`, `ValidatedInputDocumentedTest`, `McpToolContractTest`, `EnvExampleTest`, `RouteFilesLoadedTest` (scan PHP source) | Not ported |
| `Tooling/RouteMapTest` | Replace with a Rust check against the same golden (section 14) |
| `Tooling/ApiSecurityDocsTest`, `A11yRouteCoverageTest`, the route parts of `ApiLayeringTest` | Port with `app.routes().iter()` (`RouteInfo { methods, uri, handler, middleware, .. }`, fw/foundation/mod.rs:276, httpc/routing/table.rs:148). Middleware are Rust type names, not PHP aliases. The parts that scan `app/Models/*.php` are not ported |
| `Tooling/DocsIndexCoverageTest`, `TerminologyPathsTest`, `Unit/CapabilityCatalogueParityTest` | Repo files, not PHP code: plain file checks with `repo_path` |
| `RoleGrantsMigrationPinsTest` (reads two PHP migration files) | Port against the `rust/database/migrations/*.rs` files of the same name |
| `Pwa/ServiceWorkerTest`, `Seo/StaticCardsTest`, `Seo/RecordCardEndpointTest` (run `node` through `Process`) | The `node` parts are not ported: they test frontend assets. Port the HTTP parts |
| `Vite::useHotFile` 2, `public/build/manifest.json` 4 | `inertia.md` owns the Vite helper. `TODO(port)` until it does |
| Blade output (`assertSee` on the root view, `Seo/*` head tags) | Port. Assert the same strings on the MiniJinja root view, or use `assert_head()` (docs/testing.md#testing-head-metadata) |
| `PerformanceOptimizationTest`, `QueryCachingAndBatchingTest`, `XStatusReadOnlyTest` query-log parts | NO EQUIVALENT (section 8). Port the rest |

## 14. Golden files

| Golden | Writer | Rust reads it |
|---|---|---|
| `docs/reference/openapi.json` | none: frozen (DECISIONS, Tests) | `contract_spec()` through `repo_path` |
| `docs/reference/routes-api-map.md` | PHP `RouteMapTest` with `UPDATE_ROUTE_MAP=1` | `tests/tooling/route_map.rs` parses the Method and Path columns and compares them as a set with `app.routes()`: drop `HEAD`, join methods with `\|`, apply the PHP filter regex. Name, Handler and Guards columns are PHP only. UNVERIFIED: the Rust URI form of optional parameters |
| `rust/tests/fixtures/mcp/*.txt` | a PHP test (DECISIONS, Tests) | the MCP tests compare `response.text()` byte for byte |
| `tests/Fixtures/*.kml`, `resources/data/*.json`, `resources/og/cards.json` | committed | `repo_path("..")`. `Attachment::from_path` reads relative to `rust/`: write `"../tests/Fixtures/x.kml"` |

The Rust suite never writes a golden file.

## 15. Gotchas that fail silently or late

1. `let r = app.get("/").await.assert_ok();` does not compile (E0716): the response is a temporary. Bind first: `let response = app.get("/").await; response.assert_ok();`. One chained statement is fine (V 15.3).
2. A database assertion without `.await` checks nothing (`#[must_use]`, so only a warning, which clippy turns into an error) (fw/testing/database.rs:178).
3. Framework JSON equality ignores key order (`assert_exact_json`, `assert_json_path`, Inertia `equals`). PHP `assertSame` on arrays did not. Use `assert_json_ordered` where order matters.
4. PHP compared decoded arrays: `->where('p', [])` and `assertJsonPath('p', [])` passed for both `[]` and `{}`. Rust compares JSON: write the one the PHP response sends.
5. `json!(36.0)` does not equal `36` (`serde_json::Number`). Copy the number as PHP wrote it.
6. Rust JSON is parsed before it is compared, so PHP escapes (`\/`, `\u0627`) never appear. Never compare `response.text()` with a PHP JSON string, except the MCP goldens of section 14.
7. `assertJsonCount(n, 'p')` has the count first. `assert_json_count_at("p", n)` has it second.
8. `.form()` panics on nested data. Flatten the keys (section 5).
9. A literal ID passes on SQLite (IDs start at 1 in each test) and fails on MySQL (IDs keep counting). Use `model.id`.
10. A timestamp, a `Decimal` or a JSON column read back or asserted in the database differs on MySQL (V 19.1). Branch on `on_mysql()` or compare values.
11. An unused `use` or helper fails clippy. Import what the file calls.

## 16. Worked example: `tests/Feature/AboutTest.php`

Target `rust/tests/feature_a_f/about.rs`. `modgen.py` adds `mod about;` to `tests/feature_a_f/main.rs`. rustfmt passed on this file with the repo `rustfmt.toml`.

```rust
//! tests/Feature/AboutTest.php

use laravel::http::client;
use laravel::testing::prelude::*;

#[laravel::test]
async fn the_about_page_renders_with_non_bot_github_contributors(app: Application) {
  // PORT NOTE: Cache::flush() dropped. Each test starts with an empty memory cache.
  let _http = client::fake().with(
    "api.github.com/*",
    json!([
      {"login": "hadealahmad", "type": "User", "avatar_url": "https://avatars.githubusercontent.com/u/1", "html_url": "https://github.com/hadealahmad", "contributions": 10},
      {"login": "github-actions[bot]", "type": "Bot", "avatar_url": "https://avatars.githubusercontent.com/u/2", "html_url": "https://github.com/apps/github-actions", "contributions": 1},
    ]),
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
  let _http = client::fake().with("api.github.com/*", 500);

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
//   notes:      needs the /about handler and the About page; the fake guard stays bound until the request ends
```

Rows used: section 2 (path, header, names), 3 (`app: Application`), 7 (`component`, `has('p', 1)` to `has_count`, `where` to `equals`), 9 (`Http::fake` with `Http::response`: a JSON value is a 200, `500` is a bare status, V 14.3; `Cache::flush` at the start dropped).
