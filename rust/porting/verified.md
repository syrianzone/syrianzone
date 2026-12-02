# Verified cookbook: Laravel Rust 0.1.3

Every snippet in this file is copied by a script from code that compiled and passed in GitHub Actions (workflow `rust`,
both jobs green on the commit that last changed this file). The code is in `rust/src/probe/`, `rust/tests/probe/` and
`rust/database/migrations/9999_*`. Every JSON body, status and header in this file is a value that a test asserts, or
that a test printed in CI. A statement that no test covers is marked UNVERIFIED.

How to use it: find the PHP idiom, copy the Rust form with its `use` lines, keep the names. When this file and the
framework docs disagree, this file is right for 0.1.3. Sections 1 to 17 were written from runs on SQLite in memory.
CI now runs every test on MySQL 8.4 too: section 19 has what MySQL does differently.

Sections: [0 Traps](#0-traps-read-first), [1 Wiring](#1-wiring), [2 Routes](#2-routes-and-groups),
[3 Parameters](#3-route-parameters-and-model-binding), [4 Handler arguments](#4-handler-arguments),
[5 Responses](#5-responses-and-redirects), [6 Errors](#6-abort-errors-and-their-bodies), [7 Middleware](#7-middleware),
[8 Rate limit](#8-rate-limit), [9 Session](#9-session), [10 Validation](#10-validation), [11 Database](#11-database),
[12 Auth](#12-auth), [13 Inertia](#13-inertia), [14 Services](#14-services), [15 Tests](#15-tests),
[16 Does not exist](#16-does-not-exist-or-does-not-work-in-013), [17 Wire differences](#17-wire-differences-from-laravel-php),
[18 Not verified](#18-not-verified).

The file is long. Read one section at a time: the number before each title is its first line in this file.

```text
   96  0. Traps, read first
  138  1. Wiring
  196  2. Routes and groups
  307  3. Route parameters and model binding
  426  4. Handler arguments
  563  5. Responses and redirects
  682  6. Abort, errors and their bodies
  684    6.1 Abort forms
  723    6.2 The framework's own error bodies on API routes
  743    6.3 The body of a 5xx
  778    6.4 A 405 is HTML until a responder makes it JSON
  906    6.5 Error types
 1001    6.6 Errors on web routes
 1033  7. Middleware
 1140  8. Rate limit
 1189  9. Session
 1243  10. Validation
 1260    10.1 An input struct with the common rules
 1485    10.2 The 422 body
 1650    10.3 Who may submit: the four forms
 1814    10.4 Validating in the handler
 1889    10.5 PATCH: `Sometimes`, and `unique` that ignores the route's model
 1953    10.6 Messages in Arabic
 2065    10.7 The query string
 2246    10.8 An uploaded file
 2319    10.9 A custom rule
 2340  11. Database
 2342    11.1 Migrations
 2535    11.2 Models
 2721    11.3 Create, casts, and the JSON of a model
 2909    11.4 Update, increment, delete, soft delete by hand
 2968    11.5 Typed queries
 3120    11.6 Relations, counts, the pivot
 3232    11.7 Raw SQL and the table builder
 3341    11.8 Transactions
 3381    11.9 Factories and a seeder
 3532    11.10 Pagination
 3745    11.11 Handlers that write
 3920    11.12 A string key
 3962    11.13 Hooks and model events
 4012  12. Auth
 4030    12.1 Session login and logout
 4203    12.2 A route that needs a user, a guest, optional auth
 4261    12.3 Policies
 4370    12.4 API tokens in the Laravel Sanctum format
 4523    12.5 Optional token auth, and the 500 on a stateless route
 4630    12.6 An API group with a session (PHP `statefulApi()`)
 4689    12.7 In tests
 4697  13. Inertia
 4707    13.1 A page with props and shared props
 4831    13.2 Deferred and optional props
 4860    13.3 An Inertia visit, and a page without a handler
 4893    13.4 Forms: redirect back with errors, with flash data
 5010  14. Services
 5029    14.1 A config section and a container service
 5134    14.2 The cache
 5196    14.3 The HTTP client
 5274    14.4 File storage
 5323    14.5 An event and a listener
 5403    14.6 A queued job
 5465    14.7 A console command and the schedule
 5577    14.8 Logging
 5582  15. Tests
 5584    15.1 Layout
 5657    15.2 The forms of a test
 5674    15.3 Requests and assertions that the probes use
 5722    15.4 The database, the clock, console commands
 5819    15.5 Fakes
 5830  16. Does not exist or does not work in 0.1.3
 5862  17. Wire differences from Laravel PHP
 5897  18. Not verified, and after it 19. MySQL 8.4
```

## 0. Traps, read first

1. **No route names.** A route is named by its handler function. `route!(handler, params)?` and `redirect!(handler)`
   replace `route('name')`. A handler that serves two URIs cannot be the target of `route!`, `redirect!` or
   `Redirect::intended`: the call fails at run time with a 500. Give a second URI its own handler.
2. **The last argument of a handler reads the body.** `Request`, `Valid<T>`, `ValidRequest<T>` and `Json<T>` are last,
   and a handler has one of them. Everything else comes before it.
3. **`Option<Authenticated<User>>` does not compile.** The optional form is `Auth<User>` and `auth.user().await?`.
4. **`Auth<User>` and `Authenticated<User>` answer 500 on an API route** that has no session and no request guard. The
   api group is stateless. See 12.4 and 12.5.
5. **An input struct without an authorization does not compile.** Write `#[validate(anyone)]`,
   `#[validate(authenticated)]`, `#[validate(authorize(..))]` or `impl ValidatesRequest`.
6. **Validation messages are English only.** There is no translation file. Arabic needs `.message("..")` on each rule
   and `label = ".."` on each field. See 10.6.
7. **`Query<T>` never answers 422.** A bad optional value falls back to its default without a word, and a bad required
   value is a 400. PHP answered 422. See 10.7 for a strict helper.
8. **A 405 on an API path is an HTML page** unless the client sends `Accept: application/json`. See 6.4 for the fix.
9. **In tests every 5xx body has debug keys** (`error`, `file`, `line`, `causes`), because `APP_DEBUG` is on. Assert a
   production body with an application built with `APP_DEBUG=false`. See 6.3.
10. **No soft deletes in models.** `table.soft_deletes()` only makes the column. Every read adds
    `Post::deleted_at.is_null()` by hand. See 11.4.
11. **`create!` with a related model leaves the relation loaded**, so `Json(post)` then prints the nested `author`.
    Use `post.without_relations()`, or pass `author_id`. See 11.3.
12. **Timestamps print as `2026-12-01T10:20:30Z`.** PHP printed `2026-12-01T10:20:30.000000Z`. See 17.
13. **A `Decimal` prints as a JSON string, and SQLite drops trailing zeros** (`"12.5"` for 12.50). See 11.3.
14. **The pivot of a many-to-many relation serializes as `join`**, not `pivot`.
15. **`Redirect::to("/path")` sends a relative `Location`.** `redirect!` and the framework's own redirects send an
    absolute URL.
16. **`laravel::config().section::<T>()` cannot be bound with `let`** (error E0716). Bind `laravel::config()` first.
17. **Inside a `#[middleware]` function do not import `laravel::http::Middleware`.** It is in scope, and the import is
    an `unused_imports` error under `clippy -D warnings`.
18. **Custom factory states come before `for_`, `has` and `count`.** Those return the generic factory.
19. **Tests run on SQLite in memory** (`DATABASE_URL=sqlite::memory:` in `src/testing.rs`). With a database file, 4 or
    5 tests of each CI run failed while booting with "the SQLite database is locked by another connection's write".
20. **A helper in `tests/<bin>/support.rs` that no test uses fails clippy** (`dead_code`, standard Rust).
21. **`constrained('table')` has no argument.** `foreign_id("x").constrained()` reads the table from the column name,
    and `.references("table")` names it.
22. **A write that is not on a model runs no hook and no event.** Observed for `db::table(..).insert(..)` (11.13). The
    docs say the same of `db::query!`, `upsert` and a bulk `update!`.
23. **A response struct, a model field and a `json!` map keep their declared order** (`serde_json` has
    `preserve_order` on). Declare fields in the order of the PHP array.

## 1. Wiring

`src/lib.rs` declares the module. A file that no `mod` line reaches is not compiled, and its handlers, listeners,
commands and seeders do not exist.

```rust
pub mod probe;
```

The route files mount a group. The probe URIs start with `/api/probe` and `/probe`.

```rust
// The framework probes of porting/verified.md. Remove this line together with src/probe.
route.prefix("/probe").group(crate::probe::routes::api);
```

```rust
// The framework probes of porting/verified.md. Remove this line together with src/probe.
route.prefix("/probe").group(crate::probe::routes::web);
```

`src/app.rs` registers the error handler and the global middleware.

```rust
.with_errors(|errors, _| {
  probe::errors::configure(errors);
})
.with_middleware(|middleware, _| {
  middleware.append(probe::middleware::stamp_global);
  // ...
})
```

`src/testing.rs` builds the application of the tests. The database line is the one that matters.

```rust
// NOTE: in memory, not a file. With a file, `refresh_database` hands numbered copies of it from one test to the
// next, and on SQLite the next test sometimes found the copy still locked by the previous one: "the SQLite
// database is locked by another connection's write" while booting, in 4 or 5 tests of each CI run. An in-memory
// database belongs to one test, which migrates it when it boots.
("DATABASE_URL", "sqlite::memory:"),
```

`Cargo.toml` additions of the probes: `hex = "0.4"` and `sha2 = "0.11"` (API tokens), `serde_urlencoded = "0.7"`
(strict query). All three were in `Cargo.lock` already as dependencies of the framework.

What the port takes over from the probes:

- `src/models/user.rs` has the field `role` with `#[default]`, and the migration `9999_01_01_000005` adds the column
  when it is not there. The migration `9999_01_01_000006` makes `personal_access_tokens` when it is not there. Both do
  nothing once the ported migrations made the column and the table.
- `show_login` in `src/probe/auth.rs` carries `#[laravel::auth::page(login)]`. The real login page takes the mark, and
  the probe loses it (12.2).
- `TokenGuard` and `issue_token` (12.4), `resolve_api_user` (12.5), `strict_query` (10.7) and the responder of
  `errors::configure` (6.4) can move into the app as they are.
- To remove the probes: `src/probe/`, `tests/probe/`, `database/migrations/9999_*`, `resources/views/probe/`, the line
  `pub mod probe;`, the two route lines above, and the two probe lines of `src/app.rs`.

## 2. Routes and groups

PHP `Route::prefix('v1')->middleware(..)->group(..)`. The api route file gets the `/api` prefix from
`routing.api(..)`. A nested `prefix` adds to it.

```rust
use laravel::auth::Authenticate;
use laravel::cookie::EncryptCookies;
use laravel::http::middleware::Throttle;
use laravel::prelude::*;
use laravel::session::StartSession;

use super::auth::{self, TokenGuard};
use super::middleware::{StampVersion, require_header, stamp_group, stamp_region};
use super::{database, http, inertia, services, validation};
```

```rust
pub fn api(route: &mut Router) {
  route.get("/ping", http::ping);
  route
    .get("/limited", http::text)
    .middleware(Throttle::per_minute(2).bucket("probe-limited"));
  route.get("/aborts/{case}", http::aborts);
  route.get("/status-errors/{case}", http::status_error);
  route.get("/domain-error", http::domain_error);
  route.get("/rooms/{room}", http::response_error);
  route.get("/accepted", http::accepted);
  route.get("/teapot", http::teapot);
  route.post("/created", http::created);
  route.delete("/no-content", http::no_content);

  // Services.
  route.get("/cache/count", services::cached_count);
  route.delete("/cache/count", services::forget_count);
  route.get("/weather", services::weather);
  route.post("/export", services::export);
  route.post("/posts/{post}/announce", services::announce);
  route.post("/upload", validation::upload);
  route.get("/sectors/{sector}", http::show_sector);

  // PHP `statefulApi()`: API routes that also read the browser session. The api group has no session, so the group
  // adds the two middleware that make one. `Auth<User>` then answers `None` for a guest and not a 500.
  route
    .prefix("/stateful")
    .middleware((EncryptCookies::default(), StartSession))
    .group(|route| {
      route.get("/whoami", auth::whoami);
      route.get("/dashboard", auth::api_dashboard);
    });

  // A second version prefix, with a group middleware. PHP: Route::prefix('v1')->middleware(..)->group(..).
  route.prefix("/v1").middleware(stamp_group).group(|route| {
    route.get("/ping", http::ping_v1);
    route.get("/items/{id}", http::item);
    route.get("/kinds/{kind}", http::kind);
    route.delete("/quran-bookmarks/{surah}/{ayah}", http::ayah);
    route.get("/archive/{year?}", http::archive);
    route.get("/files/{*path}", http::files);
    route.get("/extractors/{id}", http::extractors);
    // ...
  });
}
```

Observed:

- `GET /api/probe/ping` gives `200 {"pong":true,"version":"root"}`, `content-type: application/json`.
- `GET /api/probe/v1/ping` has the group's header. `GET /api/probe/v1/ping/` (trailing slash) is the same route, 200.
- The handler names the route. `route!(http::item, 42)?` is `http://localhost/api/probe/v1/items/42` (absolute, from
  `APP_URL`, `http://localhost` in tests).
- One handler may serve several routes (`http::ping_v1` serves four). `route!(http::ping_v1)` then fails with:
  ``"`app::probe::http::ping_v1` handles more than one route (/api/probe/v1/guarded, /api/probe/v1/ping,
  /api/probe/v1/stamped, /api/probe/v1/unstamped): give each its own handler, or make the others redirects with
  `route.redirect(..)`"``. A `redirect!` or `Redirect::intended` to such a handler is a 500 with the same text.
- `route.redirect("/old-target", "/probe/target")` is a 302 and `route.permanent_redirect("/older/{page}",
  "/probe/target?from={page}")` is a 301 with the parameter filled in. Neither needs a handler.
- `HEAD` reaches a `GET` route (empty body, `content-length` of the GET body). `OPTIONS` on a route without an
  `OPTIONS` handler is `200` with `allow: GET,HEAD`.

```rust
#[laravel::test]
async fn groups_prefixes_and_a_second_version(app: Application) {
  let root = app.get("/api/probe/ping").await;
  assert_eq!(wire(&root), r#"200 {"pong":true,"version":"root"}"#);
  root
    .assert_header("content-type", "application/json")
    .assert_header("x-probe-global", "1")
    .assert_header_missing("x-probe-group");

  let v1 = app.get("/api/probe/v1/ping").await;
  assert_eq!(wire(&v1), r#"200 {"pong":true,"version":"v1"}"#);
  v1.assert_header("x-probe-group", "v1").assert_header("x-probe-global", "1");

  // Routing ignores a trailing slash.
  app.get("/api/probe/v1/ping/").await.assert_ok();
}

#[laravel::test]
fn routes_are_named_by_their_handler(_app: Application) -> laravel::Result<()> {
  assert_eq!(route!(http::item, 42)?, "http://localhost/api/probe/v1/items/42");
  assert_eq!(route!(http::target)?, "http://localhost/probe/target");

  // `ping_v1` handles four routes, so no URL names it.
  let error = route!(http::ping_v1).unwrap_err();
  assert!(error.to_string().contains("handles more than one route"), "{error}");

  Ok(())
}
```

## 3. Route parameters and model binding

The type of a parameter is its constraint. PHP `whereNumber`, `whereIn` and `{param?}` become types.

```rust
/// The type is the constraint (PHP `whereNumber`): `/items/abc` is a 404.
pub async fn item(Params(id): Params<u64>) -> Json<Value> {
  Json(json!({ "id": id }))
}

/// A fixed set of values (PHP `whereIn`): any other value is a 404.
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
  Mosque,
  Cafe,
}

pub async fn kind(Params(kind): Params<Kind>) -> &'static str {
  match kind {
    Kind::Mosque => "mosque",
    Kind::Cafe => "cafe",
  }
}

/// Several parameters arrive as a tuple, in URI order. A range check stays in the handler, as in PHP.
pub async fn ayah(Params((surah, ayah)): Params<(u16, u16)>) -> Response {
  if !(1..=114).contains(&surah) || !(1..=286).contains(&ayah) {
    return Json(json!({ "message": "العنصر غير موجود." })).with_status(404);
  }

  NoContent.into_response()
}

/// An optional parameter, `{year?}`, by name in a struct.
#[derive(Deserialize)]
pub struct ArchiveParams {
  pub year: Option<u16>,
}

pub async fn archive(Params(params): Params<ArchiveParams>) -> Json<Value> {
  Json(json!({ "year": params.year }))
}

/// A wildcard parameter, `{*path}`, keeps its slashes.
pub async fn files(Params(path): Params<String>) -> Json<Value> {
  Json(json!({ "path": path }))
}
```

Routes: `/items/{id}`, `/kinds/{kind}`, `/quran-bookmarks/{surah}/{ayah}`, `/archive/{year?}`, `/files/{*path}`.

Observed (API routes):

| Request | Answer |
|---|---|
| `GET /api/probe/v1/items/42` | `200 {"id":42}` |
| `GET /api/probe/v1/items/abc`, `/items/-1` | `404 {"message":"Not Found"}` |
| `GET /api/probe/v1/kinds/bar` | 404 |
| `DELETE /api/probe/v1/quran-bookmarks/x/1` | 404 |
| `DELETE /api/probe/v1/quran-bookmarks/115/1` | `404 {"message":"العنصر غير موجود."}` (the handler's own body) |
| `GET /api/probe/v1/archive` | `200 {"year":null}` |
| `GET /api/probe/v1/files/a/b/c.txt` | `200 {"path":"a/b/c.txt"}` |

Model binding: a handler argument of a model type finds the row by the parameter named after the struct in snake case
(`{post}` for `Post`, `{sector}` for `Sector`). `{post:slug}` finds it by another column.

```rust
/// `{post}` finds the `Post` by its key. A missing row or a key that does not parse is a 404.
pub async fn show_post(post: Post) -> Json<Post> {
  Json(post)
}

/// `{post:slug}` finds it by another column. The handler is the same.
pub async fn show_post_by_slug(post: Post) -> Json<Post> {
  Json(post)
}

/// A model with a string key binds the same way.
pub async fn show_sector(sector: Sector) -> Json<Sector> {
  Json(sector)
}

/// A model and another parameter together. The struct names only the parameters that are not models.
#[derive(Deserialize)]
pub struct SectionParams {
  pub section: String,
}

pub async fn post_section(post: Post, Params(params): Params<SectionParams>) -> Json<Value> {
  Json(json!({ "post": post.id, "section": params.section }))
}
```

```rust
// Route model binding.
route.get("/posts", database::index);
route.get("/posts/simple", database::simple);
route.get("/posts/resources", database::resources);
route.get("/posts/envelope", database::envelope);
route.get("/posts/stats", database::stats);
route.get("/posts/by-slug/{post:slug}", http::show_post_by_slug);
route.get("/posts/{post}", http::show_post);
route.get("/posts/{post}/resource", database::resource);
route.get("/posts/{post}/sections/{section}", http::post_section);
```

Observed:

- A missing row, a key that does not parse (`/posts/first` for an `i64` key) and a missing slug all answer
  `404 {"message":"Not Found"}`.
- `Post::find_or_fail(id)` in a handler answers `404 {"message":"No query results for model `Post` with the key
  `999999`."}`. `first_or_fail` answers ``No query results for model `Post`.``
- Fixed segments win over parameters: `/posts/simple` and `/posts/by-slug/..` reach their own routes with
  `/posts/{post}` registered too.
- Use the same parameter name at the same position in every route of a prefix. The probes do. Different names at one
  position are UNVERIFIED.
- A string key (`Sector.id: String`) and a UUID key bind the same way.

## 4. Handler arguments

```rust
use laravel::config::Section;
use laravel::http::{Created, HeaderMap, NoContent};
use laravel::prelude::*;
use laravel::view::View;
use serde::Deserialize;
use serde_json::{Value, json};

use super::config::ProbeSettings;
use super::errors::{DomainError, ResponseError, StatusError};
use super::models::{Post, Sector};
use super::services::Greeter;
```

```rust
#[laravel::query]
pub struct EchoQuery {
  #[default = 1]
  #[validate(min_value(1))]
  pub page: u32,
  #[validate(one_of("votes", "title"))]
  pub sort: Option<String>,
}

/// Every argument but the last is built from the request head. `Request` reads the body, so it is last.
pub async fn extractors(
  Params(id): Params<u64>,
  Query(query): Query<EchoQuery>,
  headers: HeaderMap,
  greeter: Inject<Greeter>,
  settings: Section<ProbeSettings>,
  request: Request,
) -> Json<Value> {
  Json(json!({
    "id": id,
    "page": query.page,
    "sort": query.sort,
    "accept_language": headers.get("accept-language").and_then(|value| value.to_str().ok()),
    "x_probe": request.header("x-probe"),
    "bearer": request.bearer_token(),
    "ip": request.ip().to_string(),
    "greeting": greeter.greet("Sham"),
    "region": settings.region,
    "limit": settings.limit,
    "enabled": settings.enabled,
    "token": settings.token,
    "tags": settings.tags,
    "method": request.method().as_str(),
    "path": request.path(),
    "url": request.url(),
    "full_url": request.full_url(),
    "host": request.host(),
    "wants_json": request.wants_json(),
    "expects_json": request.expects_json(),
    "route_param": request.route("id"),
  }))
}
```

`GET /api/probe/v1/extractors/7?page=3&sort=votes&ignored=1` with `Accept-Language: ar`, `X-Probe: yes`,
`Authorization: Bearer abc`, from 203.0.113.7 answers exactly:

```json
{"id":7,"page":3,"sort":"votes","accept_language":"ar","x_probe":"yes","bearer":"abc","ip":"203.0.113.7","greeting":"Marhaba, Sham!","region":"damascus","limit":25,"enabled":true,"token":null,"tags":[],"method":"GET","path":"/api/probe/v1/extractors/7","url":"http://localhost/api/probe/v1/extractors/7","full_url":"http://localhost/api/probe/v1/extractors/7?page=3&sort=votes&ignored=1","host":"localhost","wants_json":false,"expects_json":true,"route_param":"7"}
```

| Argument | Gives | `use` |
|---|---|---|
| `Params(id): Params<u64>`, `Params<(u16, u16)>`, `Params<Struct>` | route parameters | prelude |
| `post: Post` | the model of `{post}` | the model |
| `Query(q): Query<T>` with `#[laravel::query]` on `T` | the query string | prelude |
| `headers: HeaderMap` | all request headers | `laravel::http::HeaderMap` |
| `greeter: Inject<Greeter>` | a container service | prelude |
| `settings: Section<ProbeSettings>` | a config section | `laravel::config::Section` |
| `session: Session` | the session, web group only | prelude |
| `auth: Auth<User>` | optional user, `auth.user().await?` | `laravel::auth::Auth` |
| `user: Authenticated<User>` or `Authenticated(user): Authenticated<User>` | required user | prelude |
| `inertia: Inertia` | the Inertia state | `laravel::inertia::Inertia` |
| `Valid(input): Valid<T>` | validated body, last | prelude |
| `input: ValidRequest<T>` | validated body and the request, last | `laravel::validation::ValidRequest` |
| `request: Request` | the request, last | prelude |

On the request: `request.header("x-probe")`, `request.bearer_token()`, `request.ip()` (an `IpAddr`),
`request.method()`, `request.path()`, `request.url()`, `request.full_url()`, `request.host()`, `request.route("id")`,
`request.wants_json()` (the `Accept` header), `request.expects_json()` (true for every route of the api group),
`request.uri().query()`, `request.resembles("api/*")`, `request.extension::<T>()`, `request.user::<User>().await?`.
There is no `input('key')`: read input through a typed struct.

The prelude has no `Serialize` and no `Deserialize`. Write `use serde::{Deserialize, Serialize};`.

```rust
#[laravel::test]
async fn a_handler_takes_what_it_needs(app: Application) {
  let response = app
    .get("/api/probe/v1/extractors/7?page=3&sort=votes&ignored=1")
    .header("accept-language", "ar")
    .header("x-probe", "yes")
    .token("abc")
    .with_ip([203, 0, 113, 7])
    .await;

  response.assert_ok().assert_exact_json(json!({
    "id": 7,
    "page": 3,
    "sort": "votes",
    "accept_language": "ar",
    "x_probe": "yes",
    "bearer": "abc",
    "ip": "203.0.113.7",
    "greeting": "Marhaba, Sham!",
    "region": "damascus",
    "limit": 25,
    "enabled": true,
    "token": null,
    "tags": [],
    "method": "GET",
    "path": "/api/probe/v1/extractors/7",
    "url": "http://localhost/api/probe/v1/extractors/7",
    "full_url": "http://localhost/api/probe/v1/extractors/7?page=3&sort=votes&ignored=1",
    "host": "localhost",
    "wants_json": false,
    "expects_json": true,
    "route_param": "7",
  }));

  // A query field with a fallback drops a bad value, it does not fail the request.
  app
    .get("/api/probe/v1/extractors/7?page=0&sort=bogus")
    .await
    .assert_ok()
    .assert_json_path("page", 1)
    .assert_json_path("sort", json!(null));
}
```

## 5. Responses and redirects

```rust
/// A status, headers and a JSON body as a tuple.
pub async fn accepted() -> (StatusCode, [(&'static str, &'static str); 1], Json<Value>) {
  (StatusCode::ACCEPTED, [("x-probe-job", "queued")], Json(json!({ "queued": true })))
}

/// The same with the chained methods, which take a number for the status.
pub async fn teapot() -> Response {
  Json(json!({ "tea": true }))
    .with_status(418)
    .with_headers([("x-probe-a", "1"), ("cache-control", "no-store")])
}

pub async fn created() -> Created<Value> {
  Created(json!({ "id": 7 }))
}

pub async fn no_content() -> NoContent {
  NoContent
}

pub async fn text() -> &'static str {
  "plain text"
}

/// A MiniJinja view with another content type (PHP: `response()->view('sitemap', ..)->header('Content-Type', ..)`).
/// The template is `resources/views/probe/sitemap.html`. Every value it prints is escaped.
pub async fn sitemap() -> View {
  let urls = vec![json!({ "loc": "https://syrian.zone/places?city=homs&page=2", "lastmod": "2026-12-01" })];

  view("probe.sitemap", data! { urls }).with_header("content-type", "application/xml; charset=utf-8")
}
```

Observed: `202 {"queued":true}` with `x-probe-job: queued`. `418 {"tea":true}` with both headers.
`201 {"id":7}`. `204` with an empty body. A tuple takes a `StatusCode`. `.with_status(418)` takes a number and
returns `Response`. A handler with different branches returns `Response` and each branch calls `.into_response()` or
`.with_status(..)`.

The view of `sitemap` is `resources/views/probe/sitemap.html` (MiniJinja, the file ends in `.html` whatever it
prints). Every printed value is escaped: `&` in a URL prints as `&amp;`.

```html
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
{% for url in urls %}  <url><loc>{{ url.loc }}</loc><lastmod>{{ url.lastmod }}</lastmod></url>
{% endfor %}</urlset>
```

Redirects:

```rust
pub async fn redirect_path() -> Redirect {
  Redirect::to("/probe/target")
}

pub async fn redirect_route() -> Redirect {
  redirect!(target)
}

pub async fn redirect_route_with_param() -> Redirect {
  redirect!(item, 42).with_query([("tab", "votes")])
}

pub async fn redirect_permanent() -> Redirect {
  Redirect::to("/probe/target").permanent()
}

pub async fn redirect_away() -> Redirect {
  Redirect::to("https://example.com/landing").status(303)
}
```

| Code | Status | `Location` |
|---|---|---|
| `Redirect::to("/probe/target")` | 302 | `/probe/target` (as given, relative) |
| `redirect!(target)` | 302 | `http://localhost/probe/target` |
| `redirect!(item, 42).with_query([("tab", "votes")])` | 302 | `http://localhost/api/probe/v1/items/42?tab=votes` |
| `Redirect::to(..).permanent()` | 301 | as given |
| `Redirect::to("https://example.com/landing").status(303)` | 303 | `https://example.com/landing` |
| `Redirect::back()` | 302 | the `Referer`, absolute. Without one: `http://localhost/` |
| `route.redirect("/old-target", "/probe/target")` | 302 | `/probe/target` |

```rust
#[laravel::test]
async fn redirects(app: Application) {
  app.get("/probe/redirect/path").await.assert_found().assert_redirect_to("/probe/target");
  app.get("/probe/redirect/route").await.assert_found().assert_redirect_to("/probe/target");
  app
    .get("/probe/redirect/param")
    .await
    .assert_redirect_to("/api/probe/v1/items/42?tab=votes");
  app.get("/probe/redirect/permanent").await.assert_moved_permanently();
  app
    .get("/probe/redirect/away")
    .await
    .assert_status(303)
    .assert_header("location", "https://example.com/landing");
  app.get("/probe/old-target").await.assert_found().assert_redirect_to("/probe/target");
  app
    .get("/probe/older/7")
    .await
    .assert_moved_permanently()
    .assert_redirect_to("/probe/target?from=7");
  app.get("/probe/redirect/path").follow_redirects().await.assert_ok().assert_see("target");

  // `Redirect::to` sends the path as it is given. `redirect!` and the framework's own redirects send absolute URLs.
  // PHP sent an absolute URL for `redirect('/path')` too.
  app.get("/probe/redirect/path").await.assert_header("location", "/probe/target");
  app
    .get("/probe/redirect/route")
    .await
    .assert_header("location", "http://localhost/probe/target");
  app.get("/probe/old-target").await.assert_header("location", "/probe/target");
}
```

## 6. Abort, errors and their bodies

### 6.1 Abort forms

```rust
pub async fn aborts(Params(case): Params<String>) -> laravel::Result<&'static str> {
  let missing: Option<&'static str> = None;

  match case.as_str() {
    "plain" => laravel::abort!(404),
    "message" => laravel::abort!(403, "Only {} may do this.", "editors"),
    "if" => laravel::abort_if(case == "if", 409)?,
    "option" => return missing.or_abort(404),
    "with" => return Err(laravel::abort_with(503, "We are upgrading. Back in a minute.")),
    "header" => return Err(laravel::abort(429).with_header("retry-after", "60")),
    "arabic" => laravel::abort!(403, "لا تملك صلاحية تنفيذ هذا الإجراء"),
    "error" => return Err(laravel::Error::msg("the probe failed on purpose")),
    "panic" => panic!("the probe panicked on purpose"),
    _ => {}
  }

  Ok("no abort")
}
```

Observed on an API route:

| Case | Answer |
|---|---|
| `laravel::abort!(404)` | `404 {"message":"Not Found"}` |
| `laravel::abort!(403, "Only {} may do this.", "editors")` | `403 {"message":"Only editors may do this."}` |
| `laravel::abort_if(cond, 409)?` | `409 {"message":"Conflict"}` |
| `option.or_abort(404)` | `404 {"message":"Not Found"}` |
| `laravel::abort!(403, "لا تملك صلاحية تنفيذ هذا الإجراء")` | `403 {"message":"لا تملك صلاحية تنفيذ هذا الإجراء"}` |
| `Err(laravel::abort(429).with_header("retry-after", "60"))` | `429 {"message":"Too Many Requests"}`, header `retry-after: 60` |
| `Err(laravel::abort_with(503, "We are upgrading. Back in a minute."))` | production: `503 {"message":"We are upgrading. Back in a minute."}` |
| `Err(laravel::Error::msg(".."))`, a panic | production: `500 {"message":"Server Error"}` |

`abort!` is `return Err(..)`, so the handler returns `laravel::Result<..>`. The message of `abort!` goes through
`format!`: write `{{` for a literal brace.

### 6.2 The framework's own error bodies on API routes

| Situation | Status and body |
|---|---|
| Unknown route under `/api` (the fallback of `src/routes/api.rs`) | `404 {"message":"Not Found"}` |
| Route model binding finds no row | `404 {"message":"Not Found"}` |
| `find_or_fail` finds no row | ``404 {"message":"No query results for model `Post` with the key `999999`."}`` |
| Guest on `Authenticate`, `Authenticate::via::<G>()`, `Authenticated<User>` (with a guard or a session), `#[validate(authenticated)]` | `401 {"message":"Unauthenticated."}` |
| A policy method returns `false`, `authorize` of an input returns `false` | `403 {"message":"This action is unauthorized."}` |
| `Access::deny("..")` | `403 {"message":".."}` |
| Wrong method for an existing URI | `405`, header `allow: GET,HEAD`. Body: see 6.4 |
| Invalid body | `422 {"message":"..","errors":{..}}`, see 10 |
| Body is not JSON | `400 {"message":"Invalid JSON body: key must be a string at line 1 column 2"}` |
| Invalid required query parameter | `400 {"message":"The q field is required.","errors":{"q":["The q field is required."]}}` |
| Rate limit | `429 {"message":"Too Many Attempts."}`, see 8 |
| Any error without a status, a panic | `500`, see 6.3 |

Every response has `x-frame-options: SAMEORIGIN`, `x-content-type-options: nosniff` and a new `x-request-id`. Under
`/api` it also has `access-control-allow-origin: *` (from `src/config/cors.rs`).

### 6.3 The body of a 5xx

With `APP_DEBUG=true` (every test, and local development) a 5xx carries the real message and four more keys:

```json
{"message":"the probe failed on purpose","error":"laravel::error::Message","file":"src/probe/http.rs","line":219,"causes":[]}
```

A panic has `"error":"laravel::errors::panic::Panic"` and `"message":"panic at src/probe/http.rs:201:16: the probe
panicked on purpose"`. An error type of the app has its path, `"error":"app::probe::errors::StatusError"`, and its
`#[from]` source in `causes`. With `APP_DEBUG=false` the body is `{"message":"Server Error"}`, except for
`abort_with` and `abort!` with a message, which keep their message.

```rust
/// The application as production runs it: `APP_DEBUG=false` changes the body of a 500.
pub fn production() -> Application {
  app::testing::configure().with_env("APP_DEBUG", "false").create()
}

#[laravel::test(app = support::production)]
async fn a_500_hides_its_message_in_production(app: Application) {
  assert_eq!(wire(&app.get("/api/probe/aborts/error").await), r#"500 {"message":"Server Error"}"#);
  assert_eq!(wire(&app.get("/api/probe/aborts/panic").await), r#"500 {"message":"Server Error"}"#);
  // `abort_with` is the one way to send a message with a 5xx.
  assert_eq!(
    wire(&app.get("/api/probe/aborts/with").await),
    r#"503 {"message":"We are upgrading. Back in a minute."}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/status-errors/storage").await),
    r#"500 {"message":"Server Error"}"#
  );
}
```

### 6.4 A 405 is HTML until a responder makes it JSON

A request that matches no route has no route group, so `expects_json()` is false for it and the framework renders the
HTML error page: `405`, `content-type: text/html; charset=utf-8`, `allow: GET,HEAD`. With
`Accept: application/json` the body is `{"message":"Method Not Allowed"}`. The same holds for any error raised before
routing. A 404 is JSON only because `src/routes/api.rs` ends with a fallback route.

PHP answered JSON for every `/api` path. This responder does that. The port widens the pattern to `api/*`.

```rust
use laravel::errors::{Errors, Status};
use laravel::prelude::*;
use serde_json::json;
```

```rust
/// Called from `with_errors` in `src/app.rs`.
pub fn configure(errors: &mut Errors) {
  errors.render(|error: &DomainError, _request, status| {
    let body = json!({ "message": error.message, "code": error.code });

    Some(Json(body).with_status(status))
  });

  // An error raised before a route matched, such as a 405, belongs to no route group. The framework renders it as an
  // HTML page unless the client asked for JSON. PHP answered JSON for every path under /api, so this responder turns
  // such a page into the JSON body. The port widens the pattern to `api/*`.
  errors.respond(|response, error, request| {
    let is_json = response
      .headers()
      .get("content-type")
      .is_some_and(|value| value.as_bytes().starts_with(b"application/json"));
    if is_json || !request.resembles("api/probe/*") {
      return response;
    }

    let status = response.status();
    let message = if status.is_client_error() {
      error.to_string()
    } else {
      "Server Error".to_owned()
    };
    let allow = response.headers().get("allow").and_then(|value| value.to_str().ok()).map(str::to_owned);
    let json = Json(json!({ "message": message })).with_status(status);

    match allow {
      Some(allow) => json.with_header("allow", allow),
      None => json,
    }
  });
}
```

```rust
#[laravel::test]
async fn the_framework_error_bodies_on_api_routes(app: Application) {
  // An unknown route under /api reaches the fallback of src/routes/api.rs.
  assert_eq!(wire(&app.get("/api/probe/nothing-here").await), r#"404 {"message":"Not Found"}"#);

  // The wrong method for a route that exists. No route matched, so the framework does not know that this is an API
  // request, and it renders an HTML page unless the client asks for JSON.
  let html = app.post("/api/version").await;
  html
    .assert_method_not_allowed()
    .assert_header("allow", "GET,HEAD")
    .assert_header("content-type", "text/html; charset=utf-8")
    .assert_see("405")
    .assert_see("Method Not Allowed");
  assert_eq!(
    wire(&app.post("/api/version").header("accept", "application/json").await),
    r#"405 {"message":"Method Not Allowed"}"#
  );

  // The responder of `probe::errors::configure` makes it JSON for every client under its path.
  let wrong_method = app.post("/api/probe/ping").await;
  assert_eq!(wire(&wrong_method), r#"405 {"message":"Method Not Allowed"}"#);
  wrong_method
    .assert_header("allow", "GET,HEAD")
    .assert_header("content-type", "application/json");

  // HEAD reaches a GET route, and OPTIONS answers 200 with the Allow header.
  let head = app.request(laravel::http::Method::HEAD, "/api/probe/ping").await;
  assert_eq!(wire(&head), "200 ");
  head.assert_header("content-length", "30");
  let options = app.request(laravel::http::Method::OPTIONS, "/api/probe/ping").await;
  assert_eq!(wire(&options), "200 ");
  options.assert_header("allow", "GET,HEAD");

  // In tests APP_DEBUG is on, so every 5xx carries the real message and the debug keys.
  app
    .get("/api/probe/aborts/error")
    .await
    .assert_internal_server_error()
    .assert_exact_json_structure(json!(["message", "error", "file", "line", "causes"]))
    .assert_json_path("message", "the probe failed on purpose")
    .assert_json_path("error", "laravel::error::Message")
    .assert_json_path("file", "src/probe/http.rs")
    .assert_json_path("causes", json!([]));
  app
    .get("/api/probe/aborts/panic")
    .await
    .assert_internal_server_error()
    .assert_json_path("error", "laravel::errors::panic::Panic");
  app
    .get("/api/probe/status-errors/storage")
    .await
    .assert_internal_server_error()
    .assert_json_path("message", "the storage disk failed")
    .assert_json_path("error", "app::probe::errors::StatusError")
    .assert_json_path("causes", json!(["disk full"]));
  app
    .get("/api/probe/aborts/with")
    .await
    .assert_service_unavailable()
    .assert_json_path("message", "We are upgrading. Back in a minute.")
    .assert_json_path("error", "laravel::error::HttpError");

  // Every response carries these headers. `x-request-id` is new for each request.
  app
    .get("/api/probe/ping")
    .await
    .assert_header("x-frame-options", "SAMEORIGIN")
    .assert_header("x-content-type-options", "nosniff")
    .assert_header("access-control-allow-origin", "*")
    .assert_header_present("x-request-id");
}
```

### 6.5 Error types

```rust
/// An error enum whose variants carry their own status. `?` turns it into a `laravel::Error`, and the framework
/// renders `{"message": <Display text>}` with that status.
#[derive(Debug, thiserror::Error, Status)]
pub enum StatusError {
  #[error("The promise is already resolved.")]
  #[status(409)]
  AlreadyResolved,

  #[error("The vote quota is used up.")]
  #[status(StatusCode::TOO_MANY_REQUESTS)]
  QuotaExceeded,

  // No status, so a 500. The message stays in the log.
  #[error("the storage disk failed")]
  Storage(#[from] std::io::Error),
}

/// An error that a renderer in `configure` turns into the app's own JSON shape, `{message, code}`.
#[derive(Debug, thiserror::Error, Status)]
#[error("{message}")]
#[status(403)]
pub struct DomainError {
  pub message: String,
  pub code: &'static str,
}

/// An error that is a response by itself. A handler returns `Result<T, ResponseError>`, without `laravel::Result`.
#[derive(Debug, thiserror::Error)]
pub enum ResponseError {
  #[error("The room is full.")]
  RoomFull,
  #[error("The room `{0}` does not exist.")]
  RoomMissing(String),
}

impl IntoResponse for ResponseError {
  fn into_response(self) -> Response {
    let (status, code) = match &self {
      Self::RoomFull => (StatusCode::CONFLICT, "room_full"),
      Self::RoomMissing(_) => (StatusCode::NOT_FOUND, "room_missing"),
    };

    Json(json!({ "message": self.to_string(), "code": code })).with_status(status)
  }
}
```

```rust
/// `?` on an error that derives `Status`: the framework answers with the status and `{"message": ..}`.
pub async fn status_error(Params(case): Params<String>) -> laravel::Result<&'static str> {
  match case.as_str() {
    "conflict" => Err(StatusError::AlreadyResolved)?,
    "quota" => Err(StatusError::QuotaExceeded)?,
    "storage" => Err(StatusError::Storage(std::io::Error::other("disk full")))?,
    _ => {}
  }

  Ok("no error")
}

/// An error that a renderer registered in `with_errors` turns into `{message, code}`.
pub async fn domain_error() -> laravel::Result<&'static str> {
  Err(
    DomainError {
      message: "لا يمكن تعديل وعد منشور".to_owned(),
      code: "promise_locked",
    }
    .into(),
  )
}

/// An error type that implements `IntoResponse` itself.
pub async fn response_error(Params(room): Params<String>) -> Result<Json<Value>, ResponseError> {
  match room.as_str() {
    "full" => Err(ResponseError::RoomFull),
    "open" => Ok(Json(json!({ "room": room }))),
    _ => Err(ResponseError::RoomMissing(room)),
  }
}
```

| Form | Answer |
|---|---|
| `#[derive(Status)]` with `#[status(409)]`, returned with `?` | `409 {"message":"The promise is already resolved."}` |
| `#[status(StatusCode::TOO_MANY_REQUESTS)]` | `429 {"message":"The vote quota is used up."}` |
| A variant without a status | 500, the message stays in the log |
| A renderer from `errors.render(..)` | `403 {"message":"لا يمكن تعديل وعد منشور","code":"promise_locked"}` |
| `impl IntoResponse`, handler returns `Result<T, ResponseError>` | `409 {"message":"The room is full.","code":"room_full"}` |

`thiserror` gives `Display`. `Status` is `laravel::errors::Status`. A renderer returns `Some(response)` with the
status set, or `None` to fall back.

### 6.6 Errors on web routes

A browser gets the Inertia page `Error` with the props `error: {status, message}` (`error_page()` of
`HandleInertiaRequests`). The same URL with `Accept: application/json` gets the JSON body.

```rust
#[laravel::test]
async fn web_errors_are_pages_and_json_on_request(app: Application) {
  // A browser gets the Inertia `Error` page, with the status and the message as the `error` prop.
  app
    .get("/probe/aborts/message")
    .await
    .assert_forbidden()
    .assert_header_contains("content-type", "text/html")
    .assert_inertia()
    .component("Error")
    .equals("error", json!({ "status": 403, "message": "Only editors may do this." }));
  app
    .get("/probe/nothing-here")
    .await
    .assert_not_found()
    .assert_inertia()
    .equals("error", json!({ "status": 404, "message": "Not Found" }));

  // The same route answers JSON when the client asks for it.
  assert_eq!(
    wire(&app.get("/probe/aborts/message").header("accept", "application/json").await),
    r#"403 {"message":"Only editors may do this."}"#
  );
}
```

## 7. Middleware

```rust
use laravel::config::Section;
use laravel::http::{Middleware, Next, middleware};
use laravel::prelude::*;

use super::config::ProbeSettings;
```

```rust
/// Registered globally in `src/app.rs`. It runs before routing, so it sees no route and no session.
#[middleware]
pub async fn stamp_global(request: Request, next: Next) -> Response {
  let probed = request.resembles("api/probe/*") || request.resembles("probe/*");
  let response = next.run(request).await;

  if probed { response.with_header("x-probe-global", "1") } else { response }
}

/// Registered on a route group.
#[middleware]
pub async fn stamp_group(request: Request, next: Next) -> Response {
  next.run(request).await.with_header("x-probe-group", "v1")
}

/// Parameters come after `next`. The route calls `require_header("x-probe-key", "secret")`.
#[middleware]
pub async fn require_header(request: Request, next: Next, name: &'static str, value: &'static str) -> laravel::Result<Response> {
  if request.header(name) != Some(value) {
    laravel::abort!(403, "The {} header is missing or wrong.", name);
  }

  Ok(next.run(request).await)
}

/// Extracted arguments (a config section, a service, `Auth<User>`) come before `request`.
#[middleware]
pub async fn stamp_region(settings: Section<ProbeSettings>, request: Request, next: Next) -> Response {
  let region = settings.region.clone();

  next.run(request).await.with_header("x-probe-region", region)
}

/// A middleware written as a type that holds state, without the attribute.
#[derive(Debug, Clone)]
pub struct StampVersion(pub &'static str);

impl Middleware for StampVersion {
  async fn handle(&self, request: Request, next: Next) -> laravel::Result<Response> {
    Ok(next.run(request).await.with_header("x-probe-version", self.0))
  }
}
```

Registration:

```rust
// Middleware on one route: with parameters, with extracted state, as a type, and opting out of the group's.
route.get("/guarded", http::ping_v1).middleware(require_header("x-probe-key", "secret"));
route.get("/stamped", http::ping_v1).middleware((stamp_region, StampVersion("1.0")));
route.get("/unstamped", http::ping_v1).without_middleware::<stamp_group>();
```

Rules, observed unless marked:

- `#[middleware]` turns the function into a type of the same name. Without parameters the route takes the name
  (`.middleware(stamp_group)`). With parameters the route calls it (`require_header("x-probe-key", "secret")`).
- The argument order is: extracted arguments, then `request: Request, next: Next` (spelled so), then parameters.
  Parameter types are `Clone` (docs).
- A tuple registers several, in order: `.middleware((stamp_region, StampVersion("1.0")))`.
- `without_middleware::<stamp_group>()` on a route takes a group's middleware off it.
- Global middleware (`middleware.append(..)` in `src/app.rs`) runs before routing: it sees no route, no session and
  no user, and it runs for unmatched requests too. `request.resembles("api/probe/*")` tests the path.
- Order (docs): global, then the `web` or `api` group, then route groups from outer to inner, then the route.
- A middleware that fails returns `laravel::Result<Response>` and uses `abort!`. One that cannot fail returns
  `Response`.

```rust
#[laravel::test]
async fn middleware_on_a_route(app: Application) {
  // With parameters.
  assert_eq!(
    wire(&app.get("/api/probe/v1/guarded").await),
    r#"403 {"message":"The x-probe-key header is missing or wrong."}"#
  );
  app.get("/api/probe/v1/guarded").header("x-probe-key", "secret").await.assert_ok();

  // With an extracted config section, and as a type with state.
  app
    .get("/api/probe/v1/stamped")
    .await
    .assert_ok()
    .assert_header("x-probe-region", "damascus")
    .assert_header("x-probe-version", "1.0")
    .assert_header("x-probe-group", "v1");

  // `without_middleware` takes the group's middleware off one route.
  app
    .get("/api/probe/v1/unstamped")
    .await
    .assert_ok()
    .assert_header_missing("x-probe-group")
    .assert_header("x-probe-global", "1");
}
```

## 8. Rate limit

```rust
.get("/limited", http::text)
.middleware(Throttle::per_minute(2).bucket("probe-limited"));
```

PHP `throttle:2,1`. Observed with `Throttle::per_minute(2).bucket("probe-limited")`:

- Every answer has `x-ratelimit-limit: 2` and `x-ratelimit-remaining: 1`, then `0`.
- The third request: `429 {"message":"Too Many Attempts."}`, `retry-after: 30`, `x-ratelimit-remaining: 0`,
  `x-ratelimit-reset: <unix time>`.
- The limit is a token bucket: 2 a minute gives one request back every 30 seconds. PHP counted a fixed window.
- A guest is counted by IP address. Another IP has its own counter. A user is counted by id when the user is known
  before the throttle runs, so write the guard first: `.middleware((Authenticate::via::<G>(), Throttle::per_minute(60)))`
  (the order rule is from the docs, UNVERIFIED here).
- Without `.bucket(..)` every route with the same limit shares one counter for a client (docs, UNVERIFIED here).

```rust
#[laravel::test]
async fn a_rate_limit(app: Application) {
  let first = app.get("/api/probe/limited").await;
  first
    .assert_ok()
    .assert_header("x-ratelimit-limit", "2")
    .assert_header("x-ratelimit-remaining", "1");
  app
    .get("/api/probe/limited")
    .await
    .assert_ok()
    .assert_header("x-ratelimit-remaining", "0");

  let limited = app.get("/api/probe/limited").await;
  assert_eq!(wire(&limited), r#"429 {"message":"Too Many Attempts."}"#);
  limited
    .assert_header("retry-after", "30")
    .assert_header("x-ratelimit-limit", "2")
    .assert_header("x-ratelimit-remaining", "0")
    .assert_header_present("x-ratelimit-reset");

  // Another client has its own counter. The key is the IP address for a guest.
  app.get("/api/probe/limited").with_ip([203, 0, 113, 9]).await.assert_ok();

  // The bucket refills with time, one request every 30 seconds here.
  app.travel(31.seconds());
  app.get("/api/probe/limited").await.assert_ok();
}
```

## 9. Session

Web group only. PHP `session(['k' => $v])`, `session('k')`, `session()->flash(..)`.

```rust
/// `Session` is an extractor on routes of the `web` group. `put` keeps a value, `flash` keeps it for one request.
pub async fn session_put(session: Session) -> Redirect {
  let visits = session.get::<u32>("probe.visits").unwrap_or(0) + 1;
  session.put("probe.visits", visits);
  session.flash("probe.notice", "seen");

  Redirect::to("/probe/session")
}

pub async fn session_show(session: Session) -> Json<Value> {
  Json(json!({
    "visits": session.get::<u32>("probe.visits"),
    "notice": session.get::<String>("probe.notice"),
    "has_token": !session.token().is_empty(),
  }))
}
```

Observed: a dot in a key nests the value (`probe.visits`). A flashed value is there for the next request and gone
after it. Every web response sets the cookies `laravel_session` (named after `APP_NAME`, HttpOnly, SameSite=Lax,
Max-Age 7200) and `XSRF-TOKEN`. The test client passes the CSRF check without a token.

```rust
#[laravel::test]
async fn the_session_on_web_routes(app: Application) {
  let first = app.post("/probe/session").await;
  first
    .assert_redirect_to("/probe/session")
    .assert_session_has("probe.visits", 1)
    .assert_session_has("probe.notice", "seen")
    .assert_cookie_present("laravel_session")
    .assert_cookie_present("XSRF-TOKEN");

  // The cookies of a response carry the session to the next request. A flashed value lives for that one request.
  let second = app.get("/probe/session").with_cookies_from(&first).await;
  assert_eq!(wire(&second), r#"200 {"visits":1,"notice":"seen","has_token":true}"#);
  let third = app.get("/probe/session").with_cookies_from(&second).await;
  assert_eq!(wire(&third), r#"200 {"visits":1,"notice":null,"has_token":true}"#);

  // A test may seed the session.
  app
    .post("/probe/session")
    .with_session(json!({ "probe": { "visits": 41 } }))
    .await
    .assert_session_has("probe.visits", 42);
}
```


## 10. Validation

```rust
use laravel::http::{Created, UploadedFile};
use laravel::model::create;
use laravel::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use laravel::validation::{Field, Rule, RuleError, Rules, Sometimes, ValidRequest, ValidatesRequest, ValidationRule, invalid};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::auth::PostPolicy;
use super::models::{Author, Post, Sector, Status};
use crate::models::User;
```

### 10.1 An input struct with the common rules

PHP `$request->validate([...])` on a JSON body becomes a struct. The Rust type of a field does the work of `string`,
`integer`, `boolean`, `array`, `date` and `nullable` (`Option<T>`). The PHP rule is in the comment above each field.

```rust
#[derive(Clone, Copy, Debug, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Venue {
  Speech,
  PressConference,
}

/// PHP: `$request->validate([...])` on a JSON body. `anyone` is the authorization: it is mandatory.
#[laravel::input]
#[validate(anyone)]
pub struct StoreItem {
  // 'required|string|max:200'
  #[validate(required, max_length(200))]
  pub title: String,
  // 'nullable|string|max:1000'
  #[validate(max_length(1000))]
  pub summary: Option<String>,
  // 'required|integer|min:1|max:114'
  #[validate(required, min_value(1), max_value(114))]
  pub surah: u16,
  // 'nullable|integer|min:0|max:5'
  #[validate(min_value(0), max_value(5))]
  pub rating: Option<i32>,
  // 'boolean', absent means false
  #[serde(default)]
  pub is_featured: bool,
  // 'required|in:draft,published,archived', kept as a string
  #[validate(required, one_of("draft", "published", "archived"))]
  pub status: String,
  // 'required|in:speech,press_conference', decoded into an enum
  pub venue: Venue,
  // 'required|email'
  #[validate(required, email)]
  pub email: String,
  // 'nullable|url'
  #[validate(url)]
  pub website: Option<String>,
  // 'nullable|regex:/^[A-Z]{2}-[0-9]{3}$/'. Rust regex syntax, no delimiters, anchors are \A and \z.
  #[validate(regex(r"\A[A-Z]{2}-[0-9]{3}\z"))]
  pub code: Option<String>,
  // 'nullable|date', decoded into a date
  pub published_on: Option<Date>,
  // 'nullable|date_format:Y-m-d', kept as a string
  #[validate(date_format("%Y-%m-%d"))]
  pub statement_date: Option<String>,
  // 'nullable|date' with a time, RFC 3339 with an offset
  pub starts_at: Option<Timestamp>,
  // 'required|array|min:1|max:3' and 'sources.*.url' rules, from the nested struct
  #[validate(required, min_items(1), max_items(3))]
  pub sources: Vec<SourceInput>,
  // 'array|max:5', 'tags.*' => 'required|string|max:20|distinct'
  #[serde(default)]
  #[validate(max_items(5), distinct, each(required, max_length(20)))]
  pub tags: Vec<String>,
  // 'required|exists:probe_authors,id'
  #[validate(required, exists(Author::id))]
  pub author_id: i64,
  // 'required|unique:probe_posts,slug' and a custom rule
  #[validate(bail, required, max_length(100), Slug, unique(Post::slug))]
  pub slug: String,
  // 'nullable|exists:probe_tags,name', by table and column names
  #[validate(exists("probe_tags", "name"))]
  pub tag_name: Option<String>,
}

/// A nested object. It needs no authorization of its own.
#[laravel::input]
pub struct SourceInput {
  #[validate(required, url)]
  pub url: String,
  #[validate(max_length(50))]
  pub label: Option<String>,
  #[serde(default)]
  pub is_primary: bool,
}

pub async fn store(Valid(input): Valid<StoreItem>) -> Created<Value> {
  Created(json!({
    "title": input.title,
    "summary": input.summary,
    "surah": input.surah,
    "rating": input.rating,
    "is_featured": input.is_featured,
    "status": input.status,
    "venue": input.venue,
    "email": input.email,
    "website": input.website,
    "code": input.code,
    "published_on": input.published_on,
    "statement_date": input.statement_date,
    "starts_at": input.starts_at,
    "sources": input.sources.iter().map(|source| json!({
      "url": source.url,
      "label": source.label,
      "is_primary": source.is_primary,
    })).collect::<Vec<_>>(),
    "tags": input.tags,
    "author_id": input.author_id,
    "slug": input.slug,
    "tag_name": input.tag_name,
  }))
}
```

Observed for valid input (`valid_item` in the test below):

- Strings are trimmed and `""` becomes `null` (global middleware `TrimStrings`, `ConvertEmptyStringsToNull`).
- A field that the struct does not declare is ignored (`unknown_field`).
- `starts_at: "2026-03-01T09:30:00+03:00"` reaches the handler as a `Timestamp` and prints as `2026-03-01T06:30:00Z`.
- A `Date` field takes `2026-01-31`. A `Timestamp` field needs RFC 3339 with an offset: `2026-03-01 09:30` is a 422.
- A `bool` field with `#[serde(default)]` is `false` when the key is absent.
- The body may be JSON or a form (`code=FORM` in 10.4). An API route answers JSON for both.

```rust
fn valid_item(author_id: i64) -> Value {
  json!({
    "title": "  A title with spaces around it  ",
    "summary": "",
    "surah": 2,
    "rating": 5,
    "is_featured": true,
    "status": "published",
    "venue": "press_conference",
    "email": "editor@example.com",
    "website": "https://example.com/about",
    "code": "SY-963",
    "published_on": "2026-01-31",
    "statement_date": "2026-02-01",
    "starts_at": "2026-03-01T09:30:00+03:00",
    "sources": [{ "url": "https://example.com/1", "label": "One", "is_primary": true }, { "url": "https://example.com/2" }],
    "tags": ["economy", "health"],
    "author_id": author_id,
    "slug": "a-title",
    "tag_name": null,
    "unknown_field": "ignored",
  })
}

#[laravel::test]
async fn valid_input_reaches_the_handler_typed_and_trimmed(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;

  let response = app.post("/api/probe/v1/items").json(valid_item(author.id)).await;

  response.assert_created().assert_exact_json(json!({
    "title": "A title with spaces around it",
    "summary": null,
    "surah": 2,
    "rating": 5,
    "is_featured": true,
    "status": "published",
    "venue": "press_conference",
    "email": "editor@example.com",
    "website": "https://example.com/about",
    "code": "SY-963",
    "published_on": "2026-01-31",
    "statement_date": "2026-02-01",
    "starts_at": "2026-03-01T06:30:00Z",
    "sources": [
      { "url": "https://example.com/1", "label": "One", "is_primary": true },
      { "url": "https://example.com/2", "label": null, "is_primary": false },
    ],
    "tags": ["economy", "health"],
    "author_id": author.id,
    "slug": "a-title",
    "tag_name": null,
  }));

  Ok(())
}
```

A `bool` field takes more spellings than PHP `boolean`, from a JSON body as from a form:

```rust
/// PHP `boolean` takes true, false, 1, 0, "1" and "0". A `bool` field takes those and four more spellings, from a JSON
/// body as from a form.
#[laravel::test]
async fn a_bool_field_takes_the_spellings_of_a_form(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;

  let spellings = [
    (json!(1), true),
    (json!("1"), true),
    (json!("true"), true),
    (json!("on"), true),
    (json!("yes"), true),
    (json!(0), false),
    (json!("0"), false),
    (json!("false"), false),
    (json!("off"), false),
    (json!("no"), false),
  ];
  for (value, expected) in spellings {
    let mut input = valid_item(author.id);
    input["is_featured"] = value;

    app
      .post("/api/probe/v1/items")
      .json(input)
      .await
      .assert_created()
      .assert_json_path("is_featured", expected);
  }

  // Any other value is a 422.
  let mut input = valid_item(author.id);
  input["is_featured"] = json!(2);
  app
    .post("/api/probe/v1/items")
    .json(input)
    .await
    .assert_unprocessable()
    .assert_invalid_messages(&[("is_featured", "The is featured field must be true or false.")]);

  Ok(())
}
```

### 10.2 The 422 body

`{"message": <first message, plus " (and N more errors)">, "errors": {<field>: [<messages>]}}`, status 422, on every
API route and for every request that asks for JSON. Nested fields use dots: `sources.0.url`, `tags.2`.

```rust
#[laravel::test]
async fn the_422_body(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  support::post(&author, "Taken", "taken").await?;

  let response = app
    .post("/api/probe/v1/items")
    .json(json!({
      "title": "",
      "summary": "x".repeat(1001),
      "surah": 115,
      "rating": -1,
      "is_featured": "maybe",
      "status": "deleted",
      "venue": "podcast",
      "email": "not-an-email",
      "website": "ftp://example.com",
      "code": "sy-1",
      "published_on": "2026-02-30",
      "statement_date": "01/02/2026",
      "starts_at": "2026-03-01 09:30",
      "sources": [{ "url": "nope", "label": "x".repeat(51) }, {}],
      "tags": ["a", "a", ""],
      "author_id": 999999,
      "slug": "taken",
      "tag_name": "missing",
    }))
    .await;

  assert_eq!(
    wire(&response),
    concat!(
      r#"422 {"message":"The title field is required. (and 20 more errors)","errors":{"#,
      r#""title":["The title field is required."],"#,
      r#""summary":["The summary field must not be greater than 1000 characters."],"#,
      r#""surah":["The surah field must not be greater than 114."],"#,
      r#""rating":["The rating field must be at least 0."],"#,
      r#""status":["The selected status is invalid."],"#,
      r#""email":["The email field must be a valid email address."],"#,
      r#""website":["The website field must be a valid URL."],"#,
      r#""code":["The code field format is invalid."],"#,
      r#""published_on":["The published on field must be a valid date."],"#,
      r#""statement_date":["The statement date field must match the format %Y-%m-%d."],"#,
      r#""starts_at":["The starts at field must be a valid date."],"#,
      r#""sources.0.url":["The sources.0.url field must be a valid URL."],"#,
      r#""sources.0.label":["The sources.0.label field must not be greater than 50 characters."],"#,
      r#""sources.1.url":["The sources.1.url field is required."],"#,
      r#""tags":["The tags field has a duplicate value."],"#,
      r#""tags.2":["The tags.2 field is required."],"#,
      r#""author_id":["The selected author id is invalid."],"#,
      r#""slug":["The slug has already been taken."],"#,
      r#""tag_name":["The selected tag name is invalid."],"#,
      // A value that does not fit its field's type is reported after the failures of the rules.
      r#""is_featured":["The is featured field must be true or false."],"#,
      r#""venue":["The selected venue is invalid."]"#,
      r#"}}"#,
    )
  );

  Ok(())
}
```

Messages of the built-in rules, as observed. `:attribute` is the field name with `_` as a space (`author id`). A
nested field keeps its path (`sources.0.url`).

| Rule or type | Message |
|---|---|
| `required`, or a missing field of a type that is not `Option` | The title field is required. |
| `max_length(1000)` | The summary field must not be greater than 1000 characters. |
| `min_length(2)` | The q field must be at least 2 characters. |
| `max_value(114)` | The surah field must not be greater than 114. |
| `min_value(0)` | The rating field must be at least 0. |
| `one_of(..)`, an enum field | The selected status is invalid. |
| `bool` field | The is featured field must be true or false. |
| `email` | The email field must be a valid email address. |
| `url` | The website field must be a valid URL. |
| `regex(..)` | The code field format is invalid. |
| `Date` field | The published on field must be a valid date. |
| `Timestamp` field | The starts at field must be a valid date. |
| `date_format("%Y-%m-%d")` | The statement date field must match the format %Y-%m-%d. |
| `distinct` | The tags field has a duplicate value. |
| `max_items(2)` | The tags field must not have more than 2 items. |
| `exists(..)` | The selected author id is invalid. |
| `unique(..)` | The slug has already been taken. |
| `image` | The avatar field must be an image. |
| `String` field given a number | The title field must be a string. |
| integer field given text | The surah field must be an integer. |
| `Vec` field given a scalar | The sources field must be an array. |
| numeric rule on text, in `strict_query` (10.7) | The limit field must be a number. |

Facts that differ from PHP, all observed:

- Order of `errors`: the fields that have `#[validate(..)]` rules come first, in declaration order. A field without
  rules (`is_featured: bool`, `venue: Venue`) reports a wrong or missing value after them. `message` is the first
  entry of that order.
- `required` fails for a missing key, `null`, a blank string and an empty list: `"sources": []` answered `required`,
  not `min_items`. After `required` fails, the other rules of the field do not run.
- `url` refused `ftp://example.com`.
- `date_format` takes and prints a strftime format (`%Y-%m-%d`), PHP used `Y-m-d`.
- A regex is Rust syntax without delimiters. It matches anywhere, so anchor it with `\A` and `\z`. The docs add: no
  look-around, no backreference.
- The summary suffix ` (and N more errors)` is English, as in the PHP app.

```rust
#[laravel::test]
async fn validation_assertions(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  create!(Tag { name: "economy" }).await?;

  let mut input = valid_item(author.id);
  input["slug"] = json!("Not A Slug");
  input["tag_name"] = json!("economy");
  input["sources"] = json!([]);

  app
    .post("/api/probe/v1/items")
    .json(input)
    .await
    .assert_unprocessable()
    .assert_invalid(&["slug", "sources"])
    .assert_valid(&["title", "tag_name"])
    .assert_invalid_messages(&[("slug", "must be a slug"), ("sources", "required")]);

  // A missing field is "required", whether or not the field has the `required` rule.
  assert_eq!(
    wire(&app.post("/api/probe/v1/items").json(json!({})).await),
    concat!(
      r#"422 {"message":"The title field is required. (and 7 more errors)","errors":{"#,
      r#""title":["The title field is required."],"#,
      r#""surah":["The surah field is required."],"#,
      r#""status":["The status field is required."],"#,
      r#""email":["The email field is required."],"#,
      r#""sources":["The sources field is required."],"#,
      r#""author_id":["The author id field is required."],"#,
      r#""slug":["The slug field is required."],"#,
      r#""venue":["The venue field is required."]"#,
      r#"}}"#,
    )
  );

  // A wrong JSON type has a message of its own.
  app
    .post("/api/probe/v1/items")
    .json(json!({ "title": 5, "surah": "two", "sources": "x", "tags": "y", "author_id": "z" }))
    .await
    .assert_unprocessable()
    .assert_invalid_messages(&[
      ("title", "The title field must be a string."),
      ("surah", "The surah field must be an integer."),
      ("sources", "The sources field must be an array."),
      ("tags", "The tags field must be an array."),
      ("author_id", "The author id field must be an integer."),
    ]);

  Ok(())
}
```

### 10.3 Who may submit: the four forms

```rust
/// `authenticated`: a guest gets what `Authenticate` gives a guest.
#[laravel::input]
#[validate(authenticated)]
pub struct UpdateProfile {
  #[validate(required, max_length(255))]
  pub name: String,
}

pub async fn update_profile(Valid(input): Valid<UpdateProfile>) -> Json<Value> {
  Json(json!({ "name": input.name }))
}

/// `authorize(Policy::method, route("param"))`: the policy decides, with the model that the route parameter names.
/// `Sometimes` fields are for PATCH: a field that the request leaves out keeps its value.
#[laravel::input(fills = Post)]
#[validate(authorize(PostPolicy::update, route("post")))]
pub struct UpdatePost {
  #[validate(required, max_length(200))]
  pub title: Sometimes<String>,
  #[validate(max_length(5000))]
  pub body: Sometimes<Option<String>>,
  // 'unique:probe_posts,slug,' . $post->id
  #[validate(required, Slug, unique(Post::slug, ignore = route("post")))]
  pub slug: Sometimes<String>,
}

/// A hand-written `ValidatesRequest`: `authorize` is required, `rules` adds rules that depend on the request.
#[laravel::input]
pub struct ReviewPost {
  #[validate(required, one_of("approve", "reject"))]
  pub verdict: String,
  pub reason: Option<String>,
}

impl ValidatesRequest for ReviewPost {
  async fn authorize(request: &Request) -> laravel::Result<bool> {
    let user = request.user::<User>().await?;

    Ok(user.is_some_and(|user| user.role == "superadmin"))
  }

  async fn rules(&self, _request: &Request, rules: Rules) -> laravel::Result<Rules> {
    if self.verdict == "reject" {
      return Ok(rules.field("reason", [Rule::required(), Rule::min_length(10)]));
    }

    Ok(rules)
  }
}

pub async fn review(post: Post, Valid(input): Valid<ReviewPost>) -> Json<Value> {
  Json(json!({ "post": post.id, "verdict": input.verdict, "reason": input.reason }))
}
```

```rust
route.put("/profile-open", validation::update_profile);

// Token auth: required.
route.middleware(Authenticate::via::<TokenGuard>()).group(|route| {
  route.get("/me", auth::me);
  route.put("/profile", validation::update_profile);
  route.post("/posts", database::store);
  route.patch("/posts/{post}", database::update);
  route.post("/posts/{post}/review", validation::review);
  route.post("/posts/{post}/publish", auth::publish);
  route.get("/posts/{post}/abilities", auth::abilities);
  route.get("/admin", auth::admin);
});
```

Observed. An empty cell is a case that no test covers.

| Form | Guest | A user who may not | A user who may |
|---|---|---|---|
| `#[validate(anyone)]` | handler runs | | |
| `#[validate(authenticated)]` on a route without a guard | `401 {"message":"Unauthenticated."}` | | 200 with `acting_as` |
| `#[validate(authenticated)]` behind `Authenticate::via::<TokenGuard>()` | `401 {"message":"Unauthenticated."}` | | 200 with a token |
| `#[validate(authorize(PostPolicy::update, route("post")))]` | | `403 {"message":"This action is unauthorized."}` | 200 |
| `impl ValidatesRequest` whose `authorize` returns `false` | | `403 {"message":"This action is unauthorized."}` | 200 |

The authorization runs before the rules: an empty body from a user who may not submit answered 403, not 422.
`rules(&self, ..)` adds rules to the declared ones after the input decoded: `reason` became required with a minimum
length only for `verdict == "reject"`.

```rust
#[laravel::test]
async fn the_authorization_forms(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  let (user, bearer) = support::user_with_token().await?;
  let admin = support::user_with_role("superadmin").await?;

  // `authenticated` on a route without a guard: a guest gets the 401 from the input itself.
  assert_eq!(
    wire(&app.put("/api/probe/v1/profile-open").json(json!({ "name": "Rima" })).await),
    r#"401 {"message":"Unauthenticated."}"#
  );
  app
    .put("/api/probe/v1/profile-open")
    .acting_as(&user)
    .json(json!({ "name": "Rima" }))
    .await
    .assert_ok();

  // `authenticated` behind the token guard: the guard answers a guest first.
  assert_eq!(
    wire(&app.put("/api/probe/v1/profile").json(json!({ "name": "Rima" })).await),
    r#"401 {"message":"Unauthenticated."}"#
  );
  app
    .put("/api/probe/v1/profile")
    .token(&bearer)
    .json(json!({ "name": "Rima" }))
    .await
    .assert_ok();

  // `authorize(PostPolicy::update, route("post"))`: the policy denies a user who is not the reviewer.
  let uri = format!("/api/probe/v1/posts/{}", post.id);
  assert_eq!(
    wire(&app.patch(&uri).token(&bearer).json(json!({ "title": "Edited" })).await),
    r#"403 {"message":"This action is unauthorized."}"#
  );
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "title": "Edited" }))
    .await
    .assert_ok()
    .assert_json_path("title", "Edited")
    .assert_json_path("slug", "first");

  // A hand-written `authorize` that returns false, then the rules it adds from the input.
  let review = format!("/api/probe/v1/posts/{}/review", post.id);
  assert_eq!(
    wire(&app.post(&review).acting_as(&user).json(json!({ "verdict": "approve" })).await),
    r#"403 {"message":"This action is unauthorized."}"#
  );
  // The authorization runs before the rules: an empty body from a user who may not submit is a 403, not a 422.
  assert_eq!(
    wire(&app.post(&review).acting_as(&user).json(json!({})).await),
    r#"403 {"message":"This action is unauthorized."}"#
  );
  app
    .post(&review)
    .acting_as(&admin)
    .json(json!({ "verdict": "reject", "reason": "short" }))
    .await
    .assert_unprocessable()
    .assert_invalid_messages(&[("reason", "at least 10 characters")]);
  app
    .post(&review)
    .acting_as(&admin)
    .json(json!({ "verdict": "approve" }))
    .await
    .assert_ok();

  Ok(())
}
```

### 10.4 Validating in the handler

```rust
#[laravel::input]
#[validate(anyone)]
pub struct Coupon {
  #[validate(required, max_length(20))]
  pub code: String,
}

/// `request.validate()` is `Valid<T>` done by hand, and `invalid!` adds an error after the rules passed.
pub async fn manual(request: Request) -> laravel::Result<Json<Value>> {
  let input: Coupon = request.validate().await?;

  if input.code == "TAKEN" {
    invalid!(code => "The code is already taken.");
  }

  Ok(Json(json!({ "code": input.code, "ip": request.ip().to_string() })))
}

/// `ValidRequest<T>` gives the validated input and the request together.
pub async fn with_request(input: ValidRequest<Coupon>) -> Json<Value> {
  Json(json!({ "code": input.code, "agent": input.request().header("user-agent") }))
}
```

Observed: `request.validate()` answers the same 422. `invalid!(code => "..")` answers
`422 {"message":"The code is already taken.","errors":{"code":["The code is already taken."]}}`. A body that is not
JSON answers `400 {"message":"Invalid JSON body: key must be a string at line 1 column 2"}`.

```rust
#[laravel::test]
async fn validating_in_the_handler(app: Application) {
  assert_eq!(
    wire(&app.post("/api/probe/v1/coupons").json(json!({ "code": "TAKEN" })).await),
    r#"422 {"message":"The code is already taken.","errors":{"code":["The code is already taken."]}}"#
  );
  assert_eq!(
    wire(&app.post("/api/probe/v1/coupons").json(json!({})).await),
    r#"422 {"message":"The code field is required.","errors":{"code":["The code field is required."]}}"#
  );
  assert_eq!(
    wire(&app.post("/api/probe/v1/coupons").json(json!({ "code": "EID" })).await),
    r#"200 {"code":"EID","ip":"127.0.0.1"}"#
  );
  app
    .post("/api/probe/v1/coupons/echo")
    .header("user-agent", "probe")
    .json(json!({ "code": "EID" }))
    .await
    .assert_ok()
    .assert_exact_json(json!({ "code": "EID", "agent": "probe" }));

  // A form body works on the same handler. An API route still answers JSON.
  app
    .post("/api/probe/v1/coupons")
    .form([("code", "FORM")])
    .await
    .assert_ok()
    .assert_json_path("code", "FORM");

  // A body that is not JSON.
  let broken = app
    .post("/api/probe/v1/coupons")
    .header("content-type", "application/json")
    .body("{not json")
    .await;
  assert_eq!(
    wire(&broken),
    r#"400 {"message":"Invalid JSON body: key must be a string at line 1 column 2"}"#
  );
}
```

### 10.5 PATCH: `Sometimes`, and `unique` that ignores the route's model

`UpdatePost` (10.3) has `Sometimes<T>` fields and `fills = Post`. The handler:

```rust
/// PATCH: `Sometimes` fields that the request left out keep their column values.
pub async fn update(mut post: Post, Valid(input): Valid<UpdatePost>) -> laravel::Result<Json<Post>> {
  update!(post { ..input }).await?;

  Ok(Json(post))
}
```

Observed: a field that the request leaves out keeps its column value. `{"body": null}` clears a nullable column
(`Sometimes<Option<String>>`). `{"title": null}` on `Sometimes<String>` with `required` is a 422. `unique(Post::slug,
ignore = route("post"))` accepts the post's own slug and refuses another post's slug.

```rust
#[laravel::test]
async fn unique_ignores_the_route_model(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let first = support::post(&author, "First", "first").await?;
  support::post(&author, "Second", "second").await?;
  let admin = support::user_with_role("superadmin").await?;
  let uri = format!("/api/probe/v1/posts/{}", first.id);

  // Its own slug passes, another post's slug fails.
  app.patch(&uri).acting_as(&admin).json(json!({ "slug": "first" })).await.assert_ok();
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "slug": "second" }))
    .await
    .assert_unprocessable()
    .assert_invalid_messages(&[("slug", "has already been taken")]);

  // PATCH with `Sometimes`: a field left out keeps its value, an explicit null clears a nullable column.
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "body": "Body text" }))
    .await
    .assert_ok()
    .assert_json_path("title", "First")
    .assert_json_path("body", "Body text");
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "body": null }))
    .await
    .assert_ok()
    .assert_json_path("body", json!(null));
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "title": null }))
    .await
    .assert_unprocessable()
    .assert_invalid(&["title"]);

  Ok(())
}
```

### 10.6 Messages in Arabic

```rust
/// The framework has English messages only, and no translation file. A rule takes its message with `.message(..)`,
/// a field takes its display name with `label`, and `invalid` words a value of the wrong type. All three are string
/// literals. `:attribute`, `:max`, `:min` and the other placeholders work as in PHP.
pub const SECTOR_ICONS: [&str; 3] = ["coins", "heart", "bus"];

#[laravel::input(fills = Sector)]
#[validate(anyone)]
pub struct StoreSector {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(32).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    unique("probe_sectors", "id").message("قيمة :attribute مستخدمة من قبل."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // A message of its own, without a placeholder (PHP: 'label.required' => '...').
  #[validate(required.message("اكتب اسم القطاع"))]
  pub label: String,
  // A rule built from a constant list is a rule expression, not a built-in name.
  #[fill(skip)]
  #[validate(Rule::one_of(SECTOR_ICONS).message("حقل :attribute غير صالح."), label = "الأيقونة")]
  pub icon: Option<String>,
  // `Sometimes`: a request that leaves the field out leaves the column to its database default.
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub order_column: Sometimes<i32>,
  #[fill(skip)]
  #[serde(default)]
  #[validate(
    max_items(2).message("حقل :attribute يجب ألا يحتوي على أكثر من :max عناصر."),
    each(max_length(5).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).label("الوسم"),
    label = "الوسوم"
  )]
  pub tags: Vec<String>,
}

pub async fn store_sector(Valid(input): Valid<StoreSector>) -> laravel::Result<Created<Sector>> {
  let sector = create!(Sector { ..input }).await?;

  Ok(Created(sector))
}
```

Observed bodies:

```rust
#[laravel::test]
async fn messages_and_labels_in_arabic(app: Application) -> laravel::Result<()> {
  let response = app
    .post("/api/probe/v1/sectors")
    .json(json!({ "id": 5, "icon": "star", "order_column": -1, "tags": ["a", "b", "toolong"] }))
    .await;
  assert_eq!(
    wire(&response),
    concat!(
      r#"422 {"message":"حقل المعرّف يجب أن يكون نصاً. (and 5 more errors)","errors":{"#,
      r#""id":["حقل المعرّف يجب أن يكون نصاً."],"#,
      r#""label":["اكتب اسم القطاع"],"#,
      r#""icon":["حقل الأيقونة غير صالح."],"#,
      r#""order_column":["حقل الترتيب يجب ألا يقل عن 0."],"#,
      r#""tags":["حقل الوسوم يجب ألا يحتوي على أكثر من 2 عناصر."],"#,
      r#""tags.2":["حقل الوسم يجب ألا يتجاوز 5 حرفاً."]"#,
      r#"}}"#,
    )
  );

  app
    .post("/api/probe/v1/sectors")
    .json(json!({ "id": "economy", "label": "الاقتصاد", "icon": "coins", "order_column": 3 }))
    .await
    .assert_created()
    .assert_json_path("id", "economy")
    .assert_json_path("order_column", 3);

  // The unique rule with its own message, and a number where a string belongs in another field.
  assert_eq!(
    wire(
      &app
        .post("/api/probe/v1/sectors")
        .json(json!({ "id": "economy", "label": "x", "order_column": "many" }))
        .await
    ),
    concat!(
      r#"422 {"message":"قيمة المعرّف مستخدمة من قبل. (and 1 more error)","errors":{"#,
      r#""id":["قيمة المعرّف مستخدمة من قبل."],"#,
      r#""order_column":["حقل الترتيب يجب أن يكون عدداً صحيحاً."]"#,
      r#"}}"#,
    )
  );

  Ok(())
}
```

Rules:

- `.message("..")` goes on a built-in rule, on a database rule (`unique("t", "c").message("..")`) and on a `Rule::..`
  expression. `label = ".."` names the field for `:attribute`. `invalid = ".."` is the message of a value of the wrong
  type. `each(..).label("..")` names the items of a list.
- `:attribute`, `:max` and `:min` are filled in. The error key stays the field name.
- A rule from a constant list is `Rule::one_of(SECTOR_ICONS)` with `use laravel::validation::Rule;`. The built-in
  form is `one_of("a", "b")` with literals.
- `fills = Sector` with `#[fill(skip)]` on the fields that are not columns. `Sometimes<i32>` for a column with a
  database default: when the request leaves it out, the default stays.

### 10.7 The query string

```rust
#[derive(Clone, Copy, Debug, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Sort {
  Newest,
  Votes,
}

/// A field without `Option` or `#[default]` is required: a missing or invalid value is a 400. Every other field falls
/// back when its value is missing, blank or invalid.
#[laravel::query]
pub struct SearchQuery {
  #[validate(min_length(2))]
  pub q: String,
  #[default = 10]
  #[validate(min_value(1), max_value(50))]
  pub limit: u32,
  pub sort: Option<Sort>,
  pub status: Option<Status>,
  #[default]
  pub tags: Vec<String>,
}

pub async fn search(Query(query): Query<SearchQuery>) -> Json<Value> {
  Json(json!({
    "q": query.q,
    "limit": query.limit,
    "sort": query.sort,
    "status": query.status,
    "tags": query.tags,
  }))
}
```

Observed with `Query<SearchQuery>`:

| Request | Answer |
|---|---|
| `?q=damascus&limit=20&sort=votes&status=published&tags[]=a&tags[]=b` | `200 {"q":"damascus","limit":20,"sort":"votes","status":"published","tags":["a","b"]}` |
| `?q=damascus&limit=500&sort=bogus&status=` | `200 {"q":"damascus","limit":10,"sort":null,"status":null,"tags":[]}` |
| no `q` | `400 {"message":"The q field is required.","errors":{"q":["The q field is required."]}}` |
| `?q=d` | `400 {"message":"The q field must be at least 2 characters.","errors":{"q":[..]}}` |

A field with `Option`, `#[default]` or `#[default = v]` never fails. A field without them is required, and its failure
is a 400, not a 422. `Query<T>` stands before the argument that reads the body (section 4).
`request.query::<T>().await?` does the same from a `&Request`.

```rust
#[laravel::test]
async fn the_query_string(app: Application) {
  assert_eq!(
    wire(
      &app
        .get("/api/probe/v1/search?q=damascus&limit=20&sort=votes&status=published&tags[]=a&tags[]=b")
        .await
    ),
    r#"200 {"q":"damascus","limit":20,"sort":"votes","status":"published","tags":["a","b"]}"#
  );

  // Fields with a fallback drop bad values.
  assert_eq!(
    wire(&app.get("/api/probe/v1/search?q=damascus&limit=500&sort=bogus&status=").await),
    r#"200 {"q":"damascus","limit":10,"sort":null,"status":null,"tags":[]}"#
  );

  // A required field that is missing or invalid is a 400, not a 422.
  assert_eq!(
    wire(&app.get("/api/probe/v1/search").await),
    r#"400 {"message":"The q field is required.","errors":{"q":["The q field is required."]}}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/search?q=d").await),
    r#"400 {"message":"The q field must be at least 2 characters.","errors":{"q":["The q field must be at least 2 characters."]}}"#
  );
}
```

PHP validated query filters with `$request->validate()` and answered 422. This helper gives that: it runs the declared
rules of the struct over the raw query string, then decodes as `Query<T>` does.

```rust
/// PHP validated query filters with `$request->validate()` and answered 422 for a bad one. `Query<T>` drops a bad
/// optional value without a word. This helper runs the struct's rules over the raw query string first, so a bad
/// value is a 422 with the struct's messages, and then decodes the struct as `Query<T>` does.
pub async fn strict_query<T>(request: &Request) -> laravel::Result<T>
where
  T: serde::de::DeserializeOwned + laravel::http::QueryInput + Send,
{
  let pairs: Vec<(String, String)> = serde_urlencoded::from_str(request.uri().query().unwrap_or_default())?;
  let mut input = serde_json::Map::new();
  for (key, value) in pairs {
    // `tags[]=a&tags[]=b` is a list. Any other key is a single value, and the last one wins.
    match key.strip_suffix("[]") {
      Some(list) => {
        let entry = input.entry(list.to_owned()).or_insert_with(|| json!([]));
        if let Some(items) = entry.as_array_mut() {
          items.push(Value::String(value));
        }
      }
      None => {
        input.insert(key, Value::String(value));
      }
    }
  }

  T::declared_rules().validate(&input).await?;

  request.query::<T>().await
}

#[laravel::query]
pub struct StrictFilters {
  #[validate(max_length(5).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), label = "البحث")]
  pub q: Option<String>,
  #[default = 10]
  #[validate(min_value(1), max_value(50))]
  pub limit: u32,
  #[validate(one_of("newest", "votes"))]
  pub sort: Option<String>,
  #[default]
  #[validate(max_items(2), each(max_length(3)))]
  pub tags: Vec<String>,
}

pub async fn strict_search(request: Request) -> laravel::Result<Json<Value>> {
  let filters: StrictFilters = strict_query(&request).await?;

  Ok(Json(json!({
    "q": filters.q,
    "limit": filters.limit,
    "sort": filters.sort,
    "tags": filters.tags,
  })))
}
```

Observed with `strict_query`: valid input decodes as before. A bad value of any field is a 422 with the messages of the
struct. `?limit=abc` answers
`422 {"message":"The limit field must be a number.","errors":{"limit":["The limit field must be a number."]}}`.
Limits: the helper reads `k=v` and `k[]=v`. It does not read `k[a]=v`. It checks declared rules only. UNVERIFIED, from
the source: a field whose type is an enum has no declared rule, so a bad value of it still falls back. That is why
`sort` is a `String` with `one_of(..)` here.

```rust
#[laravel::test]
async fn a_query_string_validated_strictly(app: Application) {
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q=sham&limit=20&sort=votes&tags[]=a&tags[]=b").await),
    r#"200 {"q":"sham","limit":20,"sort":"votes","tags":["a","b"]}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search").await),
    r#"200 {"q":null,"limit":10,"sort":null,"tags":[]}"#
  );

  // Every bad value is a 422, where `Query<T>` alone falls back to the default.
  assert_eq!(
    wire(
      &app
        .get("/api/probe/v1/strict-search?q=damascus&limit=500&sort=bogus&tags[]=a&tags[]=b&tags[]=long")
        .await
    ),
    concat!(
      r#"422 {"message":"حقل البحث يجب ألا يتجاوز 5 حرفاً. (and 4 more errors)","errors":{"#,
      r#""q":["حقل البحث يجب ألا يتجاوز 5 حرفاً."],"#,
      r#""limit":["The limit field must not be greater than 50."],"#,
      r#""sort":["The selected sort is invalid."],"#,
      r#""tags":["The tags field must not have more than 2 items."],"#,
      r#""tags.2":["The tags.2 field must not be greater than 3 characters."]"#,
      r#"}}"#,
    )
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?limit=abc").await),
    r#"422 {"message":"The limit field must be a number.","errors":{"limit":["The limit field must be a number."]}}"#
  );
}
```

### 10.8 An uploaded file

```rust
/// PHP: `'avatar' => 'required|image|max:2048'`. The request is `multipart/form-data`.
#[laravel::input]
#[validate(anyone)]
pub struct UploadAvatar {
  #[validate(required, image, max_kilobytes(2048))]
  pub avatar: UploadedFile,
  #[validate(max_length(100))]
  pub caption: Option<String>,
}

pub async fn upload(Valid(form): Valid<UploadAvatar>) -> laravel::Result<Json<Value>> {
  // `store` gives the file a random name. `store_as` takes the name.
  let path = form.avatar.store("avatars").disk("public").await?;

  Ok(Json(json!({
    "path": path,
    "size": form.avatar.size(),
    "client_name": form.avatar.client_name(),
    "content_type": form.avatar.content_type(),
    "extension": form.avatar.extension(),
    "caption": form.caption,
  })))
}
```

Observed: the stored path is `avatars/<random>.png`. For a real PNG, `content_type()` is `image/png` and `extension()`
is `png`. `client_name()` is what the client sent. The `image` rule reads the bytes, not the name: a text file named
`fake.png` answers
`422 {"message":"The avatar field must be an image.","errors":{"avatar":["The avatar field must be an image."]}}`.
No file answers `The avatar field is required.` In a test the request is `.attach("avatar", Attachment::..)`.

```rust
#[laravel::test]
async fn an_uploaded_file(app: Application) -> laravel::Result<()> {
  let disk = storage::fake("public")?;

  let response = app
    .post("/api/probe/upload")
    .attach("avatar", Attachment::fake_image("rima.png", 64, 48))
    .form([("caption", "Profile")])
    .await;
  response
    .assert_ok()
    .assert_json_path("client_name", "rima.png")
    .assert_json_path("content_type", "image/png")
    .assert_json_path("extension", "png")
    .assert_json_path("caption", "Profile");
  let path = response.json()["path"].as_str().expect("a path").to_owned();
  assert!(path.starts_with("avatars/") && path.ends_with(".png"), "{path}");
  disk.assert_exists(&path).await;

  // The rules read the file's contents, not its name.
  assert_eq!(
    wire(
      &app
        .post("/api/probe/upload")
        .attach("avatar", Attachment::from_data("not an image", "fake.png"))
        .await
    ),
    r#"422 {"message":"The avatar field must be an image.","errors":{"avatar":["The avatar field must be an image."]}}"#
  );
  assert_eq!(
    wire(&app.post("/api/probe/upload").form([("caption", "No file")]).await),
    r#"422 {"message":"The avatar field is required.","errors":{"avatar":["The avatar field is required."]}}"#
  );

  Ok(())
}
```

### 10.9 A custom rule

```rust
/// A custom rule is any expression in `#[validate(..)]`. Nothing registers it.
pub struct Slug;

impl ValidationRule for Slug {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    match field.value.and_then(|value| value.as_str()) {
      Some(value) if value.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') => Ok(()),
      _ => Err(field.reject("The :attribute field must be a slug.")),
    }
  }
}
```

It is used by name: `#[validate(bail, required, max_length(100), Slug, unique(Post::slug))]`. Observed: `"Not A Slug"`
answers `The slug field must be a slug.` UNVERIFIED, from the docs: a custom rule skips a missing field, a blank
string and a `null` on a nullable field, like the built-in rules.


## 11. Database

### 11.1 Migrations

A migration is one file `database/migrations/<YYYY_MM_DD_NNNNNN>_<name>.rs` with one function. Nothing registers it:
`laravel::db::migrations!("database/migrations")` in `src/app.rs` finds the files, and they run in file name order.
The docs say migrations are forward only: no `down`, no rollback. `database/schema` holds only `.gitkeep`, and no
schema dump was needed. Each test migrates its own in-memory database when the application boots.

```rust
use laravel::db::{AnyTransaction, Driver};

/// One table with the column types that the PHP migrations use most.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_posts", |table| {
      // $table->id()
      table.id();
      // $table->foreignId('author_id')->constrained('probe_authors')->cascadeOnDelete()
      table.foreign_id("author_id").references("probe_authors").cascade_on_delete();
      // $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete()
      table.foreign_id("reviewed_by").nullable().references("users").null_on_delete();
      // $table->string('title', 200)
      table.string("title").length(200);
      // $table->string('slug')->unique()
      table.string("slug").unique();
      // $table->text('body')->nullable()
      table.text("body").nullable();
      // $table->integer('votes')->default(0)
      table.integer("votes").default(0);
      // $table->smallInteger('rating')->nullable()
      table.small_integer("rating").nullable();
      // $table->unsignedBigInteger('views')->default(0)
      table.big_integer("views").unsigned().default(0);
      // $table->decimal('price', 18, 2)->nullable()
      table.decimal("price", 18, 2).nullable();
      // $table->boolean('is_featured')->default(false)
      table.boolean("is_featured").default(false);
      // $table->json('meta')->nullable()
      table.json("meta").nullable();
      table.json("extra").nullable();
      table.json("labels").nullable();
      // $table->enum('status', [...])->default('draft')
      table.enumeration("status", ["draft", "published", "archived"]).default("draft");
      // $table->date('published_on')->nullable()
      table.date("published_on").nullable();
      // $table->dateTime('starts_at')->nullable()
      table.date_time("starts_at").nullable();
      // $table->timestamp('reviewed_at')->nullable()
      table.timestamp("reviewed_at").nullable();
      table.string("internal_note").nullable();
      // $table->timestamps() and $table->softDeletes()
      table.timestamps();
      table.soft_deletes();

      // $table->unique(['author_id', 'title']) and $table->index(['status', 'published_on'])
      table.unique(["author_id", "title"]);
      table.index(["status", "published_on"]);
    })
    .await?;

  // A statement that only MySQL and MariaDB understand. SQLite, which runs the tests, skips it.
  if matches!(tx.driver(), Driver::MySql | Driver::MariaDb) {
    tx.query("ALTER TABLE probe_posts ADD FULLTEXT probe_posts_title_fulltext (title)")
      .statement()
      .await?;
  }

  Ok(())
}
```

The pivot table of a many-to-many relation, a UUID key, a string key:

```rust
use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_tags", |table| {
      table.id();
      table.string("name").length(50).unique();
    })
    .await?;

  // The pivot table of a many-to-many relation, with extra columns.
  tx.schema()
    .create("probe_post_tag", |table| {
      table.foreign_id("post_id").references("probe_posts").cascade_on_delete();
      table.foreign_id("tag_id").references("probe_tags").cascade_on_delete();
      table.boolean("pinned").default(false);
      table.string("note").nullable();
      table.timestamps();

      table.primary(["post_id", "tag_id"]);
    })
    .await
}
```

```rust
use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_comments", |table| {
      // $table->uuid('id')->primary()
      table.uuid("id").primary();
      table.foreign_id("post_id").references("probe_posts").cascade_on_delete();
      table.foreign_id("user_id").nullable().references("users").null_on_delete();
      table.text("body");
      table.boolean("approved").default(false);
      table.timestamps();

      table.index(["post_id", "created_at"]);
    })
    .await
}
```

```rust
use laravel::db::AnyTransaction;

/// A table with a string primary key.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_sectors", |table| {
      // $table->string('id', 32)->primary()
      table.string("id").length(32).primary();
      table.string("label");
      table.integer("order_column").default(0);
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await
}
```

A change to an existing table, and a table that another migration may have made already:

```rust
use laravel::db::AnyTransaction;

/// Adds a column to an existing table. The check makes the migration a no-op once the ported users migration has
/// created the column.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_column("users", "role").await? {
    return Ok(());
  }

  tx.schema()
    .alter("users", |table| {
      table.string("role").length(32).default("user");
    })
    .await
}
```

```rust
use laravel::db::AnyTransaction;

/// The table of Laravel Sanctum, column for column. The check makes the migration a no-op once the ported migration
/// has created the table.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_table("personal_access_tokens").await? {
    return Ok(());
  }

  tx.schema()
    .create("personal_access_tokens", |table| {
      table.id();
      table.morphs("tokenable");
      table.text("name");
      table.string("token").length(64).unique();
      table.text("abilities").nullable();
      table.timestamp("last_used_at").nullable();
      table.timestamp("expires_at").nullable().index();
      table.timestamps();
    })
    .await
}
```

Facts:

- `foreign_id("x").references("table")` is PHP `foreignId('x')->constrained('table')`. `constrained()` takes no
  argument. `.nullable()` comes before `.references(..)`, and `.cascade_on_delete()` or `.null_on_delete()` after it.
- The cascade works on SQLite in tests: deleting a post removed its comments (11.6).
- `unsignedBigInteger` is `big_integer("views").unsigned()`. `enum` is `enumeration("status", [..])`.
- `soft_deletes()` makes a nullable `deleted_at` and nothing else (11.4).
- `morphs("tokenable")` makes `tokenable_type` and `tokenable_id`.
- A composite key is `table.primary(["post_id", "tag_id"])`. A composite unique is `table.unique([..])`, a composite
  index `table.index([..])`.
- The MySQL branch runs on MySQL: the FULLTEXT index exists there (19). SQLite skips it.

### 11.2 Models

```rust
use laravel::db::{self, Condition};
use laravel::model::{BelongsTo, BelongsToMany, Draft, Faker, HasMany, Hooks, IntoCreate, create, factory, join_row, model};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::str::Uuid;
use laravel::time::Timestamp;
use laravel::time::civil::{Date, DateTime};
use serde::{Deserialize, Serialize};

use crate::models::User;
```

```rust
// ***** casts *****

/// An enum column. The stored text is the Serde name, so `Status::Published` is `published`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Status {
  Draft,
  Published,
  Archived,
}

/// A JSON column with a fixed shape (PHP: `'meta' => 'array'` read as an object).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, db::Json)]
pub struct Meta {
  pub source: String,
  pub pinned: bool,
}

// ***** models *****

#[model(table = "probe_authors")]
pub struct Author {
  pub id: i64,
  pub name: String,
  pub slug: String,
  pub bio: Option<String>,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,

  #[has_many]
  pub posts: HasMany<Post>,
}

#[model(table = "probe_posts")]
pub struct Post {
  pub id: i64,
  pub author_id: i64,
  pub reviewed_by: Option<i64>,
  pub title: String,
  pub slug: String,
  pub body: Option<String>,
  #[default]
  pub votes: i32,
  pub rating: Option<i16>,
  #[default]
  pub views: i64,
  pub price: Option<Decimal>,
  #[default]
  pub is_featured: bool,
  pub meta: Option<Meta>,
  pub extra: Option<serde_json::Value>,
  // A JSON list or map without a struct of its own (PHP: `'labels' => 'array'`). `db::Json(vec![..])` builds it.
  pub labels: Option<db::Json<Vec<String>>>,
  #[default]
  pub status: Status,
  pub published_on: Option<Date>,
  pub starts_at: Option<DateTime>,
  pub reviewed_at: Option<Timestamp>,
  // PHP `$hidden`: the column is read and written, and never serialized.
  #[serde(skip)]
  pub internal_note: Option<String>,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
  pub deleted_at: Option<Timestamp>,

  #[belongs_to]
  pub author: BelongsTo<Author>,
  #[belongs_to(foreign_key = "reviewed_by")]
  pub reviewer: BelongsTo<Option<User>>,
  #[has_many]
  pub comments: HasMany<Comment>,
  #[belongs_to_many]
  pub tags: BelongsToMany<Tag, PostTag>,
}

impl Post {
  /// The framework has no soft deletes. Every query that PHP ran through the `SoftDeletes` scope adds this.
  pub fn not_trashed() -> Condition {
    Post::deleted_at.is_null()
  }

  pub fn is_published() -> Condition {
    Post::status.eq(Status::Published)
  }
}

/// A model with a UUID key. `create!` makes a version 7 UUID when the key is left out.
#[model(table = "probe_comments")]
pub struct Comment {
  pub id: Uuid,
  pub post_id: i64,
  pub user_id: Option<i64>,
  pub body: String,
  #[default]
  pub approved: bool,
  pub created_at: Timestamp,
  pub updated_at: Timestamp,

  #[belongs_to]
  pub post: BelongsTo<Post>,
}

/// A model with a string key (PHP `$keyType = 'string'`, `$incrementing = false`). `create!` must be given the key.
#[model(table = "probe_sectors")]
pub struct Sector {
  pub id: String,
  pub label: String,
  #[default]
  pub order_column: i32,
  #[default]
  pub is_active: bool,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
}

/// A model without timestamps, and with hooks (PHP: an observer, or `static::creating(..)` in `booted`).
#[model(table = "probe_tags", hooks)]
pub struct Tag {
  pub id: i64,
  pub name: String,

  #[belongs_to_many]
  pub posts: BelongsToMany<Post, PostTag>,
}

impl Hooks for Tag {
  /// Runs before the insert. No model exists yet, so the hook reads and writes the draft's columns.
  async fn creating(tag: &mut Draft<Self>) -> laravel::Result<()> {
    if let Some(name) = tag.get(Tag::name).map(|name| name.trim().to_lowercase()) {
      tag.set(Tag::name, name);
    }

    Ok(())
  }

  /// Runs before the delete. An error stops it.
  async fn deleting(&self) -> laravel::Result<()> {
    laravel::abort_if(self.name == "protected", 409)
  }
}

/// The pivot columns of `probe_post_tag`. Both sides of the relation name it as their second type parameter.
#[join_row(table = "probe_post_tag")]
pub struct PostTag {
  #[default]
  pub pinned: bool,
  pub note: Option<String>,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
}
```

Facts:

- `#[model]` reads the table name from the struct (`User` is `users`, `PersonalAccessToken` is
  `personal_access_tokens`). `#[model(table = "probe_posts")]` names it.
- The field order is the JSON key order. Declare the columns in the order of the PHP JSON.
- A nullable column is `Option<T>`. A column with a database default that `create!` may leave out has `#[default]`.
- Column types that work: `i64` (id, foreign id, big integer, unsigned big integer), `i32` (integer), `i16` (small
  integer), `bool`, `String`, `Decimal` (`laravel::numeric::Decimal`), an enum with `#[derive(Enum)]` (the stored text
  is the Serde name), a struct with `#[derive(db::Json)]`, `serde_json::Value`, `db::Json<Vec<String>>`, `Date` and
  `DateTime` (`laravel::time::civil`), `Timestamp` (`laravel::time::Timestamp`), `Uuid` (`laravel::str::Uuid`).
- `created_at` and `updated_at` are set by `create!` and `update!`. They may be `Timestamp` or `Option<Timestamp>`.
- `#[serde(skip)]` is PHP `$hidden`. There is no `$appends`: see `PostResource` in 11.3.
- A relation is a field: `#[belongs_to]` with `BelongsTo<Author>` (the key is `author_id`),
  `#[belongs_to(foreign_key = "reviewed_by")]` with `BelongsTo<Option<User>>` for a nullable key, `#[has_many]` with
  `HasMany<Comment>`, `#[belongs_to_many]` with `BelongsToMany<Tag, PostTag>` and a `#[join_row(table = "..")]` struct
  for the pivot columns.
- A scope is a function that returns a `Condition` (`laravel::db::Condition`), used as `.filter(Post::not_trashed())`.

### 11.3 Create, casts, and the JSON of a model

```rust
#[laravel::test]
async fn create_reads_back_every_cast(_app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let reviewer = support::user().await?;
  let meta = Meta {
    source: "press".to_owned(),
    pinned: true,
  };
  let price: Decimal = "1499.90".parse()?;
  let published_on: Date = "2026-01-31".parse()?;
  let starts_at: DateTime = "2026-02-01T09:30:00".parse()?;

  let post = create!(Post {
    author: &author,
    reviewer: &reviewer,
    title: "A promise",
    slug: "a-promise",
    body: "Text",
    rating: 4_i16,
    price,
    meta,
    extra: json!({ "tags": ["a", "b"], "depth": { "level": 2 } }),
    status: Status::Published,
    published_on,
    starts_at,
    reviewed_at: laravel::now(),
    internal_note: "not for the wire",
  })
  .await?;

  // Columns marked `#[default]` come back with the database default.
  assert_eq!(post.votes, 0);
  assert_eq!(post.views, 0);
  assert!(!post.is_featured);

  let post = Post::find_or_fail(post.id).await?;
  assert_eq!(post.author_id, author.id);
  assert_eq!(post.reviewed_by, Some(reviewer.id));
  assert_eq!(post.rating, Some(4));
  assert_eq!(post.price, Some("1499.90".parse()?));
  assert_eq!(
    post.meta,
    Some(Meta {
      source: "press".to_owned(),
      pinned: true
    })
  );
  assert_eq!(post.extra, Some(json!({ "tags": ["a", "b"], "depth": { "level": 2 } })));
  assert_eq!(post.status, Status::Published);
  assert_eq!(post.published_on, Some(published_on));
  assert_eq!(post.starts_at, Some(starts_at));
  assert_eq!(post.internal_note.as_deref(), Some("not for the wire"));
  assert!(post.deleted_at.is_none());

  Ok(())
}
```

```rust
#[laravel::test]
async fn a_model_serializes_in_field_order(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:20:30.987654Z".parse::<laravel::time::Timestamp>()?);
  let author = support::author("Rima", "rima").await?;
  let post = create!(Post {
    author: &author,
    title: "A promise",
    slug: "a-promise",
    price: "12.50".parse::<Decimal>()?,
    meta: (Meta {
      source: "press".to_owned(),
      pinned: false
    }),
    labels: db::Json(vec!["urgent".to_owned(), "north".to_owned()]),
    published_on: "2026-01-31".parse::<Date>()?,
    starts_at: "2026-02-01T09:30:00".parse::<DateTime>()?,
    internal_note: "hidden",
  })
  .await?;
  // A JSON list reads back as the list. `.0` or a deref gives the `Vec`.
  assert_eq!(post.labels.as_ref().map(|labels| labels.0.len()), Some(2));
  assert_eq!(Post::query().filter(Post::labels.json_contains("north")).count().await?, 1);

  // Timestamps keep whole seconds (DB_TIME_PRECISION=0) and print as RFC 3339 in UTC, without fractions. PHP prints
  // `2026-12-01T10:20:30.000000Z`. A `Decimal` prints as a JSON string, and SQLite drops its trailing zeros.
  let columns = format!(
    concat!(
      r#"{{"id":{id},"author_id":{author},"reviewed_by":null,"title":"A promise","slug":"a-promise","body":null,"#,
      r#""votes":0,"rating":null,"views":0,"price":"12.5","is_featured":false,"#,
      r#""meta":{{"source":"press","pinned":false}},"extra":null,"labels":["urgent","north"],"status":"draft","#,
      r#""published_on":"2026-01-31","starts_at":"2026-02-01T09:30:00","reviewed_at":null,"#,
      r#""created_at":"2026-12-01T10:20:30Z","updated_at":"2026-12-01T10:20:30Z","deleted_at":null"#
    ),
    id = post.id,
    author = author.id,
  );
  assert_eq!(serde_json::to_string(&post.without_relations())?, format!("{columns}}}"));
  assert_eq!(serde_json::to_string(&Post::find_or_fail(post.id).await?)?, format!("{columns}}}"));

  // `create!` with `author: &author` leaves the relation loaded on the returned model, so it serializes too.
  let author_json = format!(
    concat!(
      r#","author":{{"id":{author},"name":"Rima","slug":"rima","bio":null,"#,
      r#""created_at":"2026-12-01T10:20:30Z","updated_at":"2026-12-01T10:20:30Z"}}}}"#
    ),
    author = author.id,
  );
  assert_eq!(serde_json::to_string(&post)?, format!("{columns}{author_json}"));

  // A fixed scale for the wire, as PHP's `decimal:2` cast gives.
  assert_eq!(post.price.as_ref().map(|price| price.with_scale(2).to_string()), Some("12.50".to_owned()));

  // A wrapper with `#[serde(flatten)]` adds computed fields after the model's.
  let resource = serde_json::to_value(PostResource::from(post.clone()))?;
  assert_eq!(resource["is_overdue"], json!(true));
  assert_eq!(resource["display_title"], json!(format!("#{} A promise", post.id)));
  let keys: Vec<&String> = resource.as_object().expect("an object").keys().collect();
  assert_eq!(keys[0], "id");
  assert_eq!(keys[keys.len() - 2..], ["is_overdue", "display_title"]);

  Ok(())
}
```

The JSON of a post, with `id` 1, as the test above asserts it:

```json
{"id":1,"author_id":1,"reviewed_by":null,"title":"A promise","slug":"a-promise","body":null,"votes":0,"rating":null,"views":0,"price":"12.5","is_featured":false,"meta":{"source":"press","pinned":false},"extra":null,"labels":["urgent","north"],"status":"draft","published_on":"2026-01-31","starts_at":"2026-02-01T09:30:00","reviewed_at":null,"created_at":"2026-12-01T10:20:30Z","updated_at":"2026-12-01T10:20:30Z","deleted_at":null}
```

Facts:

- `create!` forms that compiled: `title: "text"` for a `String` and for an `Option<String>`, `rating: 4_i16`, a bare
  value for an `Option` column, `reviewed_at: laravel::now()` for a `Timestamp` column, `author: &author` or
  `author_id: author.id` for a relation, `labels: db::Json(vec![..])`, a struct literal in parentheses
  (`meta: (Meta { .. })`), the shorthand `create!(Author { name, slug })`, `create!(post.comments() { body: "Good" })`
  through a relation, `create!(Post { reviewed_by: user.id, ..&input })` from a fill struct (11.11).
- `create!` returns the model with its `#[default]` columns read back from the database.
- `create!` with `author: &author` leaves `post.author` loaded, so the JSON of that model ends with the nested
  `author` object. `post.without_relations()` gives the columns only. A model that a query returns has no relation.
- A `Decimal` is a JSON string. SQLite gave `"12.5"` for 12.50. `price.with_scale(2).to_string()` is `12.50`.
- A `Timestamp` prints as `2026-12-01T10:20:30Z`, a `DateTime` as `2026-02-01T09:30:00`, a `Date` as `2026-01-31`.
- With `DB_TIME_PRECISION=0` the model drops the fraction of a second before it writes.
- SQLite stores a `Timestamp` as the text `2026-12-01T12:00:00+00:00`. `assert_database_has` compares with that text.
- `Post::labels.json_contains("north")` works on SQLite and on MySQL (19).

Computed fields (PHP `$appends`, accessors, API resources):

```rust
/// PHP `$appends`: a model has no computed fields, so a wrapper adds them. The model's keys come first, in field
/// order, then the keys of the wrapper.
#[derive(Serialize)]
pub struct PostResource {
  #[serde(flatten)]
  pub post: Post,
  pub is_overdue: bool,
  pub display_title: String,
}

impl From<Post> for PostResource {
  fn from(post: Post) -> Self {
    Self {
      is_overdue: post.published_on.is_some_and(|date| date < laravel::time::today()),
      display_title: format!("#{} {}", post.id, post.title),
      post,
    }
  }
}

pub async fn resource(post: Post) -> Json<PostResource> {
  Json(post.into())
}

/// PHP API resources over a page: `map` turns each model into the shape of the wire and keeps the page data.
pub async fn resources() -> laravel::Result<Json<Paginator<PostResource>>> {
  let posts = Post::query()
    .filter(Post::not_trashed())
    .order_by(Post::id)
    .paginate(2)
    .await?
    .map(PostResource::from);

  Ok(Json(posts))
}
```

### 11.4 Update, increment, delete, soft delete by hand

```rust
#[laravel::test]
async fn update_increment_and_delete(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:00:00Z".parse::<laravel::time::Timestamp>()?);
  let author = support::author("Rima", "rima").await?;
  let mut post = support::post(&author, "First", "first").await?;
  let created_at = post.created_at;

  app.travel(1.hour());
  update!(post {
    title: "Edited",
    status: Status::Archived,
    body: None::<String>,
  })
  .await?;
  assert_eq!(post.title, "Edited");
  assert_eq!(post.created_at, created_at);
  assert_eq!(post.updated_at.map(|at| at.to_string()), Some("2026-12-01T11:00:00Z".to_owned()));

  // An atomic increment, `votes = votes + 2` in SQL.
  update!(post { votes += 2 }).await?;
  assert_eq!(post.votes, 2);
  assert_eq!(Post::find_or_fail(post.id).await?.votes, 2);

  // A bulk update returns the number of rows.
  let changed = update!(Post::query().filter(Post::author_id.eq(author.id)) {
    is_featured: true
  })
  .await?;
  assert_eq!(changed, 1);

  // A soft delete is an update by hand, and every read filters on it.
  update!(post { deleted_at: laravel::now() }).await?;
  assert_eq!(Post::query().filter(Post::not_trashed()).count().await?, 0);
  assert_eq!(Post::query().count().await?, 1);

  // A real delete consumes the model.
  let id = post.id;
  post.delete().await?;
  assert!(Post::find(id).await?.is_none());

  Ok(())
}
```

Facts:

- `update!` needs `let mut post`. It writes the columns that the block names, sets `updated_at`, and changes the model
  in hand.
- `body: None::<String>` writes NULL. `votes += 2` is `votes = votes + 2` in SQL.
- `update!(Post::query().filter(..) { .. })` is a bulk update and returns the number of rows.
- There is no `SoftDeletes`. A soft delete is `update!(post { deleted_at: laravel::now() })`, a restore is
  `deleted_at: None::<Timestamp>`, and every read adds `.filter(Post::not_trashed())`.
- Route model binding finds a soft-deleted row: the `restore` route of 11.11 binds one. A route that must not serve
  a trashed row checks it in the handler.
- `post.delete().await?` deletes the row and consumes the model.

### 11.5 Typed queries

```rust
#[laravel::test]
async fn typed_queries(_app: Application) -> laravel::Result<()> {
  let rima = support::author("Rima", "rima").await?;
  let omar = support::author("Omar", "omar").await?;
  // Custom states come first: `for_`, `has` and `count` return the generic factory, which has no custom states.
  let first = Post::factory()
    .published()
    .with_votes(10)
    .for_(Post::author, &rima)
    .create()
    .title("Water for Aleppo")
    .await?;
  let second = Post::factory()
    .with_votes(3)
    .for_(Post::author, &rima)
    .create()
    .title("Roads in Homs")
    .await?;
  let third = Post::factory()
    .published()
    .with_votes(7)
    .for_(Post::author, &omar)
    .create()
    .title("Aleppo airport")
    .await?;

  // where, and, or, not
  let ids = Post::query()
    .filter(Post::is_published() & Post::votes.ge(5))
    .order_by(Post::id)
    .pluck(Post::id)
    .await?;
  assert_eq!(ids, [first.id, third.id]);

  let ids = Post::query()
    .filter(Post::author_id.eq(omar.id) | (Post::votes.lt(5) & !Post::is_published()))
    .order_by(Post::id)
    .pluck(Post::id)
    .await?;
  assert_eq!(ids, [second.id, third.id]);

  // where in, null checks, like
  assert_eq!(Post::query().filter(Post::id.is_in([first.id, second.id])).count().await?, 2);
  assert_eq!(Post::query().filter(Post::id.is_not_in(vec![first.id])).count().await?, 2);
  assert_eq!(Post::query().filter(Post::published_on.is_null()).count().await?, 1);
  assert_eq!(Post::query().filter(Post::published_on.is_not_null()).count().await?, 2);
  assert_eq!(Post::query().filter(Post::title.contains("aleppo")).count().await?, 2);
  assert_eq!(Post::query().filter(Post::title.starts_with("Water")).count().await?, 1);
  assert_eq!(Post::query().filter(Post::title.like("%in%")).count().await?, 1);

  // ordering, limit, offset
  let titles = Post::query().order_by(Post::votes.desc()).limit(2).offset(1).pluck(Post::title).await?;
  assert_eq!(titles, ["Aleppo airport", "Roads in Homs"]);

  // aggregates and exists
  assert_eq!(Post::query().count().await?, 3);
  assert!(Post::query().filter(Post::votes.gt(9)).exists().await?);
  assert_eq!(Post::query().sum(Post::votes).await?, Some(20_i64));
  assert_eq!(Post::query().max(Post::votes).await?, Some(10_i32));

  // first, first or 404, find or 404
  let top = Post::query().order_by(Post::votes.desc()).first().await?;
  assert_eq!(top.map(|post| post.id), Some(first.id));
  assert_eq!(Post::first_where(Post::slug.eq(&second.slug)).await?.map(|post| post.id), Some(second.id));

  let missing = Post::query().filter(Post::votes.gt(100)).first_or_fail().await.unwrap_err();
  assert_eq!(missing.status(), StatusCode::NOT_FOUND);
  assert_eq!(missing.to_string(), "No query results for model `Post`.");

  let missing = Post::find_or_fail(0).await.unwrap_err();
  assert_eq!(missing.status(), StatusCode::NOT_FOUND);
  assert_eq!(missing.to_string(), "No query results for model `Post` with the key `0`.");

  // a subquery and a join
  let authors = Author::query().filter(Author::slug.eq("rima")).select_column(Author::id);
  assert_eq!(Post::query().filter(Post::author_id.is_in(authors)).count().await?, 2);

  let joined = Post::query()
    .join("probe_authors", Author::id.eq(Post::author_id))
    .filter(Author::name.eq("Omar"))
    .get()
    .await?;
  assert_eq!(joined.len(), 1);
  assert_eq!(joined[0].id, third.id);

  // a relationship as a query, and filtering by a relationship
  assert_eq!(rima.posts().filter(Post::is_published()).count().await?, 1);
  assert_eq!(Author::query().has_where(Author::posts, Post::votes.ge(10)).count().await?, 1);
  assert_eq!(Author::query().filter(Author::posts.count().ge(2)).count().await?, 1);

  // less or equal, between, ends with, newest first
  assert_eq!(Post::query().filter(Post::votes.le(3)).count().await?, 1);
  assert_eq!(Post::query().filter(Post::votes.between(5, 10)).count().await?, 2);
  assert_eq!(Post::query().filter(Post::title.ends_with("airport")).count().await?, 1);
  assert_eq!(Post::query().latest(Post::created_at).get().await?.len(), 3);

  // update or create: the `eq` values of the condition complete a new row, so `create!` ends with `..`
  let updated = Author::update_or_create(Author::slug.eq("rima"), create!(Author { name: "Rima K", .. })).await?;
  assert_eq!((updated.id, updated.name.as_str()), (rima.id, "Rima K"));
  let made = Author::update_or_create(Author::slug.eq("new"), create!(Author { name: "New", .. })).await?;
  assert_eq!(made.slug, "new");
  assert_eq!(Author::query().count().await?, 3);

  Ok(())
}
```

| PHP | Rust |
|---|---|
| `where('votes', '>=', 5)` | `.filter(Post::votes.ge(5))`, also `eq`, `ne`, `gt`, `lt`, `le` |
| `whereBetween('votes', [5, 10])` | `.filter(Post::votes.between(5, 10))` |
| `where(a)->where(b)` | `.filter(a & b)`, or two `.filter(..)` calls |
| `orWhere`, a nested group | `a \| (b & c)` |
| `whereNot` | `!condition` |
| `when($x, fn ..)` | `.filter(option.map(\|x\| Post::status.eq(x)))`: `None` adds nothing (11.10) |
| `whereIn`, `whereNotIn` | `.is_in([a, b])`, `.is_in(subquery)`, `.is_not_in(vec![a])` |
| `whereNull`, `whereNotNull` | `.is_null()`, `.is_not_null()` |
| `where('title', 'like', "%$q%")` | `.contains(q)`, `.starts_with("Water")`, `.ends_with("airport")`, `.like("%in%")` |
| `whereJsonContains('labels', 'north')` | `Post::labels.json_contains("north")` |
| `where('created_at', '<', now())` | `Post::created_at.is_past()` |
| `orderBy('id')`, `orderByDesc('votes')` | `.order_by(Post::id)`, `.order_by(Post::votes.desc())` |
| `latest()` | `.latest(Post::created_at)` |
| `limit(2)->offset(1)` | `.limit(2).offset(1)` |
| `pluck('id')` | `.pluck(Post::id).await?` |
| `count()`, `exists()` | `.count().await?` (a `u64`), `.exists().await?` |
| `sum('votes')`, `max('votes')` | `.sum(Post::votes).await?` is `Some(20_i64)`, `.max(Post::votes).await?` is `Some(10_i32)` |
| `first()`, `get()` | `.first().await?` (an `Option`), `.get().await?` (a `Vec`) |
| `Post::where(..)->first()` | `Post::first_where(Post::slug.eq(&slug)).await?` |
| `firstOrFail()` | `.first_or_fail().await?` |
| `find($id)`, `findOrFail($id)` | `Post::find(id).await?`, `Post::find_or_fail(id).await?` |
| `firstOrCreate([..])` | `Tag::first_or_create(Tag::name.eq(name), create!(Tag { .. })).await?` (11.9) |
| `updateOrCreate([..], [..])` | `Author::update_or_create(Author::slug.eq("rima"), create!(Author { name: "Rima K", .. })).await?` |
| `join('authors', ..)` | `.join("probe_authors", Author::id.eq(Post::author_id))`, then filter on `Author::name` |
| `whereHas('posts', fn ..)` | `.has_where(Author::posts, Post::votes.ge(10))` |
| `has('posts', '>=', 2)` | `.filter(Author::posts.count().ge(2))` |
| `doesntHave('posts')` | `.doesnt_have(Tag::posts)` (14.7) |
| `$author->posts()->where(..)` | `author.posts().filter(..)` |
| `Model::where(..)->delete()` | `Tag::query().doesnt_have(Tag::posts).delete().await?` (14.7) |

Facts:

- In `update_or_create` and `first_or_create` the `eq` values of the condition complete a new row, so the `create!`
  ends with `..`.
- `first_or_fail` and `find_or_fail` return an error with status 404. Its text is ``No query results for model `Post`.``
  or ``No query results for model `Post` with the key `0`.`` With `?` in a handler the client gets the 404 of 6.2.
- `contains("aleppo")` matched `Aleppo` on SQLite and on MySQL. Section 19 has the rules of each for `=` and LIKE.
- A sort column that the request chooses is a `match` over an allow-list. `asc()` and `desc()` of different columns
  have one type, so the arms unify (`index` in 11.10).

### 11.6 Relations, counts, the pivot

```rust
#[laravel::test]
async fn relations_and_counts(_app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let user = support::user().await?;
  let post = create!(Post {
    author: &author,
    reviewer: &user,
    title: "First",
    slug: "first"
  })
  .await?;
  let comment = create!(post.comments() { body: "Good", user_id: user.id }).await?;
  create!(post.comments() { body: "Better" }).await?;
  assert_eq!(comment.id.to_string().len(), 36);
  assert_eq!(comment.post_id, post.id);

  let economy = create!(Tag { name: "economy" }).await?;
  let health = create!(Tag { name: "health" }).await?;
  post.tags().attach((&economy, joined!(PostTag { pinned: true, note: "lead" }))).await?;
  post.tags().attach(&health).await?;

  let loaded = Post::query()
    .with((Post::author, Post::reviewer, Post::comments, Post::tags))
    .with_count(Post::comments)
    .find_or_fail(post.id)
    .await?;
  assert_eq!(loaded.author.name, "Rima");
  let reviewer: &Option<User> = &loaded.reviewer;
  assert_eq!(reviewer.as_ref().map(|reviewer| reviewer.id), Some(user.id));
  assert_eq!(loaded.comments.len(), 2);
  assert_eq!(loaded.comments.count(), 2);
  assert_eq!(loaded.tags.len(), 2);
  let pinned: Vec<&str> = loaded.tags.iter().filter(|tag| tag.join.pinned).map(|tag| tag.name.as_str()).collect();
  assert_eq!(pinned, ["economy"]);

  // Loaded relations serialize under their field names, a count as `<relation>_count`, a pivot as `join`.
  let json = serde_json::to_value(&loaded)?;
  assert_eq!(json["author"]["slug"], json!("rima"));
  assert_eq!(json["reviewer"]["id"], json!(user.id));
  assert_eq!(json["comments_count"], json!(2));
  assert_eq!(json["comments"].as_array().map(Vec::len), Some(2));
  assert_eq!(json["tags"][0]["join"]["pinned"], json!(true));
  assert_eq!(json["tags"][0]["join"]["note"], json!("lead"));

  // One relation, a nested relation (PHP `with('posts.comments')`), a constrained one (PHP `with(['posts' => fn ..])`).
  let one = Post::query().with(Post::author).find_or_fail(post.id).await?;
  assert_eq!(one.author.name, "Rima");
  let nested = Author::query()
    .with(Author::posts.with((Post::comments, Post::tags)))
    .find_or_fail(author.id)
    .await?;
  assert_eq!(nested.posts.len(), 1);
  assert_eq!(nested.posts[0].comments.len(), 2);
  assert_eq!(nested.posts[0].tags.len(), 2);
  let constrained = Author::query()
    .with(Author::posts.query(|posts| posts.filter(Post::slug.eq("missing"))))
    .find_or_fail(author.id)
    .await?;
  assert!(constrained.posts.is_empty());

  // `create!` left `author` and `reviewer` loaded on `post`, because it was given the models.
  assert!(post.author.is_loaded());
  assert!(!post.tags.is_loaded());

  // A model that a query returns has no relation loaded: the relation is left out of the JSON, and reading it
  // would panic.
  let mut post = Post::find_or_fail(post.id).await?;
  let bare = serde_json::to_value(&post)?;
  assert!(bare.get("author").is_none());
  assert!(!post.author.is_loaded());

  // Loading into a model that is already in hand.
  post.load(Post::tags).await?;
  assert_eq!(post.tags.len(), 2);

  // sync, detach, and the many-to-many query
  let changes = post.tags().sync([health.id]).await?;
  assert_eq!(changes.detached, [economy.id]);
  assert_eq!(post.tags().count().await?, 1);
  assert_eq!(health.posts().query().filter(Post::id.eq(post.id)).count().await?, 1);
  assert_eq!(post.tags().detach(&health).await?, 1);

  // A cascade in the migration removes the comments with the post.
  let post_id = post.id;
  post.delete().await?;
  assert_eq!(Comment::query().filter(Comment::post_id.eq(post_id)).count().await?, 0);

  Ok(())
}
```

Facts:

- `with(Post::author)` takes one relation, `with((Post::author, Post::comments))` a tuple.
  `with(Author::posts.with((Post::comments, Post::tags)))` is PHP `with('posts.comments', 'posts.tags')`.
  `with(Author::posts.query(|posts| posts.filter(..)))` is PHP `with(['posts' => fn ($q) => ..])`.
- `with_count(Post::comments)` adds `comments_count`, read as `post.comments.count()`.
- A loaded list relation reads as a slice: `.len()`, `.iter()`, `[0]`, `.is_empty()`. A loaded `BelongsTo` reads as the
  model (`post.author.name`), a `BelongsTo<Option<User>>` as an `Option`.
- A loaded relation serializes after the columns, under its field name. The pivot serializes as `join`, not `pivot`:
  `"tags":[{"id":1,"name":"economy","join":{"pinned":true,"note":"lead","created_at":..,"updated_at":..}}]`.
- A relation that is not loaded is left out of the JSON. `post.author.is_loaded()` tells. The docs say that reading a
  relation that is not loaded panics.
- `post.load(Post::tags).await?` loads into a model in hand (`let mut post`).
- `attach(&tag)`, `attach(&ids)`, `attach((&tag, joined!(PostTag { pinned: true })))`, `sync([id])` (returns
  `changes.detached`), `detach(&tag)` (returns the number of rows), `post.tags().count()`,
  `tag.posts().query().filter(..)`.
- A comment made with `create!(post.comments() { .. })` gets `post_id` and a UUID key (version 7, by the docs).

### 11.7 Raw SQL and the table builder

```rust
#[derive(Debug, Serialize, db::FromRow)]
pub struct AuthorTotal {
  pub author: String,
  pub posts: i64,
  pub votes: i64,
}

pub async fn stats(Query(query): Query<StatsQuery>) -> laravel::Result<Json<Value>> {
  let min_votes = query.min_votes;

  // `db::query!` binds each `{name}`. It takes names and fields only, so compute anything else first.
  let totals = db::query!(
    "SELECT a.name AS author, COUNT(p.id) AS posts, COALESCE(SUM(p.votes), 0) AS votes
     FROM probe_authors a
     LEFT JOIN probe_posts p ON p.author_id = a.id AND p.deleted_at IS NULL AND p.votes >= {min_votes}
     GROUP BY a.id, a.name
     ORDER BY a.name"
  )
  .select_as::<AuthorTotal>()
  .await?;

  let total = db::query!("SELECT COUNT(*) FROM probe_posts WHERE deleted_at IS NULL")
    .scalar::<i64>()
    .await?
    .unwrap_or(0);

  // The same join with the table builder.
  let titles: Vec<(String, String)> = db::table("probe_posts as p")
    .join("probe_authors as a", col("a.id").eq(col("p.author_id")))
    .filter(col("p.deleted_at").is_null())
    .select(["a.name", "p.title"])
    .order_by("p.id")
    .get()
    .await?;

  Ok(Json(json!({ "totals": totals, "total": total, "titles": titles })))
}

#[laravel::query]
pub struct StatsQuery {
  #[default = 0]
  pub min_votes: i64,
}
```

```rust
#[laravel::test]
async fn raw_sql_and_the_table_builder(_app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let first = Post::factory().with_votes(5).for_(Post::author, &author).create().await?;
  let second = Post::factory().with_votes(1).for_(Post::author, &author).create().await?;

  #[derive(Debug, PartialEq, db::FromRow)]
  struct Row {
    id: i64,
    votes: i32,
  }

  // select into a struct, with a bound value
  let min = 2;
  let rows = db::query!("SELECT id, votes FROM probe_posts WHERE votes >= {min} ORDER BY id")
    .select_as::<Row>()
    .await?;
  assert_eq!(rows, [Row { id: first.id, votes: 5 }]);

  // one row, one value
  let id = second.id;
  let row: Option<Row> = db::query!("SELECT id, votes FROM probe_posts WHERE id = {id}").select_one_as().await?;
  assert_eq!(row.map(|row| row.votes), Some(1));
  let total = db::query!("SELECT COUNT(*) FROM probe_posts").scalar::<i64>().await?;
  assert_eq!(total, Some(2));

  // a list parameter and a statement that changes rows
  let ids = [first.id, second.id];
  let changed = db::query!("UPDATE probe_posts SET votes = votes + 10 WHERE id IN ({...ids})")
    .update()
    .await?;
  assert_eq!(changed, 2);

  // the table builder, without a model
  let votes: Vec<i32> = db::table("probe_posts").order_by("id").pluck("votes").await?;
  assert_eq!(votes, [15, 11]);
  let updated = db::table("probe_posts")
    .filter(col("id").eq(first.id))
    .update(values! { votes: 0, title: "Reset" })
    .await?;
  assert_eq!(updated, 1);
  let inserted = db::table("probe_tags").insert([values! { name: "a" }, values! { name: "b" }]).await?;
  assert_eq!(inserted, 2);

  Ok(())
}
```

Facts:

- `db::query!("..{name}..")` binds the variable `name`. `{...ids}` binds a list for `IN (..)`.
- `.select_as::<T>()` gives a `Vec<T>`, `.select_one_as()` an `Option<T>`, `.scalar::<i64>()` an `Option<i64>`,
  `.update()` the number of changed rows. `T` derives `db::FromRow` and its fields are the column aliases.
- `COUNT(*)` and `COALESCE(SUM(votes), 0)` decode into `i64` on SQLite and on MySQL, where the framework turns the
  DECIMAL of a `SUM` into the `i64`. An `f64` does not read a DECIMAL on MySQL (19).
- `db::table("probe_posts as p")` with `.join(table, col("a.id").eq(col("p.author_id")))`, `.filter(col(..))`,
  `.select([..])`, `.order_by("p.id")`, `.get()` into a `Vec` of tuples, `.pluck("votes")`, `.update(values! { .. })`,
  `.insert(values! { .. })` or `.insert([values! { .. }, ..])`. Imports: `use laravel::db::{self, col, values};`.
- The table builder runs no hooks and no events (11.13), and it writes no timestamps (19, the upsert).

### 11.8 Transactions

```rust
#[laravel::test]
async fn transactions_commit_and_roll_back(_app: Application) -> laravel::Result<()> {
  let tag = db::transaction(async |_| {
    let tag = create!(Tag { name: "kept" }).await?;
    db::table("probe_tags").insert(values! { name: "also kept" }).await?;

    Ok(tag)
  })
  .await?;
  assert_eq!(tag.name, "kept");
  assert_eq!(Tag::query().count().await?, 2);

  // `db::query!` takes the transaction as its first argument. A query without it joins the transaction too.
  let renamed = db::transaction(async |tx| {
    db::query!(tx, "UPDATE probe_tags SET name = 'renamed' WHERE name = 'kept'")
      .update()
      .await
  })
  .await?;
  assert_eq!(renamed, 1);

  let failed: laravel::Result<()> = db::transaction(async |_| {
    create!(Tag { name: "rolled back" }).await?;

    Err(laravel::Error::msg("stop here"))
  })
  .await;
  assert!(failed.is_err());
  assert_eq!(Tag::query().count().await?, 2);

  Ok(())
}
```

`db::transaction(async |tx| { .. })` commits when the closure returns `Ok` and rolls back when it returns `Err`. Model
calls and `db::table` calls inside the closure join the transaction without `tx`. `db::query!(tx, "..")` takes it.

### 11.9 Factories and a seeder

```rust
#[factory(Author)]
pub struct AuthorFactory;

impl AuthorFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Author> {
    create!(Author {
      name: fake.name(),
      slug: fake.unique().slug(),
    })
  }
}

#[factory(Post)]
pub struct PostFactory;

impl PostFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Post> {
    create!(Post {
      author: Author::factory(),
      title: fake.sentence(),
      slug: fake.unique().slug(),
      body: fake.paragraph(),
    })
  }

  pub fn published(self) -> Self {
    self.state(|post, _| post.status(Status::Published).published_on(laravel::time::today()))
  }

  pub fn with_votes(self, votes: i32) -> Self {
    self.state(move |post, _| post.votes(votes))
  }
}

#[factory(Comment)]
pub struct CommentFactory;

impl CommentFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Comment> {
    create!(Comment {
      post: Post::factory(),
      body: fake.sentence(),
    })
  }
}

#[factory(Tag)]
pub struct TagFactory;

impl TagFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Tag> {
    create!(Tag { name: fake.unique().word() })
  }
}
```

The factory of `User` is in `src/models/user.rs`:

```rust
#[factory(User)]
pub struct UserFactory;

impl UserFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<User> {
    create!(User {
      name: fake.name(),
      email: fake.unique().email(),
      email_verified_at: laravel::now(),
      password: "password",
    })
  }

  pub fn unverified(self) -> Self {
    self.state(|user, _| user.email_verified_at(None::<Timestamp>))
  }

  pub fn superadmin(self) -> Self {
    self.state(|user, _| user.role("superadmin"))
  }
}
```

```rust
#[laravel::test]
async fn factories_states_and_related_models(_app: Application) -> laravel::Result<()> {
  // A factory fills every required column, and makes the parent that its definition names.
  let post = Post::factory().create().await?;
  assert_eq!(post.status, Status::Draft);
  assert_eq!(Author::query().count().await?, 1);

  // A state, a count, and one shared parent.
  let author = Author::factory().create().await?;
  let posts = Post::factory().published().count(3).for_(Post::author, &author).create().await?;
  assert_eq!(posts.len(), 3);
  assert!(posts.iter().all(|post| post.status == Status::Published && post.author_id == author.id));

  // Children with their parent, loaded on the returned model.
  let author = Author::factory().has(Author::posts, Post::factory().count(2)).create().await?;
  assert_eq!(author.posts.len(), 2);

  // Overrides, checked like any `create!`.
  let user = create!(User::factory() { name: "Rima", role: "superadmin" }).await?;
  assert_eq!(user.role, "superadmin");
  assert_eq!(support::user().await?.role, "user");

  Ok(())
}
```

```rust
/// Any `#[seeder]` function in a declared module is found. Tests run it with `app.seed(tags)`.
#[seeder]
pub async fn probe_tags() -> laravel::Result<()> {
  for name in ["economy", "health", "transit"] {
    Tag::first_or_create(Tag::name.eq(name), create!(Tag { .. })).await?;
  }

  Ok(())
}
```

```rust
#[laravel::test]
async fn a_seeder_runs_in_a_test(app: Application) -> laravel::Result<()> {
  app.seed(probe_tags).await;
  app.seed(probe_tags).await;

  let names = Tag::query().order_by(Tag::name).pluck(Tag::name).await?;
  assert_eq!(names, ["economy", "health", "transit"]);

  Ok(())
}
```

Facts:

- `fake.unique().slug()`, `fake.name()`, `fake.sentence()`, `fake.paragraph()`, `fake.unique().word()`,
  `fake.unique().email()` compile and run.
- A definition names a parent factory (`author: Author::factory()`), and `create()` makes the parent.
- Custom states (`published()`, `with_votes(10)`) come before `for_`, `has` and `count`: those three return the
  generic factory type, which has no custom states.
- `.create().title("..")` overrides a column after `create()`. `create!(User::factory() { role: "superadmin" })` does
  the same in the `create!` form.
- `.count(3).create()` gives a `Vec`. `Author::factory().has(Author::posts, Post::factory().count(2))` gives the
  author with `posts` loaded.
- A seeder is a `#[seeder]` function in a declared module. `app.seed(probe_tags).await` runs it in a test.
  `Tag::first_or_create(condition, create!(Tag { .. }))` makes it safe to run twice.

### 11.10 Pagination

```rust
#[laravel::query]
pub struct PostsQuery {
  pub q: Option<String>,
  pub status: Option<Status>,
  #[validate(one_of("votes", "title", "newest"))]
  pub sort: Option<String>,
  #[default = 2]
  #[validate(min_value(1), max_value(100))]
  pub per_page: u32,
}

/// PHP `Post::query()->when(..)->orderBy($allowed[$sort])->paginate($perPage)`.
pub async fn index(Query(query): Query<PostsQuery>) -> laravel::Result<Json<Paginator<Post>>> {
  // The sort column comes from an allow-list. `asc()` and `desc()` of any column give the same `Order` type.
  let order = match query.sort.as_deref() {
    Some("votes") => Post::votes.desc(),
    Some("title") => Post::title.asc(),
    _ => Post::id.desc(),
  };

  let posts = Post::query()
    .filter(Post::not_trashed())
    .filter(query.status.map(|status| Post::status.eq(status)))
    .filter(query.q.as_deref().map(|q| Post::title.contains(q)))
    .order_by(order)
    .order_by(Post::id)
    .paginate(u64::from(query.per_page))
    .await?
    .with_query_string();

  Ok(Json(posts))
}

pub async fn simple() -> laravel::Result<Json<SimplePaginator<Post>>> {
  let posts = Post::query().order_by(Post::id).simple_paginate(2).await?;

  Ok(Json(posts))
}

/// The PHP app's own envelope: `{data, meta: {pagination: {current_page, last_page, per_page, total}}}`.
pub async fn envelope() -> laravel::Result<Json<Value>> {
  let page = Post::query().filter(Post::not_trashed()).order_by(Post::id).paginate(2).await?;

  Ok(Json(json!({
    "data": page.items(),
    "meta": {
      "pagination": {
        "current_page": page.current_page(),
        "last_page": page.last_page(),
        "per_page": page.per_page(),
        "total": page.total(),
      },
    },
  })))
}
```

```rust
#[laravel::test]
async fn pagination_bodies(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:20:30Z".parse::<laravel::time::Timestamp>()?);
  let author = support::author("Rima", "rima").await?;
  for number in 1..=5 {
    create!(Post {
      author: &author,
      title: format!("Post {number}"),
      slug: format!("post-{number}"),
      votes: number,
    })
    .await?;
  }

  // Page-based: the Laravel shape, key for key.
  let page = app.get("/api/probe/v1/posts?per_page=2&page=2&sort=votes").await;
  page
    .assert_ok()
    .assert_json_path("current_page", 2)
    .assert_json_path("data.0.title", "Post 3")
    .assert_json_path("first_page_url", "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=1")
    .assert_json_path("from", 3)
    .assert_json_path("last_page", 3)
    .assert_json_path("last_page_url", "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=3")
    .assert_json_path("next_page_url", "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=3")
    .assert_json_path("path", "http://localhost/api/probe/v1/posts")
    .assert_json_path("per_page", 2)
    .assert_json_path("prev_page_url", "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=1")
    .assert_json_path("to", 4)
    .assert_json_path("total", 5)
    .assert_json_count_at("links", 5);
  let body = page.json();
  let keys: Vec<&String> = body.as_object().expect("an object").keys().collect();
  assert_eq!(
    keys,
    [
      "current_page",
      "data",
      "first_page_url",
      "from",
      "last_page",
      "last_page_url",
      "links",
      "next_page_url",
      "path",
      "per_page",
      "prev_page_url",
      "to",
      "total"
    ]
  );
  assert_eq!(
    body["links"][0],
    json!({ "url": "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=1", "label": "&laquo; Previous", "page": 1, "active": false })
  );
  assert_eq!(
    body["links"][2],
    json!({ "url": "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=2", "label": "2", "page": 2, "active": true })
  );

  // The whole body of a first and only page, byte for byte.
  let only = app.get("/api/probe/v1/posts?per_page=10").await;
  let rows = serde_json::to_string(&Post::query().order_by(Post::id.desc()).get().await?)?;
  assert_eq!(
    only.text(),
    format!(
      concat!(
        r#"{{"current_page":1,"data":{rows},"#,
        r#""first_page_url":"http://localhost/api/probe/v1/posts?per_page=10&page=1","from":1,"last_page":1,"#,
        r#""last_page_url":"http://localhost/api/probe/v1/posts?per_page=10&page=1","#,
        r#""links":[{{"url":null,"label":"&laquo; Previous","page":null,"active":false}},"#,
        r#"{{"url":"http://localhost/api/probe/v1/posts?per_page=10&page=1","label":"1","page":1,"active":true}},"#,
        r#"{{"url":null,"label":"Next &raquo;","page":null,"active":false}}],"#,
        r#""next_page_url":null,"path":"http://localhost/api/probe/v1/posts","per_page":10,"prev_page_url":null,"#,
        r#""to":5,"total":5}}"#
      ),
      rows = rows,
    )
  );

  // A page of resources keeps the page keys and maps each row.
  app
    .get("/api/probe/v1/posts/resources?page=2")
    .await
    .assert_ok()
    .assert_json_path("current_page", 2)
    .assert_json_path("total", 5)
    .assert_json_path("data.0.title", "Post 3")
    .assert_json_path("data.0.is_overdue", false)
    .assert_json_path_where("data.0.display_title", |title: String| title.ends_with(" Post 3"));

  // Simple: no total, no last page, no links.
  let simple = app.get("/api/probe/v1/posts/simple?page=3").await;
  let body = simple.json();
  let keys: Vec<&String> = body.as_object().expect("an object").keys().collect();
  assert_eq!(
    keys,
    [
      "current_page",
      "current_page_url",
      "data",
      "first_page_url",
      "from",
      "next_page_url",
      "path",
      "per_page",
      "prev_page_url",
      "to"
    ]
  );
  simple
    .assert_json_path("current_page", 3)
    .assert_json_count_at("data", 1)
    .assert_json_path("from", 5)
    .assert_json_path("to", 5)
    .assert_json_path("next_page_url", json!(null))
    .assert_json_path("prev_page_url", "http://localhost/api/probe/v1/posts/simple?page=2");

  // The PHP app's envelope, built from the paginator's accessors.
  let envelope = app.get("/api/probe/v1/posts/envelope?page=3").await;
  envelope.assert_ok().assert_json_count_at("data", 1).assert_json_path(
    "meta",
    json!({ "pagination": { "current_page": 3, "last_page": 3, "per_page": 2, "total": 5 } }),
  );

  // A page past the end is an empty page, not a 404.
  let past = app.get("/api/probe/v1/posts?page=9").await;
  past
    .assert_ok()
    .assert_json_count_at("data", 0)
    .assert_json_path("from", json!(null))
    .assert_json_path("to", json!(null));

  Ok(())
}
```

Facts:

- `paginate(n)` takes a `u64` and reads `?page=` from the request. The handler does not pass the page.
- The keys and their order: `current_page`, `data`, `first_page_url`, `from`, `last_page`, `last_page_url`, `links`,
  `next_page_url`, `path`, `per_page`, `prev_page_url`, `to`, `total`.
- A link is `{"url":..,"label":"&laquo; Previous","page":1,"active":false}`. The labels are `&laquo; Previous`, the
  page numbers, `Next &raquo;`.
- The URLs are absolute (`http://localhost/api/probe/v1/posts?..` in tests). `.with_query_string()` keeps the other
  parameters of the request, in their order, and `page` goes last. Without it the URL has `page` only.
- `simple_paginate(n)` has the keys `current_page`, `current_page_url`, `data`, `first_page_url`, `from`,
  `next_page_url`, `path`, `per_page`, `prev_page_url`, `to`.
- A page past the end is a 200 with empty `data` and `from` and `to` null.
- `page.map(PostResource::from)` keeps the page keys and maps each row. `page.items()`, `page.current_page()`,
  `page.last_page()`, `page.per_page()`, `page.total()` build an envelope of another shape.

### 11.11 Handlers that write

```rust
pub async fn show(Params(id): Params<i64>) -> laravel::Result<Json<Post>> {
  let post = Post::query()
    .with((Post::author, Post::comments, Post::tags))
    .with_count(Post::comments)
    .filter(Post::not_trashed())
    .find_or_fail(id)
    .await?;

  Ok(Json(post))
}

#[laravel::input(fills = Post)]
#[validate(authenticated)]
pub struct StorePost {
  #[validate(required, max_length(200))]
  pub title: String,
  #[validate(required, max_length(100), unique(Post::slug))]
  pub slug: String,
  pub body: Option<String>,
  #[validate(required, exists(Author::id))]
  pub author_id: i64,
  #[fill(skip)]
  #[serde(default)]
  #[validate(max_items(5), each(exists(Tag::id)))]
  pub tag_ids: Vec<i64>,
}

pub async fn store(Authenticated(user): Authenticated<User>, Valid(input): Valid<StorePost>) -> laravel::Result<Created<Post>> {
  let post = create!(Post {
    reviewed_by: user.id,
    ..&input
  })
  .await?;

  post.tags().attach(&input.tag_ids).await?;

  Ok(Created(post))
}

/// A soft delete by hand: the framework has no `SoftDeletes`.
pub async fn destroy(mut post: Post) -> laravel::Result<NoContent> {
  update!(post { deleted_at: laravel::now() }).await?;

  Ok(NoContent)
}

pub async fn restore(mut post: Post) -> laravel::Result<Json<Post>> {
  update!(post {
    deleted_at: None::<Timestamp>
  })
  .await?;

  Ok(Json(post))
}

pub async fn vote(mut post: Post) -> laravel::Result<Json<Value>> {
  update!(post { votes += 1 }).await?;

  Ok(Json(json!({ "votes": post.votes })))
}

pub async fn tag(post: Post, Params(params): Params<TagParams>) -> laravel::Result<Json<Value>> {
  let tag = Tag::find_or_fail(params.tag).await?;

  post
    .tags()
    .attach((
      &tag,
      joined!(PostTag {
        pinned: true,
        note: "from the probe"
      }),
    ))
    .await?;

  Ok(Json(json!({ "tags": post.tags().count().await? })))
}

#[derive(serde::Deserialize)]
pub struct TagParams {
  pub tag: i64,
}

pub async fn comment(post: Post, Valid(input): Valid<StoreComment>) -> laravel::Result<Created<Comment>> {
  let comment = create!(post.comments() { ..input }).await?;

  Ok(Created(comment))
}

#[laravel::input(fills = Comment)]
#[validate(anyone)]
pub struct StoreComment {
  #[validate(required, max_length(500))]
  pub body: String,
}
```

```rust
#[laravel::test]
async fn handlers_that_write(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let user = support::user().await?;
  let tag = create!(Tag { name: "economy" }).await?;

  // create from a fill struct, with the pivot rows attached after it
  let created = app
    .post("/api/probe/v1/posts")
    .acting_as(&user)
    .json(json!({ "title": "Written", "slug": "written", "author_id": author.id, "tag_ids": [tag.id], "votes": 99 }))
    .await;
  created
    .assert_created()
    .assert_json_path("title", "Written")
    .assert_json_path("reviewed_by", user.id)
    // `votes` is not a field of the fill struct, so the request cannot set it.
    .assert_json_path("votes", 0);
  let id = created.json()["id"].as_i64().expect("an id");
  app
    .assert_database_has("probe_post_tag", json!({ "post_id": id, "tag_id": tag.id, "pinned": false }))
    .await;

  // an eager-loaded record
  let full = app.get(format!("/api/probe/v1/posts/{id}/full")).await;
  full
    .assert_ok()
    .assert_json_path("author.name", "Rima")
    .assert_json_path("comments_count", 0)
    .assert_json_path("tags.0.name", "economy");

  // an increment, a comment through the relation, a pivot row with columns
  assert_eq!(wire(&app.post(format!("/api/probe/v1/posts/{id}/vote")).await), r#"200 {"votes":1}"#);
  app
    .post(format!("/api/probe/v1/posts/{id}/comments"))
    .json(json!({ "body": "A comment" }))
    .await
    .assert_created()
    .assert_json_path("post_id", id);
  let other = create!(Tag { name: "health" }).await?;
  assert_eq!(
    wire(&app.post(format!("/api/probe/v1/posts/{id}/tags/{}", other.id)).await),
    r#"200 {"tags":2}"#
  );

  // raw SQL totals
  let stats = app.get("/api/probe/v1/posts/stats?min_votes=1").await;
  stats.assert_ok().assert_exact_json(json!({
    "totals": [{ "author": "Rima", "posts": 1, "votes": 1 }],
    "total": 1,
    "titles": [["Rima", "Written"]],
  }));

  // a soft delete and a restore
  app.delete(format!("/api/probe/v1/posts/{id}")).await.assert_no_content();
  app.get(format!("/api/probe/v1/posts/{id}/full")).await.assert_not_found();
  app
    .post(format!("/api/probe/v1/posts/{id}/restore"))
    .await
    .assert_ok()
    .assert_json_path("deleted_at", json!(null));

  Ok(())
}
```

Facts:

- `#[laravel::input(fills = Post)]` makes a fill struct. `create!(Post { reviewed_by: user.id, ..&input })` writes its
  fields and the named ones. A field with `#[fill(skip)]` is not a column.
- A request cannot set a column that the fill struct does not declare: `"votes": 99` was ignored. This replaces
  `$fillable`.
- `Created(post)` answers 201 with the model. `NoContent` answers 204.

### 11.12 A string key

`Sector` in 11.2 has `id: String`. `create!` must be given the key.

```rust
/// A model with a string key binds the same way.
pub async fn show_sector(sector: Sector) -> Json<Sector> {
  Json(sector)
}
```

```rust
#[laravel::test]
async fn a_string_key(app: Application) -> laravel::Result<()> {
  let sector = create!(Sector {
    id: "economy",
    label: "الاقتصاد"
  })
  .await?;
  assert!(sector.is_active);
  assert_eq!(sector.order_column, 0);

  assert_eq!(Sector::find("economy").await?.map(|sector| sector.label), Some("الاقتصاد".to_owned()));
  assert!(Sector::find("missing").await?.is_none());
  assert_eq!(Sector::find_many(["economy".to_owned(), "health".to_owned()]).await?.len(), 1);

  // Route model binding by a string key, with Arabic text on the wire as it is.
  let response = app.get("/api/probe/sectors/economy").await;
  response
    .assert_ok()
    .assert_json_path("id", "economy")
    .assert_json_path("label", "الاقتصاد");
  assert!(response.text().contains("\"label\":\"الاقتصاد\""), "{}", response.text());
  app.get("/api/probe/sectors/missing").await.assert_not_found();

  Ok(())
}
```

Arabic text is on the wire as it is, not as `\u` escapes. PHP `response()->json()` escaped it unless the app passed
`JSON_UNESCAPED_UNICODE`.

### 11.13 Hooks and model events

`Tag` in 11.2 has `#[model(table = "probe_tags", hooks)]` and `impl Hooks for Tag`. A listener takes the event of a
write:

```rust
/// Every single-model write dispatches `Created<M>`, `Updated<M>` or `Deleted<M>` (PHP: an observer's `created`).
#[listener]
pub async fn count_created_tag(event: Event<Created<Tag>>) -> laravel::Result<()> {
  cache::put("probe:tags:last", &event.model.name, 1.hour()).await?;

  Ok(())
}
```

```rust
#[laravel::test]
async fn hooks_and_model_events(_app: Application) -> laravel::Result<()> {
  // The `creating` hook changes the draft before the insert.
  let tag = create!(Tag { name: "  Health " }).await?;
  assert_eq!(tag.name, "health");

  // The `Created<Tag>` listener ran after the insert.
  assert_eq!(laravel::cache::get::<String>("probe:tags:last").await?, Some("health".to_owned()));

  // A write that is not on a model skips hooks and events.
  db::table("probe_tags").insert(values! { name: "  RAW " }).await?;
  assert_eq!(Tag::query().filter(Tag::name.eq("  RAW ")).count().await?, 1);
  assert_eq!(laravel::cache::get::<String>("probe:tags:last").await?, Some("health".to_owned()));

  // The `deleting` hook refuses with a status.
  let protected = create!(Tag { name: "protected" }).await?;
  let refused = protected.delete().await.unwrap_err();
  assert_eq!(refused.status(), StatusCode::CONFLICT);
  assert_eq!(Tag::query().filter(Tag::name.eq("protected")).count().await?, 1);
  tag.delete().await?;

  Ok(())
}
```

Facts:

- `creating` gets the draft, not a model: `tag.get(Tag::name)` and `tag.set(Tag::name, value)`.
- An error from `deleting` stops the delete. `laravel::abort_if(condition, 409)` gave the error status 409.
- A listener of `Created<Tag>` ran inside `create!`. The fields are `event.model`.
- `db::table(..).insert(..)` ran no hook and no event. The docs say the same of `db::query!`, `upsert` and a bulk
  `update!`: UNVERIFIED.


## 12. Auth

```rust
use laravel::auth::{Access, Auth, Authenticate, RequestGuard, policy};
use laravel::container::singleton;
use laravel::db;
use laravel::hash::Password;
use laravel::http::{Next, middleware};
use laravel::model::{create, model, update};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use super::models::{Post, Status};
use crate::models::User;
```

### 12.1 Session login and logout

The user model and the session guard are the skeleton's. `password` takes a plain text in `create!` and stores the
hash. Tests set `BCRYPT_ROUNDS=4`.

```rust
use laravel::auth::{Authenticatable, RememberToken};
use laravel::hash::PasswordHash;
use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

#[model]
#[derive(Authenticatable)]
pub struct User {
  pub id: i64,
  pub name: String,
  pub email: String,
  pub email_verified_at: Option<Timestamp>,
  #[serde(skip)]
  pub password: PasswordHash,
  #[serde(skip)]
  pub remember_token: Option<RememberToken>,
  // Added by the probe migration 9999_01_01_000005. The ported users migration brings the real column.
  #[default]
  pub role: String,
  pub created_at: Timestamp,
  pub updated_at: Timestamp,
}
```

```rust
.with_auth(|auth, _| {
  auth.session::<model::Users<User>>();
})
```

```rust
/// The one handler marked as the login page. `Authenticate` sends a browser guest here. Only one handler of the
/// application may carry this mark.
#[laravel::auth::page(login)]
pub async fn show_login() -> &'static str {
  "probe login page"
}

#[laravel::input]
#[validate(anyone)]
pub struct Login {
  #[transform(lowercase)]
  #[validate(required, email)]
  email: String,
  #[validate(required)]
  password: Password,
  #[serde(default)]
  remember: bool,
}

pub async fn login(auth: Auth<User>, form: Valid<Login>) -> laravel::Result<Redirect> {
  auth.attempt(&form.email, &form.password).remember(form.remember).await?;

  Ok(Redirect::intended(dashboard, ()))
}

/// PHP `Auth::login($user)`: log in a user without a password check.
pub async fn login_as(auth: Auth<User>, user: User) -> laravel::Result<Redirect> {
  auth.login(&user).await?;

  Ok(redirect!(dashboard))
}

pub async fn logout(auth: Auth<User>) -> laravel::Result<Redirect> {
  auth.logout().await?;

  Ok(redirect!(show_login))
}

/// `Authenticated<User>` needs a user: a guest never reaches the handler.
pub async fn dashboard(user: Authenticated<User>) -> Json<Value> {
  Json(json!({ "id": user.id, "email": user.email, "role": user.role }))
}

/// `Auth<User>` is the optional form: `user()` is `None` for a guest.
pub async fn whoami(auth: Auth<User>) -> laravel::Result<Json<Value>> {
  let user = auth.user().await?;

  Ok(Json(json!({
    "guest": user.is_none(),
    "id": user.as_ref().map(|user| user.id),
    "check": auth.check().await?,
  })))
}
```

```rust
// Session auth.
route.get("/login", auth::show_login);
route.post("/login", auth::login);
route.post("/login-as/{user}", auth::login_as);
route.post("/logout", auth::logout);
route.get("/whoami", auth::whoami);
route.middleware(Authenticate).group(|route| {
  route.get("/dashboard", auth::dashboard);
  route.get("/admin", auth::admin);
  route.post("/posts/{post}/publish", auth::publish);
});
```

```rust
#[laravel::test]
async fn session_login_and_logout(app: Application) -> laravel::Result<()> {
  let user = create!(User::factory() {
    email: "rima@example.com",
    password: "secret-password"
  })
  .await?;

  // A wrong password is a validation error on the login field: a redirect back for a browser.
  app
    .post("/probe/login")
    .from("/probe/login")
    .form([("email", "rima@example.com"), ("password", "wrong")])
    .await
    .assert_redirect_back_with_errors(&["email"])
    .assert_guest();

  // The same failure for a JSON client is a 422 on the same field.
  assert_eq!(
    wire(
      &app
        .post("/probe/login")
        .json(json!({ "email": "rima@example.com", "password": "wrong" }))
        .await
    ),
    r#"422 {"message":"These credentials do not match our records.","errors":{"email":["These credentials do not match our records."]}}"#
  );

  // The email is lowercased by `#[transform(lowercase)]` before the lookup.
  let login = app
    .post("/probe/login")
    .form([("email", "Rima@Example.com"), ("password", "secret-password")])
    .await;
  login.assert_redirect_to("/probe/dashboard").assert_authenticated_as(&user);

  // The session cookie carries the login to the next request.
  let dashboard = app.get("/probe/dashboard").with_cookies_from(&login).await;
  assert_eq!(
    wire(&dashboard),
    format!(r#"200 {{"id":{},"email":"rima@example.com","role":"user"}}"#, user.id)
  );

  let logout = app.post("/probe/logout").with_cookies_from(&login).await;
  logout.assert_redirect_to("/probe/login").assert_guest();

  // Logging in a user without a password check.
  let direct = app.post(format!("/probe/login-as/{}", user.id)).await;
  direct.assert_redirect_to("/probe/dashboard").assert_authenticated_as(&user);

  Ok(())
}
```

Facts:

- `auth.attempt(email, password)` with wrong credentials is a validation error on `email`. A browser is redirected
  back with the error in the session. A JSON client gets
  `422 {"message":"These credentials do not match our records.","errors":{"email":["These credentials do not match our records."]}}`.
- `#[transform(lowercase)]` lowers the email before the lookup. The input type of a password is
  `laravel::hash::Password`.
- `Redirect::intended(dashboard, ())` goes to the page that the guest asked for, or to `dashboard`. `dashboard` must
  be the handler of one route only (trap 1).
- `auth.login(&user)` is PHP `Auth::login($user)`. `auth.logout()` ends the session login.
- `assert_redirect_to("/probe/dashboard")` compares the path. The `Location` of a redirect to a handler is absolute
  (section 5).

### 12.2 A route that needs a user, a guest, optional auth

`route.middleware(Authenticate).group(..)` in the routes above, with `use laravel::auth::Authenticate;`.

```rust
#[laravel::test]
async fn a_guest_on_a_web_route(app: Application) -> laravel::Result<()> {
  // A browser is sent to the handler marked `#[laravel::auth::page(login)]`.
  app.get("/probe/dashboard").await.assert_found().assert_redirect_to("/probe/login");

  // A request that asks for JSON gets a 401 on the same route.
  assert_eq!(
    wire(&app.get("/probe/dashboard").header("accept", "application/json").await),
    r#"401 {"message":"Unauthenticated."}"#
  );

  // After the login the user lands on the page that was asked for.
  let user = create!(User::factory() { password: "secret-password" }).await?;
  let guest = app.get("/probe/admin").await;
  guest.assert_redirect_to("/probe/login");
  app
    .post("/probe/login")
    .with_cookies_from(&guest)
    .form([("email", user.email.as_str()), ("password", "secret-password")])
    .await
    .assert_redirect_to("/probe/admin");

  Ok(())
}
```

```rust
#[laravel::test]
async fn acting_as_a_user_and_optional_auth(app: Application) -> laravel::Result<()> {
  let user = support::user().await?;

  assert_eq!(wire(&app.get("/probe/whoami").await), r#"200 {"guest":true,"id":null,"check":false}"#);
  assert_eq!(
    wire(&app.get("/probe/whoami").acting_as(&user).await),
    format!(r#"200 {{"guest":false,"id":{},"check":true}}"#, user.id)
  );
  app.get("/probe/dashboard").acting_as(&user).await.assert_ok();

  Ok(())
}
```

Facts:

- A browser guest gets a 302 to the handler marked `#[laravel::auth::page(login)]`. The probe's `show_login` has the
  mark now. The real login page takes it, and the probe loses it: what two marks do is UNVERIFIED.
  The docs say an application without a marked login page answers 401: UNVERIFIED.
- A guest who asks for JSON gets `401 {"message":"Unauthenticated."}`.
- `Authenticated<User>` is the required user. It derefs to the model (`user.id`), or destructure it:
  `Authenticated(user): Authenticated<User>`.
- `Auth<User>` is the optional user: `auth.user().await?` is `None` for a guest, `auth.check().await?` is `false`.
  On a web route this works without `Authenticate`.

### 12.3 Policies

```rust
pub struct PostPolicy;

#[policy]
impl PostPolicy {
  /// A `bool` denial answers 403 with "This action is unauthorized."
  pub fn update(user: &User, post: &Post) -> bool {
    user.role == "superadmin" || post.reviewed_by == Some(user.id)
  }

  /// An `Access` denial carries its own message.
  pub fn publish(user: &User, post: &Post) -> Access {
    if post.status == Status::Archived {
      return Access::deny("An archived post cannot be published.");
    }
    if user.role == "superadmin" {
      Access::allow()
    } else {
      Access::deny("Only a superadmin can publish.")
    }
  }

  /// An ability without a model, the nearest thing to `Gate::define`.
  pub fn view_admin(user: &User) -> bool {
    user.role == "superadmin"
  }
}

pub async fn publish(user: Authenticated<User>, mut post: Post) -> laravel::Result<Json<Post>> {
  user.authorize(PostPolicy::publish, &post).await?;

  update!(post { status: Status::Published }).await?;

  Ok(Json(post))
}

pub async fn admin(user: Authenticated<User>) -> laravel::Result<Json<Value>> {
  user.authorize(PostPolicy::view_admin, ()).await?;

  Ok(Json(json!({ "admin": true })))
}

/// `can` answers a `bool` and never fails the request.
pub async fn abilities(user: Authenticated<User>, post: Post) -> laravel::Result<Json<Value>> {
  Ok(Json(json!({
    "update": user.can(PostPolicy::update, &post).await?,
    "publish": user.can(PostPolicy::publish, &post).await?,
    "view_admin": user.can(PostPolicy::view_admin, ()).await?,
  })))
}
```

```rust
#[laravel::test]
async fn a_policy_denies_with_a_403(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  let user = support::user().await?;
  let admin = support::user_with_role("superadmin").await?;
  let publish = format!("/api/probe/v1/posts/{}/publish", post.id);

  // An `Access::deny` message.
  assert_eq!(
    wire(&app.post(&publish).acting_as(&user).await),
    r#"403 {"message":"Only a superadmin can publish."}"#
  );
  app
    .post(&publish)
    .acting_as(&admin)
    .await
    .assert_ok()
    .assert_json_path("status", "published");

  // A `bool` denial.
  assert_eq!(
    wire(&app.get("/api/probe/v1/admin").acting_as(&user).await),
    r#"403 {"message":"This action is unauthorized."}"#
  );
  assert_eq!(wire(&app.get("/api/probe/v1/admin").acting_as(&admin).await), r#"200 {"admin":true}"#);

  // `can` answers booleans.
  assert_eq!(
    wire(&app.get(format!("/api/probe/v1/posts/{}/abilities", post.id)).acting_as(&user).await),
    r#"200 {"update":false,"publish":false,"view_admin":false}"#
  );

  // On a web route a browser gets the 403 error page, with the denial's message.
  app
    .post(format!("/probe/posts/{}/publish", post.id))
    .acting_as(&user)
    .await
    .assert_forbidden()
    .assert_see("Only a superadmin can publish.");

  Ok(())
}
```

Facts:

- A policy method that returns `false` answers `403 {"message":"This action is unauthorized."}`.
  `Access::deny("..")` answers 403 with its own message.
- `user.authorize(PostPolicy::publish, &post).await?` stops the handler. `user.can(..).await?` gives a `bool`.
- There is no `Gate::define`. An ability without a model is a policy method that takes the user only, called with `()`.
- On a web route a browser gets the 403 error page, and the page shows the message of the denial.
- An input struct calls a policy with `#[validate(authorize(PostPolicy::update, route("post")))]` (10.3).

### 12.4 API tokens in the Laravel Sanctum format

The framework has no token guard. A `RequestGuard` is the extension point: it returns the user of a request, and
`Authenticate::via::<TokenGuard>()` puts that user where `Authenticated<User>`, `Auth<User>`, `request.user()`,
`#[validate(authenticated)]` and the policies read it. The route group is in section 2 and in 10.3.

```rust
/// What Sanctum stores in `tokenable_type` for a user.
pub const TOKENABLE_TYPE: &str = "App\\Models\\User";

#[model]
pub struct PersonalAccessToken {
  pub id: i64,
  pub tokenable_type: String,
  pub tokenable_id: i64,
  pub name: String,
  #[serde(skip)]
  pub token: String,
  // Sanctum keeps the JSON list in a TEXT column.
  pub abilities: Option<db::Json<Vec<String>>>,
  pub last_used_at: Option<Timestamp>,
  pub expires_at: Option<Timestamp>,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
}

/// Sanctum stores the lowercase hex SHA-256 of the part after the `|`.
pub fn hash_token(plain: &str) -> String {
  hex::encode(Sha256::digest(plain))
}

/// PHP `$user->createToken($name)`: returns the row and the `id|plaintext` string that the client keeps.
pub async fn issue_token(user: &User, name: &str, expires_at: Option<Timestamp>) -> laravel::Result<(PersonalAccessToken, String)> {
  let plain = laravel::str::random(40);
  let token = create!(PersonalAccessToken {
    tokenable_type: TOKENABLE_TYPE,
    tokenable_id: user.id,
    name,
    token: hash_token(&plain),
    abilities: db::Json(vec!["*".to_owned()]),
    expires_at,
  })
  .await?;
  let bearer = format!("{}|{plain}", token.id);

  Ok((token, bearer))
}

/// The framework has no token guard. This one reads `Authorization: Bearer <id>|<plaintext>`.
#[singleton]
pub struct TokenGuard;

impl RequestGuard for TokenGuard {
  type User = User;

  async fn user(&self, request: &Request) -> laravel::Result<Option<User>> {
    let Some(bearer) = request.bearer_token() else {
      return Ok(None);
    };
    let Some((id, plain)) = bearer.split_once('|') else {
      return Ok(None);
    };
    let Ok(id) = id.parse::<i64>() else {
      return Ok(None);
    };
    let Some(mut token) = PersonalAccessToken::find(id).await? else {
      return Ok(None);
    };
    if token.token != hash_token(plain) || token.tokenable_type != TOKENABLE_TYPE {
      return Ok(None);
    }
    if token.expires_at.is_some_and(|at| at < laravel::now().timestamp()) {
      return Ok(None);
    }
    let Some(user) = User::find(token.tokenable_id).await? else {
      return Ok(None);
    };

    update!(token {
      last_used_at: laravel::now()
    })
    .await?;

    Ok(Some(user))
  }
}

/// A route behind `Authenticate::via::<TokenGuard>()`: the user is where session auth puts it.
pub async fn me(Authenticated(user): Authenticated<User>) -> Json<User> {
  Json(user)
}
```

```rust
#[laravel::test]
async fn bearer_tokens_in_the_sanctum_format(app: Application) -> laravel::Result<()> {
  app.freeze_second();
  let user = support::user().await?;
  let (token, bearer) = issue_token(&user, "phone", None).await?;
  assert!(bearer.starts_with(&format!("{}|", token.id)));
  assert_eq!(token.token.len(), 64);
  let stored = PersonalAccessToken::find_or_fail(token.id).await?;
  assert_eq!(stored.abilities.map(|abilities| abilities.0), Some(vec!["*".to_owned()]));
  app
    .assert_database_has("personal_access_tokens", json!({ "id": token.id, "abilities": "[\"*\"]" }))
    .await;

  // No token, a malformed token, a wrong secret, a token of nobody: all 401 with the same body.
  let unauthenticated = r#"401 {"message":"Unauthenticated."}"#;
  assert_eq!(wire(&app.get("/api/probe/v1/me").await), unauthenticated);
  assert_eq!(wire(&app.get("/api/probe/v1/me").token("garbage").await), unauthenticated);
  assert_eq!(
    wire(&app.get("/api/probe/v1/me").token(format!("{}|wrong", token.id)).await),
    unauthenticated
  );
  assert_eq!(wire(&app.get("/api/probe/v1/me").token("999999|abc").await), unauthenticated);

  // A valid token: the user is where `Authenticated<User>` reads it.
  let me = app.get("/api/probe/v1/me").token(&bearer).await;
  me.assert_ok()
    .assert_json_path("id", user.id)
    .assert_json_path("email", user.email.as_str())
    .assert_json_missing_path("password")
    .assert_json_missing_path("remember_token");

  // The guard wrote `last_used_at`.
  let used = PersonalAccessToken::find_or_fail(token.id).await?;
  assert_eq!(used.last_used_at, Some(laravel::now().timestamp()));

  // An expired token.
  let (_, expired) = issue_token(&user, "old", Some(laravel::now().timestamp())).await?;
  app.travel(1.minute());
  assert_eq!(wire(&app.get("/api/probe/v1/me").token(&expired).await), unauthenticated);

  Ok(())
}
```

Facts:

- The header is `Authorization: Bearer <id>|<plain text>`. The column `token` holds the lowercase hex SHA-256 of the
  part after the `|`, and `tokenable_type` holds `App\Models\User`. The table is the Sanctum table, column for column
  (11.1). UNVERIFIED: a row that the PHP app wrote was not read here.
- No token, a token without `|`, a wrong secret, an unknown id and an expired token all answer
  `401 {"message":"Unauthenticated."}`.
- With a valid token the body of `Json(user)` has the keys `id`, `name`, `email`, `email_verified_at`, `role`,
  `created_at`, `updated_at`. `password` and `remember_token` are absent (`#[serde(skip)]`).
- The guard wrote `last_used_at` on a request with a valid token.
- `abilities` is a JSON list in a TEXT column. `Option<db::Json<Vec<String>>>` reads and writes it. The stored text
  is `["*"]`.
- The guard compares the two hashes with `!=`. Sanctum uses `hash_equals`. The port can change this.
- `request.bearer_token()` gives the part after `Bearer `. `laravel::str::random(40)` makes the secret.

### 12.5 Optional token auth, and the 500 on a stateless route

```rust
/// The user of a route where a token is optional (PHP `api_user`).
#[derive(Debug, Clone)]
pub struct ApiUser(pub Option<User>);

/// Optional token auth. `Authenticate::via` can only reject, so this middleware runs the guard itself. It keeps the
/// result in a request extension for guests, and hands a request with a valid token to `Authenticate::via`, which
/// puts the user where `Auth<User>` and `Authenticated<User>` read it.
///
/// NOTE: `handle` is a method of the `laravel::http::Middleware` trait. Inside a `#[middleware]` function the trait is
/// in scope already, and importing it again is an `unused_imports` error under `clippy -D warnings`.
#[middleware]
pub async fn resolve_api_user(mut request: Request, next: Next) -> laravel::Result<Response> {
  let user = TokenGuard.user(&request).await?;
  let authenticated = user.is_some();
  request.extensions_mut().insert(ApiUser(user));

  if authenticated {
    return Authenticate::via::<TokenGuard>().handle(request, next).await;
  }

  Ok(next.run(request).await)
}

/// Reads the optional user from the extension. This works for a guest and for a token user.
pub async fn navigation(request: Request) -> Json<Value> {
  let user = request.extension::<ApiUser>().and_then(|api_user| api_user.0.as_ref());

  Json(json!({ "guest": user.is_none(), "id": user.map(|user| user.id) }))
}

/// Reads the optional user with `Auth<User>` on a stateless API route. See the test for what a guest gets.
pub async fn navigation_auth(auth: Auth<User>) -> laravel::Result<Json<Value>> {
  let user = auth.user().await?;

  Ok(Json(json!({ "guest": user.is_none(), "id": user.map(|user| user.id) })))
}

/// The same extractor on an API route without the guard. See the test for what it answers.
pub async fn me_without_guard(Authenticated(user): Authenticated<User>) -> Json<User> {
  Json(user)
}
```

```rust
// Token auth: optional, and missing.
route.middleware(auth::resolve_api_user).group(|route| {
  route.get("/navigation", auth::navigation);
  route.get("/navigation-auth", auth::navigation_auth);
});
route.get("/me-without-guard", auth::me_without_guard);
```

```rust
#[laravel::test]
async fn optional_token_auth_on_an_api_route(app: Application) -> laravel::Result<()> {
  let (user, bearer) = support::user_with_token().await?;

  // The middleware's own extension works for a guest and for a token.
  assert_eq!(wire(&app.get("/api/probe/v1/navigation").await), r#"200 {"guest":true,"id":null}"#);
  assert_eq!(
    wire(&app.get("/api/probe/v1/navigation").token(&bearer).await),
    format!(r#"200 {{"guest":false,"id":{}}}"#, user.id)
  );

  // `Auth<User>` works once the middleware handed the request to `Authenticate::via`.
  assert_eq!(
    wire(&app.get("/api/probe/v1/navigation-auth").token(&bearer).await),
    format!(r#"200 {{"guest":false,"id":{}}}"#, user.id)
  );

  // For a guest it is a 500: an API route has no session, and no guard put a user on the request.
  let guest = app.get("/api/probe/v1/navigation-auth").await;
  guest.assert_internal_server_error().assert_json_path(
    "message",
    "can't authenticate the user: this route has no request guard and no session; add `Authenticate::via::<G>()` to the route, or move it to the `web` group",
  );

  // The same holds for `Authenticated<User>` on an API route without the guard, with or without a token.
  app.get("/api/probe/v1/me-without-guard").await.assert_internal_server_error();
  app
    .get("/api/probe/v1/me-without-guard")
    .token(&bearer)
    .await
    .assert_internal_server_error();

  // `acting_as` puts the user on the request itself, so it works everywhere.
  app.get("/api/probe/v1/me-without-guard").acting_as(&user).await.assert_ok();

  Ok(())
}
```

Facts:

- On an API route without a guard and without a session, `Auth<User>` for a guest is a 500, not a guest. The message
  (with `APP_DEBUG=true`): ``can't authenticate the user: this route has no request guard and no session; add
  `Authenticate::via::<G>()` to the route, or move it to the `web` group``.
- `Authenticated<User>` on such a route is a 500 too, with or without a token.
- `Authenticate::via::<G>()` can only refuse a guest. A route where the token is optional needs the middleware above:
  it runs the guard itself, keeps the result in a request extension, and hands a request with a valid token to
  `Authenticate::via`.
- A handler of an optional route reads `request.extension::<ApiUser>()`. `Auth<User>` works there only for a request
  with a valid token.

### 12.6 An API group with a session (PHP `statefulApi()`)

```rust
// PHP `statefulApi()`: API routes that also read the browser session. The api group has no session, so the group
// adds the two middleware that make one. `Auth<User>` then answers `None` for a guest and not a 500.
route
  .prefix("/stateful")
  .middleware((EncryptCookies::default(), StartSession))
  .group(|route| {
    route.get("/whoami", auth::whoami);
    route.get("/dashboard", auth::api_dashboard);
  });

/// The same on the API group with a session. A handler that `route!` or `redirect!` names can serve only one URI, and
/// `dashboard` is the target of the login redirect, so this route has a handler of its own.
pub async fn api_dashboard(user: Authenticated<User>) -> Json<Value> {
  Json(json!({ "id": user.id, "email": user.email, "role": user.role }))
}
```

```rust
#[laravel::test]
async fn an_api_group_with_a_session(app: Application) -> laravel::Result<()> {
  let user = create!(User::factory() { password: "secret-password" }).await?;

  // With `EncryptCookies` and `StartSession` on the group, a guest is a guest, not a 500.
  assert_eq!(
    wire(&app.get("/api/probe/stateful/whoami").await),
    r#"200 {"guest":true,"id":null,"check":false}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/stateful/dashboard").await),
    r#"401 {"message":"Unauthenticated."}"#
  );

  // The session of a web login reaches the API route through its cookie.
  let login = app
    .post("/probe/login")
    .form([("email", user.email.as_str()), ("password", "secret-password")])
    .await;
  login.assert_authenticated_as(&user);
  assert_eq!(
    wire(&app.get("/api/probe/stateful/whoami").with_cookies_from(&login).await),
    format!(r#"200 {{"guest":false,"id":{},"check":true}}"#, user.id)
  );
  app.get("/api/probe/stateful/dashboard").with_cookies_from(&login).await.assert_ok();

  Ok(())
}
```

Facts:

- The two middleware are `laravel::cookie::EncryptCookies` and `laravel::session::StartSession`, with
  `EncryptCookies::default()` first in the tuple.
- With them, `Auth<User>` answers a guest as a guest, `Authenticated<User>` answers
  `401 {"message":"Unauthenticated."}`, and the session cookie of a web login logs the user in on the API route.
- UNVERIFIED: a group that takes a token or a session. Each of the two forms was verified by itself.

### 12.7 In tests

- `.acting_as(&user)` puts the user on the request. No guard runs, so it works on every route, also on a route
  without a guard and without a session. A test that uses only `acting_as` does not prove that the route has a guard.
  Add one request as a guest (401) and one with `.token(&bearer)`.
- `.token(&bearer)` sends `Authorization: Bearer ..`. `.with_cookies_from(&response)` carries a session.
- `support::user_with_token()` and `support::user_with_role("superadmin")` are in 15.1.

## 13. Inertia

```rust
use laravel::inertia::{self, HttpResponse, Inertia, Page, props};
use laravel::prelude::*;
use serde_json::json;

use super::models::{Comment, Post};
```

### 13.1 A page with props and shared props

```rust
/// A page with props. A key keeps the casing it is written with: nothing converts `can_edit` to `canEdit`.
pub async fn show(post: Post) -> Page {
  let post_id = post.id;

  inertia::render(
    "Probe/Posts/Show",
    props! {
      post,
      can_edit => true,
      canDelete => false,
      "page.title" => "Probe",
      filters => json!({ "sort": "newest", "perPage": 15 }),
      // Left out of the first response. The client asks for it right after the page mounts.
      comments_count => inertia::defer(async move || {
        Comment::query().filter(Comment::post_id.eq(post_id)).count().await
      }),
      // Sent only when a partial reload names it.
      related => inertia::optional(async move || {
        Post::query().filter(Post::id.ne(post_id)).order_by(Post::id).limit(3).get().await
      }),
      // Evaluated only when the response includes it.
      server_time => inertia::lazy(async || laravel::now().timestamp().to_string()),
    },
  )
}

/// A page without props of its own. It still gets the shared props of `HandleInertiaRequests::share`.
pub async fn create() -> Page {
  inertia::render("Probe/Notes/Create", ())
}
```

The shared props are the skeleton's `src/http/middleware/handle_inertia_requests.rs`, registered in `src/app.rs`:

```rust
use laravel::inertia::{self, Props, props};
use laravel::prelude::*;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
  async fn share(&self, request: &Request) -> laravel::Result<Props> {
    Ok(props! {
        name => laravel::config().app.name.clone(),
        status => request.session().ok().and_then(|session| session.get::<String>("status")),
    })
  }

  fn error_page(&self) -> Option<&str> {
    Some("Error")
  }
}
```

```rust
middleware.web(|web| {
  web.append(inertia::middleware(HandleInertiaRequests)).append(example_middleware);
});
```

```rust
#[laravel::test]
async fn a_page_with_props_and_shared_props(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;

  let response = app.get(format!("/probe/inertia/posts/{}", post.id)).await;

  // The first visit is a full HTML document. No Vite manifest exists in tests: the root view prints a comment where
  // the asset tags would be, and the page still renders.
  response
    .assert_ok()
    .assert_header_contains("content-type", "text/html")
    .assert_see_html("<!-- Vite manifest not found -->");

  response
    .assert_inertia()
    .component("Probe/Posts/Show")
    .url(&format!("/probe/inertia/posts/{}", post.id))
    // Props of the handler. A key keeps its casing.
    .equals("post.id", post.id)
    .equals("post.title", "First")
    .missing("post.internal_note")
    .equals("can_edit", true)
    .equals("canDelete", false)
    .missing("can_delete")
    .equals("page.title", "Probe")
    .equals("filters", json!({ "sort": "newest", "perPage": 15 }))
    .has("server_time")
    // Props shared by `HandleInertiaRequests::share`.
    .has("name")
    .equals("status", json!(null))
    .has("errors")
    // Deferred and optional props are not in the first response.
    .missing("comments_count")
    .missing("related")
    .deferred("default", &["comments_count"]);

  Ok(())
}
```

The page object of that request, as a test printed it in CI (the post is cut short):

```json
{"component":"Probe/Posts/Show","props":{"errors":{},"name":"Laravel","status":null,"head":["<title data-inertia=\"title\">Laravel</title>"],"post":{..},"can_edit":true,"canDelete":false,"filters":{"sort":"newest","perPage":15},"server_time":"..","page":{"title":"Probe"}},"url":"/probe/inertia/posts/1","version":"","sharedProps":["errors","name","status","head"],"deferredProps":{"default":["comments_count"]}}
```

Facts:

- A prop key keeps its casing: `can_edit` stays `can_edit`, `canDelete` stays `canDelete`. The keys of a model are its
  field names (snake case). Laravel PHP did not convert keys either.
- A key with a dot nests: `"page.title" => "Probe"` is `{"page":{"title":"Probe"}}`.
- `props!` takes `name` (a variable of that name), `name => value` and `"quoted.key" => value`.
- The shared props come first: `errors`, then the props of `share`, then `head`.
- A hidden model field (`#[serde(skip)]`) is not in the props.
- The first visit is an HTML document. Without a Vite manifest the root view prints
  `<!-- Vite manifest not found -->` and the test passes: tests need no frontend build.
- `.component("Probe/Posts/Show")` passed although `rust/resources/js` does not exist. The docs say it fails for a
  component without a page file once `resources/js/pages` exists: UNVERIFIED.

### 13.2 Deferred and optional props

```rust
#[laravel::test]
async fn deferred_and_optional_props_load_later(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  support::post(&author, "Second", "second").await?;

  let page = app.get(format!("/probe/inertia/posts/{}", post.id)).await.assert_inertia();

  page.load_deferred_props().await.equals("comments_count", 0);
  page
    .reload_only(&["related"])
    .await
    .has_count("related", 1)
    .equals("related.0.title", "Second")
    .missing("post");

  Ok(())
}
```

- `inertia::defer(async move || ..)` is left out of the first response and listed in `deferredProps`.
- `inertia::optional(async move || ..)` is sent only when a partial reload names it.
- `inertia::lazy(async || ..)` is in the first response. It is not evaluated when a partial reload leaves it out
  (docs, UNVERIFIED).
- The closures return a value or a `laravel::Result` of one: `Comment::query()..count().await` is passed as it is.

### 13.3 An Inertia visit, and a page without a handler

```rust
#[laravel::test]
async fn an_inertia_visit_gets_json(app: Application) {
  // What the client sends after the first page: the page object as JSON.
  let response = app
    .get("/probe/inertia/notes/create")
    .header("x-inertia", "true")
    .header("x-requested-with", "XMLHttpRequest")
    .await;

  response
    .assert_ok()
    .assert_header("x-inertia", "true")
    .assert_header("content-type", "application/json")
    .assert_json_path("component", "Probe/Notes/Create")
    .assert_json_path("url", "/probe/inertia/notes/create")
    .assert_json_structure(json!({ "props": ["errors", "name", "status"] }));

  // A page registered with `route.inertia` has no handler.
  app
    .get("/probe/inertia/about")
    .await
    .assert_inertia()
    .component("Probe/About")
    .has("name");
}
```

A request with `X-Inertia: true` gets the page object as JSON, with the response header `x-inertia: true`.
`route.inertia("/inertia/about", "Probe/About")` registers a page without a handler. It gets the shared props.

### 13.4 Forms: redirect back with errors, with flash data

```rust
#[laravel::input]
#[validate(anyone)]
pub struct StoreNote {
  #[validate(required, max_length(20))]
  pub title: String,
}

/// A form post. Invalid input redirects back with the errors, valid input redirects back with flash data.
pub async fn store(Valid(input): Valid<StoreNote>) -> laravel::Result<Redirect> {
  inertia::flash("toast", format!("Saved {}", input.title))?;

  Ok(Redirect::back())
}

/// The same with the `Inertia` extractor, in one chain.
pub async fn store_chained(inertia: Inertia, Valid(input): Valid<StoreNote>) -> HttpResponse {
  inertia.flash("toast", format!("Chained {}", input.title)).back()
}

/// A session flash value (`Redirect::with`) is not an Inertia flash value. `HandleInertiaRequests::share` reads it
/// from the session and shares it as the `status` prop.
pub async fn store_with_status() -> Redirect {
  Redirect::back().with("status", "Profile updated!")
}
```

```rust
#[laravel::test]
async fn a_form_redirects_back_with_errors(app: Application) {
  let invalid = app
    .post("/probe/inertia/notes")
    .from("/probe/inertia/notes/create")
    .form([("title", "")])
    .await;
  invalid
    .assert_redirect_back_with_errors(&["title"])
    .assert_invalid_messages(&[("title", "The title field is required.")]);

  // The next page gets the errors in its `errors` prop, the first message of each field.
  app
    .get("/probe/inertia/notes/create")
    .with_cookies_from(&invalid)
    .await
    .assert_inertia()
    .equals("errors", json!({ "title": "The title field is required." }));

  // The errors are flashed: one more request and they are gone.
  let too_long = app
    .post("/probe/inertia/notes")
    .from("/probe/inertia/notes/create")
    .form([("title", "x".repeat(21).as_str())])
    .follow_redirects()
    .await;
  too_long
    .assert_ok()
    .assert_inertia()
    .component("Probe/Notes/Create")
    .equals("errors.title", "The title field must not be greater than 20 characters.");
}
```

```rust
#[laravel::test]
async fn a_form_redirects_back_with_flash_data(app: Application) {
  let saved = app
    .post("/probe/inertia/notes")
    .from("/probe/inertia/notes/create")
    .form([("title", "Note")])
    .await;
  saved.assert_found().assert_redirect_back_without_errors();

  // `inertia::flash` lands in the page's `flash` field, not in its props.
  app
    .get("/probe/inertia/notes/create")
    .with_cookies_from(&saved)
    .await
    .assert_inertia()
    .flash("toast", "Saved Note")
    .missing("toast")
    .equals("errors", json!({}));

  // The `Inertia` extractor does the same in one chain.
  app
    .post("/probe/inertia/notes/chained")
    .from("/probe/inertia/notes/create")
    .form([("title", "Two")])
    .follow_redirects()
    .await
    .assert_inertia()
    .flash("toast", "Chained Two");

  // `Redirect::with` is session flash data. It reaches a page only as the shared `status` prop.
  app
    .post("/probe/inertia/status")
    .from("/probe/inertia/notes/create")
    .follow_redirects()
    .await
    .assert_inertia()
    .equals("status", "Profile updated!")
    .missing_flash("status");
}
```

Facts:

- Invalid input on a web route redirects back (302 to the `Referer`, `.from(..)` in a test). The next page has the
  prop `errors` with the first message of each field as a string: `{"title":"The title field is required."}`. One
  more request and the errors are gone.
- `inertia::flash("toast", value)?` lands in the top-level `flash` field of the page object, not in the props.
  `.flash("toast", "Saved Note")` asserts it.
- `Redirect::back().with("status", "..")` is session flash data. It reaches the page only because
  `HandleInertiaRequests::share` reads `status` from the session.
- `inertia.flash(..).back()` with the `Inertia` extractor returns `laravel::inertia::HttpResponse`.

## 14. Services

```rust
use laravel::config::Section;
use laravel::container::singleton;
use laravel::event::{Event, listener};
use laravel::http::NoContent;
use laravel::http::client;
use laravel::model::{Created, update};
use laravel::prelude::*;
use laravel::queue::{Queueable, job};
use laravel::{cache, storage};
use serde::Deserialize;
use serde_json::{Value, json};

use super::config::ProbeSettings;
use super::models::{Post, Tag};
```

### 14.1 A config section and a container service

```rust
use laravel::config::Section;

/// A typed config section read from the environment. `Section` implements `Default` itself, do not derive it.
#[derive(Debug, Clone, Section)]
pub struct ProbeSettings {
  #[env("PROBE_REGION", default = "damascus")]
  pub region: String,

  #[env("PROBE_GREETING", default = "Marhaba")]
  pub greeting: String,

  #[env("PROBE_LIMIT", default = 25)]
  pub limit: u64,

  #[env("PROBE_ENABLED", default = true)]
  pub enabled: bool,

  #[env("PROBE_TOKEN")]
  pub token: Option<String>,

  #[env("PROBE_TAGS", separator = ",")]
  pub tags: Vec<String>,
}
```

```rust
/// Handlers take it as `Inject<Greeter>`.
pub struct Greeter {
  greeting: String,
}

impl Greeter {
  pub fn greet(&self, name: &str) -> String {
    format!("{}, {name}!", self.greeting)
  }
}

#[singleton]
async fn greeter(settings: Section<ProbeSettings>) -> laravel::Result<Greeter> {
  Ok(Greeter {
    greeting: settings.greeting.clone(),
  })
}
```

```rust
fn aleppo() -> Application {
  app::testing::configure()
    .with_envs([
      ("PROBE_REGION", "aleppo"),
      ("PROBE_LIMIT", "5"),
      ("PROBE_ENABLED", "false"),
      ("PROBE_TOKEN", "secret"),
      ("PROBE_TAGS", "north,old-city"),
    ])
    .create()
}

#[laravel::test]
fn a_config_section_has_defaults(app: Application) {
  let settings = app.config().section::<ProbeSettings>();

  assert_eq!(settings.region, "damascus");
  assert_eq!(settings.limit, 25);
  assert!(settings.enabled);
  assert_eq!(settings.token, None);
  assert!(settings.tags.is_empty());
}

#[laravel::test(app = aleppo)]
async fn a_config_section_reads_the_environment(app: Application) {
  // `laravel::config()` returns an owned handle, so bind it before borrowing a section from it.
  let config = laravel::config();
  let settings = config.section::<ProbeSettings>();

  assert_eq!(settings.region, "aleppo");
  assert_eq!(settings.limit, 5);
  assert!(!settings.enabled);
  assert_eq!(settings.token.as_deref(), Some("secret"));
  assert_eq!(settings.tags, ["north", "old-city"]);

  // A handler gets the same section as `Section<ProbeSettings>`.
  app
    .get("/api/probe/v1/extractors/1")
    .await
    .assert_json_path("region", "aleppo")
    .assert_json_path("tags", json!(["north", "old-city"]));
}
```

Facts:

- `#[derive(Section)]` implements `Default` itself. Do not derive `Default`.
- `#[env("NAME", default = ..)]` takes a string, an integer or a `bool`. An `Option<T>` without a default is `None`.
  `separator = ","` splits a `Vec<String>`.
- A handler takes `Section<ProbeSettings>`. A `#[singleton]` function takes it too, and its return type is the
  service. A handler takes the service as `Inject<Greeter>`.
- Outside a handler: `let config = laravel::config(); let settings = config.section::<ProbeSettings>();`. In one
  `let` it does not compile (E0716).
- A test changes the environment with an application of its own: `app::testing::configure().with_envs([..]).create()`
  and `#[laravel::test(app = aleppo)]`.

### 14.2 The cache

```rust
const POSTS_COUNT: &str = "probe:posts:count";

/// PHP `Cache::remember($key, $ttl, fn () => ..)`. Every entry needs a lifetime: there is no `rememberForever`.
pub async fn cached_count() -> laravel::Result<Json<Value>> {
  let count: u64 = cache::remember(POSTS_COUNT, 10.minutes(), async || Post::query().count().await).await?;

  Ok(Json(json!({ "count": count })))
}

pub async fn forget_count() -> laravel::Result<NoContent> {
  cache::forget(POSTS_COUNT).await?;

  Ok(NoContent)
}
```

```rust
#[laravel::test]
async fn cache_remember_and_forget(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  support::post(&author, "First", "first").await?;

  assert_eq!(wire(&app.get("/api/probe/cache/count").await), r#"200 {"count":1}"#);
  support::post(&author, "Second", "second").await?;
  assert_eq!(wire(&app.get("/api/probe/cache/count").await), r#"200 {"count":1}"#);
  assert!(cache::has("probe:posts:count").await?);
  assert_eq!(cache::get::<u64>("probe:posts:count").await?, Some(1));

  app.delete("/api/probe/cache/count").await.assert_no_content();
  assert_eq!(wire(&app.get("/api/probe/cache/count").await), r#"200 {"count":2}"#);

  // An entry expires by the application's clock.
  app.travel(11.minutes());
  assert!(!cache::has("probe:posts:count").await?);

  // put, pull, add, counters
  cache::put("probe:key", json!({ "theme": "dark" }), 1.minute()).await?;
  let pulled: Option<serde_json::Value> = cache::pull("probe:key").await?;
  assert_eq!(pulled, Some(json!({ "theme": "dark" })));
  assert!(!cache::has("probe:key").await?);
  assert!(cache::add("probe:once", true, 1.minute()).await?);
  assert!(!cache::add("probe:once", true, 1.minute()).await?);
  assert_eq!(cache::increment_or_add("probe:hits", 1, 1.minute()).await?, 1);
  assert_eq!(cache::increment("probe:hits", 4).await?, Some(5));

  Ok(())
}
```

Facts:

- `cache::remember(key, 10.minutes(), async || ..)` takes a closure that returns a `laravel::Result`.
- Every write takes a lifetime. The cache crate of 0.1.3 has no `forever` and no `remember_forever` (read in its
  source).
- An entry expires by the application's clock: `app.travel(11.minutes())` expired it.
- `cache::add` is `true` for a new key and `false` for an existing one. `cache::increment_or_add(key, 1, ttl)`
  returned 1 for a new key. `cache::increment(key, 4)` returned `Some(5)`.
- Tests use `CACHE_STORE=memory`, and each test has its own cache.

### 14.3 The HTTP client

```rust
#[derive(Deserialize)]
struct Forecast {
  temperature: f64,
  summary: String,
}

/// PHP `Http::withToken(..)->timeout(3)->get($url, $query)`.
pub async fn weather(settings: Section<ProbeSettings>) -> laravel::Result<Json<Value>> {
  let response = client::get("https://weather.probe.example/v1/current")
    .query([("city", settings.region.as_str())])
    .token("probe-token")
    .header("x-probe", "1")
    .accept_json()
    .timeout(3.seconds())
    .await?;

  // A 4xx or 5xx status is not an error by itself.
  if response.failed() {
    laravel::abort!(502, "The weather service answered {}.", response.status().as_u16());
  }

  let forecast: Forecast = response.json()?;

  Ok(Json(json!({
    "city": settings.region,
    "temperature": forecast.temperature,
    "summary": forecast.summary,
  })))
}
```

```rust
#[laravel::test]
async fn the_http_client_is_faked(app: Application) {
  let http = client::fake()
    .with("weather.probe.example/*", json!({ "temperature": 21.5, "summary": "clear" }))
    .prevent_stray_requests();

  assert_eq!(
    wire(&app.get("/api/probe/weather").await),
    r#"200 {"city":"damascus","temperature":21.5,"summary":"clear"}"#
  );

  http.assert_sent_count(1);
  http.assert_sent(|request| {
    request.url() == "https://weather.probe.example/v1/current?city=damascus"
      && request.has_header("authorization", "Bearer probe-token")
      && request.has_header("x-probe", "1")
      && request.has_header("accept", "application/json")
  });
  http.assert_not_sent(|request| request.url().contains("aleppo"));
}

#[laravel::test]
async fn a_failed_upstream_is_a_status_not_an_error(app: Application) {
  let _http = client::fake().with("weather.probe.example/*", 503);

  app
    .get("/api/probe/weather")
    .await
    .assert_status(502)
    .assert_json_path("message", "The weather service answered 503.");
}
```

Facts:

- `client::get(url).query([..]).token(..).header(..).accept_json().timeout(3.seconds()).await?` sends the request.
- A 4xx or 5xx answer is not an error. `response.failed()` tells, `response.status()` is the status.
- `response.json()?` decodes into the type of the binding.
- In a test: `client::fake().with("host/*", json!({..}))` answers 200 with that JSON, `.with("host/*", 503)` answers
  that status, `.prevent_stray_requests()` fails a request that no pattern matches. The tests bind the value that
  `fake()` returns (`let _http = ..`). For `event::fake()` and `queue::fake()`, `drop(..)` ends the fake (14.5, 14.6).
- `request.url()` in `assert_sent` is the full URL with the query string.

### 14.4 File storage

```rust
/// PHP `Storage::disk('public')->put(..)` and `->get(..)`.
pub async fn export() -> laravel::Result<Json<Value>> {
  let disk = storage::disk("public")?;
  disk.put("probe/report.csv", "name,total\nRima,42\n").await?;
  let contents = disk.get("probe/report.csv").await?;

  Ok(Json(json!({
    "bytes": contents.len(),
    "text": String::from_utf8_lossy(&contents),
    "exists": disk.exists("probe/report.csv").await?,
    "missing": disk.missing("probe/other.csv").await?,
  })))
}
```

```rust
#[laravel::test]
async fn a_storage_disk_is_faked(app: Application) -> laravel::Result<()> {
  let disk = storage::fake("public")?;

  assert_eq!(
    wire(&app.post("/api/probe/export").await),
    r#"200 {"bytes":19,"text":"name,total\nRima,42\n","exists":true,"missing":true}"#
  );

  disk.assert_exists("probe/report.csv").await;
  disk.assert_contents("probe/report.csv", "name,total\nRima,42\n").await;
  disk.assert_missing("probe/other.csv").await;

  // The fake is the disk: the test may write to it and read from it.
  storage::disk("public")?.put("probe/note.txt", "hello").await?;
  let note = storage::disk("public")?.get("probe/note.txt").await?;
  assert_eq!(&note[..], b"hello");
  storage::disk("public")?.delete("probe/note.txt").await?;
  disk.assert_missing("probe/note.txt").await;

  Ok(())
}
```

Facts:

- `storage::disk("public")?` and `storage::fake("public")?` return a `Result`. The testing guide leaves out the `?`.
- `disk.get(path)` gives bytes. `put`, `get`, `exists`, `missing`, `delete` are async.
- An upload is stored with `form.avatar.store("avatars").disk("public").await?` (10.8).

### 14.5 An event and a listener

```rust
#[derive(Event)]
pub struct PostPublished {
  pub post_id: i64,
  pub title: String,
}

/// A listener is found by its attribute. Passing it to `events.listen` too would run it twice.
#[listener]
pub async fn count_publication(event: Event<PostPublished>) -> laravel::Result<()> {
  cache::increment_or_add("probe:published", 1, 1.hour()).await?;

  // Fields are numbers, strings and booleans. `%` logs any other type through `Display`, `?` through `Debug`.
  tracing::info!(post.id = event.post_id, title = %event.title, "A probe post was published");

  Ok(())
}

/// Dispatches the event and the job. In tests the queue connection is `sync`, so the job runs before `dispatch`
/// returns, unless the test fakes the queue.
pub async fn announce(post: Post) -> laravel::Result<Json<Value>> {
  PostPublished {
    post_id: post.id,
    title: post.title.clone(),
  }
  .dispatch()
  .await?;

  RecountViews { post_id: post.id }.dispatch().await?;

  Ok(Json(json!({ "announced": post.id })))
}
```

```rust
#[laravel::test]
async fn an_event_and_its_listener(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  let announce = format!("/api/probe/posts/{}/announce", post.id);

  // With the fake, the event is recorded and its listeners do not run.
  let events = event::fake();
  app.post(&announce).await.assert_ok();
  events.assert_dispatched::<PostPublished>();
  events.assert_dispatched_times::<PostPublished>(1);
  events.assert_dispatched_where::<PostPublished>(|event| event.post_id == post.id && event.title == "First");
  assert!(!cache::has("probe:published").await?);
  drop(events);

  // Without it, the listener runs before `dispatch` returns.
  app.post(&announce).await.assert_ok();
  assert_eq!(cache::get::<i64>("probe:published").await?, Some(1));

  // One listener by itself.
  app
    .listener(
      count_publication,
      PostPublished {
        post_id: post.id,
        title: "Direct".to_owned(),
      },
    )
    .await?;
  assert_eq!(cache::get::<i64>("probe:published").await?, Some(2));

  Ok(())
}
```

Facts:

- `#[listener]` registers the function. Nothing else lists it.
- Without the fake the listener runs before `dispatch` returns.
- `event::fake()` records events and runs no listener. Drop the fake to stop faking.
- `app.listener(listener_fn, event).await?` runs one listener.
- A model write dispatches `Created<M>`, `Updated<M>` or `Deleted<M>` (11.13 verified `Created`).

### 14.6 A queued job

```rust
#[derive(Queueable)]
pub struct RecountViews {
  pub post_id: i64,
}

#[job]
impl RecountViews {
  async fn handle(self) -> laravel::Result<()> {
    let mut post = Post::find_or_fail(self.post_id).await?;
    let views = i64::from(post.votes) * 10;

    update!(post { views }).await?;

    Ok(())
  }
}
```

```rust
#[laravel::test]
async fn a_queued_job(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = create!(Post {
    author_id: author.id,
    title: "First",
    slug: "first",
    votes: 7
  })
  .await?;
  let announce = format!("/api/probe/posts/{}/announce", post.id);

  // With the fake, the job is recorded and does not run.
  let queue = queue::fake();
  app.post(&announce).await.assert_ok();
  queue.assert_pushed::<RecountViews>();
  queue.assert_pushed_times::<RecountViews>(1);
  queue.assert_pushed_where::<RecountViews>(|job| job.post_id == post.id && job.queue() == "default");
  assert_eq!(Post::find_or_fail(post.id).await?.views, 0);
  drop(queue);

  // Without it, the `sync` connection of the tests runs the job inside `dispatch`.
  app.post(&announce).await.assert_ok();
  assert_eq!(Post::find_or_fail(post.id).await?.views, 70);

  // One attempt of the job by itself.
  app.job(RecountViews { post_id: post.id }).await.assert_succeeded();
  app.job(RecountViews { post_id: 0 }).await.assert_failed();

  Ok(())
}
```

Facts:

- `RecountViews { post_id }.dispatch().await?` queues the job. In tests `QUEUE_CONNECTION=sync` runs it inside
  `dispatch`.
- `queue::fake()` records jobs and runs none. `job.queue()` is `default`.
- `app.job(job).await` runs one attempt: `.assert_succeeded()` or `.assert_failed()`.

### 14.7 A console command and the schedule

```rust
use laravel::console::{Console, command};
use laravel::container::Inject;
use laravel::schedule::{self, Schedule};

use super::models::Tag;
use super::services::Greeter;

/// Greet someone from the command line.
///
/// PHP signature: `probe:greet {name} {--times=1} {--shout}`.
#[command("probe:greet")]
pub async fn greet(
  /// Who to greet.
  name: String,
  /// How many times to greet.
  #[arg(long, default_value_t = 1)]
  times: u8,
  /// Greet in capitals.
  #[arg(long)]
  shout: bool,
  console: &mut Console,
  greeter: Inject<Greeter>,
) -> laravel::Result<()> {
  for _ in 0..times {
    let greeting = greeter.greet(&name);

    // `line` writes to stdout. `success`, `info`, `warn` and `error` write to stderr.
    console.line(if shout { greeting.to_uppercase() } else { greeting });
  }

  console.success(format!("Greeted {name} {times} times."));

  Ok(())
}

/// PHP `routes/console.php`. Each `#[schedule::tasks]` function of the crate adds to the one schedule.
#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
  schedule.command("probe:greet Scheduler --times=2").daily_at("03:00");
  schedule.call(prune_tags).hourly();
}

/// A scheduled callback is a named function, so a test can call it.
pub async fn prune_tags() -> laravel::Result<()> {
  Tag::query().doesnt_have(Tag::posts).delete().await?;

  Ok(())
}
```

```rust
#[laravel::test]
async fn a_console_command_with_an_argument_and_options(app: Application) {
  app
    .command("probe:greet Rima --times=2 --shout")
    .await
    .assert_successful()
    .assert_output_contains("MARHABA, RIMA!")
    .assert_error_output_contains("Greeted Rima 2 times.");
  app
    .command("probe:greet Omar")
    .await
    .assert_successful()
    .assert_output_contains("Marhaba, Omar!")
    .assert_output_missing("MARHABA");

  // A missing argument fails before the command runs.
  app.command("probe:greet").await.assert_failed();
}
```

```rust
#[laravel::test]
async fn scheduled_work(app: Application) -> laravel::Result<()> {
  // Each `#[schedule::tasks]` function adds to the one schedule: the skeleton's entry and the probe's are both there.
  app
    .command("schedule:list")
    .await
    .assert_successful()
    .assert_output_contains("inspire")
    .assert_output_contains("probe:greet Scheduler --times=2");

  // A scheduled callback is a function that the test calls.
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  let kept = create!(Tag { name: "kept" }).await?;
  create!(Tag { name: "orphan" }).await?;
  post.tags().attach(&kept).await?;

  prune_tags().await?;

  let names = Tag::query().pluck(Tag::name).await?;
  assert_eq!(names, ["kept"]);

  Ok(())
}
```

Facts:

- The arguments of the function are the signature: a plain argument is positional, `#[arg(long)]` is an option, a
  `bool` with `#[arg(long)]` is a flag. `console: &mut Console` and `Inject<T>` are not part of the signature.
- `console.line(..)` writes to stdout (`assert_output_contains`). `console.success(..)` writes to stderr
  (`assert_error_output_contains`).
- A missing argument fails the command before it runs.
- Each `#[schedule::tasks]` function adds to the one schedule: the skeleton's `inspire` and the probe's entry are
  both in `schedule:list`.
- A scheduled callback is a named function, and a test calls it.

### 14.8 Logging

`tracing::info!(post.id = event.post_id, title = %event.title, "A probe post was published");` in the listener of 14.5
compiles and runs. `%` logs through `Display`, `?` through `Debug`. The output was not asserted.

## 15. Tests

### 15.1 Layout

One test binary for all topics: `tests/probe/main.rs` declares the modules, and Cargo finds it without a `[[test]]`
entry. `#[laravel::test]` works in a nested module. The library is `app` (`[lib] name = "app"` in `Cargo.toml`), so a
test imports `app::probe::..` and `app::models::User`.

One CI round with a warm cache: the check step 3 to 12 seconds, the test step 10 to 18 seconds (the 68 probe tests run
in about one second, the rest is the compiler), the lint step 3 to 5 seconds, the whole run 45 to 80 seconds.

```rust
//! One test binary for every probe topic: `tests/probe/main.rs` declares a module for each topic, and the shared
//! helpers live in `support`. Cargo compiles `tests/<name>/main.rs` as the test binary `<name>`, so a new topic is a
//! new `mod` line here, not a new binary to link.

mod support;

mod auth;
mod database;
mod helpers;
mod http_core;
mod inertia;
mod services;
mod validation;
```

```rust
//! Helpers shared by the test modules. A helper that no module uses fails `clippy -D warnings` with `dead_code`, so
//! keep this file to what the tests call.

use app::models::User;
use app::probe::auth::issue_token;
use app::probe::models::{Author, Post};
use laravel::model::create;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;

/// A user with the default role.
pub async fn user() -> laravel::Result<User> {
  User::factory().create().await
}

/// A user with a role, through a factory override.
pub async fn user_with_role(role: &str) -> laravel::Result<User> {
  create!(User::factory() { role }).await
}

/// A user and a Sanctum-format bearer token for it.
pub async fn user_with_token() -> laravel::Result<(User, String)> {
  let user = user().await?;
  let (_, bearer) = issue_token(&user, "probe", None).await?;

  Ok((user, bearer))
}

pub async fn author(name: &str, slug: &str) -> laravel::Result<Author> {
  create!(Author { name, slug }).await
}

pub async fn post(author: &Author, title: &str, slug: &str) -> laravel::Result<Post> {
  create!(Post { author, title, slug }).await
}

/// The status and the body in one string, for assertions on the exact wire format.
pub fn wire(response: &TestResponse) -> String {
  format!("{} {}", response.status().as_u16(), response.text())
}

/// The application as production runs it: `APP_DEBUG=false` changes the body of a 500.
pub fn production() -> Application {
  app::testing::configure().with_env("APP_DEBUG", "false").create()
}
```

### 15.2 The forms of a test

```rust
/// A plain unit test: no argument, no application.
#[laravel::test]
fn a_test_without_an_application() {
  assert_eq!("Laravel Is Here!".slug(), "laravel-is-here");
}
```

- `#[laravel::test] fn name()` is a plain test without an application.
- `async fn name(app: Application)` gets a fresh application: its own in-memory database (migrated), cache, session
  store and clock. Write `_app` when the test only needs it to exist.
- The function may return `laravel::Result<()>` and use `?`.
- `#[laravel::test(app = support::production)]` builds the application with a function of the test crate.
- `use laravel::testing::prelude::*;` brings `Application`, `json!`, `StatusCode` and the time spans (`1.hour()`).

### 15.3 Requests and assertions that the probes use

Requests: `app.get(uri)`, `app.post(uri)`, `app.put(uri)`, `app.patch(uri)`, `app.delete(uri)`,
`app.request(laravel::http::Method::HEAD, uri)`, then `.json(value)`, `.form([(key, value)])`, `.body("..")`,
`.header(name, value)`, `.token(bearer)`, `.acting_as(&user)`, `.with_ip([203, 0, 113, 7])`, `.from(uri)`,
`.with_cookies_from(&response)`, `.with_session(json!({..}))`, `.follow_redirects()`,
`.attach(name, Attachment::fake_image("a.png", 64, 48))`, `.attach(name, Attachment::from_data("text", "a.txt"))`,
and `.await`.

Status: `assert_ok`, `assert_created`, `assert_no_content`, `assert_found`, `assert_moved_permanently`,
`assert_not_found`, `assert_forbidden`, `assert_method_not_allowed`, `assert_unprocessable`,
`assert_internal_server_error`, `assert_service_unavailable`, `assert_status(502)`.

Body and headers: `assert_json` (a subset), `assert_exact_json`, `assert_json_path(path, value)`,
`assert_json_path_where(path, |value: String| ..)`, `assert_json_missing_path`, `assert_json_structure`,
`assert_exact_json_structure`, `assert_json_count_at(path, n)`, `assert_json_matches(|json| ..)`, `assert_see`,
`assert_see_html`, `assert_header`, `assert_header_contains`, `assert_header_present`, `assert_header_missing`,
`assert_cookie_present`, `assert_view_is`, `assert_view_has`.

Redirects, validation, session, auth: `assert_redirect_to`, `assert_redirect_back_with_errors(&[..])`,
`assert_redirect_back_without_errors`, `assert_invalid(&[..])`, `assert_valid(&[..])`,
`assert_invalid_messages(&[(field, part of the message)])`, `assert_session_has(key, value)`, `assert_guest`,
`assert_authenticated_as(&user)`.

Reading: `response.json()` (a `serde_json::Value`), `response.text()`, `response.status()`,
`response.header(name)` (an `Option<&str>`). The assertions chain, and each returns the response.

```rust
#[laravel::test]
async fn json_assertions(app: Application) {
  let response = app.get("/api/probe/v1/ping").await;

  response
    .assert_ok()
    .assert_json(json!({ "pong": true }))
    .assert_exact_json(json!({ "pong": true, "version": "v1" }))
    .assert_json_path("version", "v1")
    .assert_json_missing_path("missing")
    .assert_json_structure(json!(["pong", "version"]))
    .assert_json_matches(|json| json.equals("pong", true).has("version"));

  assert_eq!(response.json()["version"], "v1");
  assert_eq!(response.text(), r#"{"pong":true,"version":"v1"}"#);
  assert_eq!(response.status(), StatusCode::OK);
  assert_eq!(response.header("x-probe-group"), Some("v1"));
}
```

### 15.4 The database, the clock, console commands

```rust
/// The assertions on tables and models are methods of the application. A test that only needs the application to
/// exist, for the database behind a model, names the argument `_app`.
#[laravel::test]
async fn database_assertions(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;

  app
    .assert_database_has("probe_posts", json!({ "id": post.id, "slug": "first", "body": null, "votes": 0 }))
    .await;
  app.assert_database_missing("probe_posts", json!({ "slug": "second" })).await;
  app.assert_database_count("probe_posts", 1).await;
  app.assert_database_empty("probe_tags").await;
  app.assert_model_exists(&post).await;

  let tag = create!(Tag { name: "gone" }).await?;
  let copy = tag.clone();
  tag.delete().await?;
  app.assert_model_missing(&copy).await;

  Ok(())
}
```

```rust
#[laravel::test]
async fn the_clock_is_the_applications(app: Application) -> laravel::Result<()> {
  let start: Timestamp = "2026-12-01T12:00:00Z".parse()?;
  app.travel_to(start);
  assert_eq!(laravel::now().timestamp(), start);

  // After a jump the clock stands still.
  app.travel(90.minutes());
  assert_eq!(laravel::now().timestamp().to_string(), "2026-12-01T13:30:00Z");
  assert_eq!(laravel::time::today().to_string(), "2026-12-01");

  // Models stamp themselves with the same clock.
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  assert_eq!(post.created_at.map(|at| at.to_string()), Some("2026-12-01T13:30:00Z".to_owned()));
  assert_eq!(Post::query().filter(Post::created_at.is_past()).count().await?, 0);

  app.travel(1.day());
  assert_eq!(Post::query().filter(Post::created_at.is_past()).count().await?, 1);

  app.travel_back();
  assert!(laravel::now().timestamp() > start);

  Ok(())
}
```

```rust
#[laravel::test]
async fn timestamps_keep_whole_seconds(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T12:00:00.987654321Z".parse::<Timestamp>()?);
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;

  // The model truncates before it writes, so the value in hand equals the stored value.
  assert_eq!(post.created_at.map(|at| at.to_string()), Some("2026-12-01T12:00:00Z".to_owned()));
  assert_eq!(Post::find_or_fail(post.id).await?.created_at, post.created_at);
  app
    // SQLite keeps a timestamp as RFC 3339 text with an offset. MySQL keeps a DATETIME, `2026-12-01 12:00:00`.
    .assert_database_has("probe_posts", json!({ "id": post.id, "created_at": "2026-12-01T12:00:00+00:00" }))
    .await;

  Ok(())
}
```

```rust
#[laravel::test]
async fn a_console_command_runs_in_a_test(app: Application) {
  app.command("inspire").await.assert_successful();
  app
    .command("route:list --path=api/probe/v1/items")
    .await
    .assert_successful()
    .assert_output_contains("items/{id}");
  app.command("no:such-command").await.assert_failed();
}
```

Facts:

- `app.assert_database_has(table, json!({..}))` takes a `bool` column as `false`, `null` for NULL, and a timestamp as
  the text that SQLite stores (`2026-12-01T12:00:00+00:00`).
- `app.travel_to(timestamp)` sets the clock and stops it. `app.travel(90.minutes())` moves it. `app.travel_back()`
  returns to the real time. `app.freeze_second()` stops it at the current second.
- `laravel::now()` is the application's clock. `laravel::now().timestamp()` is a `Timestamp`, and
  `laravel::time::today()` is a `Date`. Model timestamps and cache lifetimes follow the same clock.
- `app.command("name args")` runs a command of the application or of the framework (`route:list`, `schedule:list`).

### 15.5 Fakes

| Fake | Section |
|---|---|
| `client::fake()` | 14.3 |
| `storage::fake("public")?` | 14.4 |
| `event::fake()` | 14.5 |
| `queue::fake()` | 14.6 |
| `Attachment::fake_image(..)` | 10.8 |


## 16. Does not exist or does not work in 0.1.3

How each line was found: **compile** is a compiler error in CI, **run** is a failing or surprising test in CI,
**docs** is the framework docs or source, with nothing in them for the feature.

| PHP feature or first attempt | What happened | Do this |
|---|---|---|
| `Route::get(..)->name('x')`, `route('x')` | docs: routes have no names | `route!(handler, params)?`, `redirect!(handler, params)` (sections 2 and 5) |
| One handler on two URIs, used as a `redirect!`, `route!` or `Redirect::intended` target | run: 500, "`dashboard` handles more than one route (..): give each its own handler" | a second handler function for the second URI (`api_dashboard` in 12.6) |
| `user: Option<Authenticated<User>>` | compile: E0277 "this function can't handle requests" | `auth: Auth<User>` and `auth.user().await?` |
| An argument that is not an extractor, or `Valid<T>` before another argument | compile: the same E0277 (its notes name the body rule and the extractor rule) | the body argument is last. The docs name `#[laravel::routing::debug_handler]` for a clearer error: UNVERIFIED |
| `#[laravel::input]` without an authorization | compile: E0277 "`StoreItem` doesn't say who may submit it" | one of the four forms of 10.3 |
| `SoftDeletes`, `withTrashed()`, `restore()`, `trashed()` | docs: models have none. `soft_deletes()` makes the column only | `deleted_at` by hand and a `not_trashed()` condition (11.4) |
| `$appends`, accessors, `JsonResource` | docs: models have no computed fields | a wrapper with `#[serde(flatten)]` (11.3), `Paginator::map` (11.10) |
| `Gate::define('ability', ..)` | docs: no gates | a policy method that takes the user only (12.3) |
| Laravel Sanctum, `auth:sanctum`, `createToken()` | docs: no token guard | `TokenGuard` and `issue_token` (12.4) |
| `auth()->user()` as "maybe a user" on a stateless API route | run: `Auth<User>` answers 500 for a guest | the optional middleware of 12.5, or a session on the group (12.6) |
| `Authenticated<User>` on an API route without a guard | run: 500, also with a valid token | `Authenticate::via::<TokenGuard>()` on the group |
| `lang/ar/validation.php`, `'attributes' => [..]`, messages by locale | docs: English messages only, no translation layer | `.message("..")`, `label = ".."`, `invalid = ".."` on each field (10.6) |
| 422 for a bad query parameter | run: `Query<T>` falls back without a word, or answers 400 | `strict_query` (10.7) |
| JSON for a 405 on an API path | run: an HTML page unless the client asks for JSON | the responder of 6.4 |
| `$request->input('key')`, `$request->all()`, `$request->only([..])` | docs: no untyped input | a typed struct with `Valid<T>`, `Query<T>` or `request.validate()` |
| `Cache::forever()`, `Cache::rememberForever()` | docs: the cache crate has no such function | a long lifetime |
| `down()` in a migration, `migrate:rollback` | docs: migrations are forward only | a new migration |
| `foreignId('x')->constrained('table')` | docs: `constrained()` takes no argument | `.references("table")` (11.1) |
| `let settings = laravel::config().section::<T>();` | compile: E0716, the temporary is dropped | `let config = laravel::config();` first (14.1) |
| `use laravel::http::Middleware;` next to a `#[middleware]` function that calls `.handle(..)` | compile under clippy: `unused_imports` | no import (12.5) |
| A file database for the tests (`refresh_database` with numbered files) | run: "the SQLite database is locked by another connection's write" in 4 or 5 tests of each run | `DATABASE_URL=sqlite::memory:` (section 1) |
| `needless_question_mark`, `useless_vec` | compile under clippy `-D warnings` | `return option.or_abort(404)`, an array in place of `vec![..]` that is only read |
| `assert_eq!(wire(&response), "..")` for a 5xx in a test | run: the body has debug keys | `#[laravel::test(app = support::production)]` (6.3) |
| `"pivot"` in the JSON of a many-to-many relation | run: the key is `join` | a response struct when a client reads `pivot` (17) |

## 17. Wire differences from Laravel PHP

The Rust column is observed in CI. The PHP column is the stock behavior of Laravel, from memory. It was not run here:
compare with one real response of the PHP app before a client depends on it.

| Topic | PHP | Rust 0.1.3 |
|---|---|---|
| Timestamp (`created_at`, a `Timestamp` field) | `2026-12-01T10:20:30.000000Z` | `2026-12-01T10:20:30Z` |
| `DateTime` field (`laravel::time::civil`) | the same as a timestamp | `2026-02-01T09:30:00`, no zone |
| `Date` field | `2026-01-31T00:00:00.000000Z`, or `2026-01-31` with a `date:Y-m-d` cast | `2026-01-31` |
| `decimal:2` | `"12.50"` | a string too. SQLite gave `"12.5"`. `with_scale(2)` gives `12.50` |
| Many-to-many pivot | `pivot` | `join` |
| Key order of a model | attribute order, then appends, then relations | field order, then the loaded relations and counts |
| Non-ASCII text and `/` in JSON | `\u0627..` and `\/` unless the app set flags | as they are (UTF-8, no escapes) |
| Unknown API route | `404 {"message":"The route api/x could not be found."}` | `404 {"message":"Not Found"}` |
| Route model binding finds no row | `404 {"message":"No query results for model [App\\Models\\Post] 5"}` | `404 {"message":"Not Found"}` |
| `findOrFail` finds no row | the same as above | ``404 {"message":"No query results for model `Post` with the key `5`."}`` |
| Guest on a guarded API route | `401 {"message":"Unauthenticated."}` | the same |
| Policy denial | `403 {"message":"This action is unauthorized."}` | the same |
| Wrong method | `405 {"message":"The GET method is not supported for route ..."}` | HTML, or `{"message":"Method Not Allowed"}` (6.4) |
| Validation failure | `422 {"message":"..","errors":{..}}` | the same shape and the same English texts (10.2) |
| Order of `errors` | the order of the rules array | fields with rules in struct order, then fields without rules |
| `distinct` on a list | the error key is each duplicate item (`tags.0`) | the error key is the list (`tags`) |
| `date_format` | `Y-m-d` in the rule and in the message | `%Y-%m-%d` in both |
| `boolean` | `true`, `false`, `1`, `0`, `"1"`, `"0"` | those and `"true"`, `"false"`, `"on"`, `"off"`, `"yes"`, `"no"` |
| A body that is not valid JSON | read as an empty input, then 422 | `400 {"message":"Invalid JSON body: .."}` |
| A bad query parameter | 422 from `$request->validate()` | fallback, or 400 (10.7) |
| Rate limit | `429 {"message":"Too Many Attempts."}` | the same (section 8) |
| A 500 in production | `{"message":"Server Error"}` | the same |
| `redirect('/path')` | absolute `Location` | `Redirect::to` sends the path as given (section 5) |
| Page of a paginator | the keys of 11.10 | the same keys in the same order |
| Inertia validation errors | `errors` prop, first message of each field | the same (13.4) |
| Inertia flash | whatever `share` puts in the props | `inertia::flash` is a top-level `flash` field. `share` can still put a prop (13.4) |
| Wrong login | redirect back, or 422 on `email` | the same, message "These credentials do not match our records." |

## 18. Not verified

Nothing in this list was compiled or run by the probes. Read the framework docs for it, and mark the code
`TODO(port)`.

- **MySQL.** Settled in section 19: the MySQL branch of the posts migration and `statement()`, `enumeration` as a
  native ENUM, an unsigned big integer above the `i64` range, `SUM` and `AVG`, `contains` and its case rule,
  `json_contains`, a JSON list in a TEXT column, the stored form of a timestamp, the scale of a `Decimal`, `upsert`.
- **Sanctum rows of the PHP app** read by `TokenGuard`, and a group that takes a token or a session.
- **Production URLs.** The absolute URLs of redirects and pages were `http://localhost/..` in tests.
- Statements marked UNVERIFIED above: no marked login page gives 401, `inertia::lazy` evaluation, the page file check
  of `.component(..)`, an enum field under `strict_query`, a custom rule and blank values, hooks and events under
  `db::query!`, `upsert` and a bulk `update!`, timestamps under the table builder, `debug_handler`.
- **Not probed at all:** the cookie API, head and SEO metadata, mail, notifications, broadcasting, social login,
  password reset, email verification, a rate limit by user or by a named limiter, cursor pagination, `group_by` and
  `having`, `upsert`, `update_or_create`, chunked reads, the `Updated` and `Deleted` events and the other hooks,
  queue workers other than `sync`, a schedule entry that runs at its time, the log output, `disk.url(..)` and S3
  disks, signed URLs, images, Redis, search, feature flags, localization of anything.

## 19. MySQL 8.4

CI runs every test twice: on SQLite in memory, then on MySQL 8.4 (`TEST_DATABASE_URL`, server charset `utf8mb4`,
collation `utf8mb4_unicode_ci`, as production). `app::testing::on_mysql()` says which run it is. Every value below is
an assertion of `tests/probe/mysql.rs`, `tests/probe/database.rs`, `tests/probe/helpers.rs` or `tests/support/`, green
on both. The table is `probe_measures` (`database/migrations/9999_01_01_000008_probe_measures.rs`), the model is
`Measure` in `src/probe/measures.rs`.

A test that asserts a value which differs writes both:

```rust
let price = if app::testing::on_mysql() { "12.50" } else { "12.5" };
```

### 19.1 What differs

| Topic | SQLite | MySQL 8.4 |
|---|---|---|
| `Decimal` read from a `decimal(10, 7)` column, written as `36.2` | `36.2` | `36.2000000`: the scale of the column |
| `Decimal` written as `12.555` into `decimal(12, 2)` | `12.555`: no rounding | `12.56`: MySQL rounds half up |
| The model that `create!` returns | holds the stored value | holds the stored value (`12.56`) |
| JSON of a `Decimal` field without a helper | `"12.5"` | `"12.50"` |
| `.sum::<Decimal>(Measure::price)` of 12.50 and 25.00 | `37.5` | `37.50` |
| `.sum::<f64>(..)` of a DECIMAL column, `scalar::<f64>()` of a DECIMAL column or of `SUM(decimal)` | reads | error: "Rust type `f64` (as SQL type `DOUBLE`) is not compatible with SQL type `DECIMAL`" |
| `db::query!("SELECT AVG(votes) ..").scalar::<f64>()`, also `ROUND(AVG(..), 1)` | `2.5` | the same error: `AVG` of integers is a DECIMAL |
| `db::query!("SELECT AVG(votes) ..").scalar::<Decimal>()` | `2.5` | `2.5000` |
| `timestamp("x")` and `timestamps()` in a migration | TEXT | `datetime`, not `timestamp` |
| Stored text of a `Timestamp` | `2026-12-01T10:20:30+00:00` | `2026-12-01 10:20:30` |
| `assert_database_has(.., json!({ "created_at": .. }))` | the RFC 3339 text above | `2026-12-01 10:20:30` |
| `scalar::<String>()` of a DATE or DATETIME column | the stored text | error: `String` is not compatible with `DATE` or `DATETIME`. Read a `Date`, `DateTime` or `Timestamp`, or `CAST(x AS CHAR)` |
| A JSON column (`table.json`) | keeps the text: key order and `{"a":1}` | sorts the keys at every depth, shorter keys first, then by bytes, and stores `{"a": 1}` with spaces. `{"zeta":1,"b":2,"alpha":3,"name":4}` reads back as `b`, `name`, `zeta`, `alpha` |
| `Model::name.eq("damascus")` against `DAMASCUS` | no match | match: `=` ignores case |
| `eq("دمشق")` against `دِمَشق` (with diacritics) | no match | match: `=` ignores the diacritics |
| `eq("DAMASCUS ")` against `DAMASCUS` | no match | match: `=` ignores trailing spaces |
| `contains("homs e")` against `Homs é` | no match | match: LIKE ignores accents |
| `order_by(name)` of Arabic text with and without diacritics | byte order | the collation order, which skips diacritics |
| `enumeration("kind", [..])` | TEXT with a CHECK constraint | `enum('bus','micro')` |
| A value outside the enum, through raw SQL | error "CHECK constraint failed: kind" | error "Data truncated for column 'kind'" |
| `big_integer("big").unsigned()` set to 18446744073709551615 | stored as a REAL: no integer type reads it | stored. An `i64` field fails ("number too large to fit in target type"), `scalar::<u64>()` reads it |
| The same column set to -1 | stored | error "Out of range value" |
| `db::table(..).upsert(rows, ["code"], ["name", "votes"])` with one old and one new row | returns 2 | returns 3: MySQL counts an updated row twice |
| `uuid("id")` | TEXT | `char(36)` |
| `boolean(..)`, `id()`, `foreign_id(..)`, `small_integer(..)`, `double(..)`, `text(..)` | | `tinyint(1)`, `bigint unsigned`, `bigint unsigned`, `smallint`, `double`, `text` |

### 19.2 What is the same on both

- `.sum::<i64>(column)` of an integer column, `.sum::<Decimal>(column)` of it, `.max::<i32>(column)`,
  `.avg(column)` (an `Option<f64>`, also for a DECIMAL column), `.sum::<f64>(column)` of a DOUBLE column, and `None`
  for no rows. On a model query `sum`, `max` and `min` need their type: `Measure::query().sum::<i64>(Measure::votes)`.
  Without it and without a typed `let`, the compiler answers E0282.
- Raw SQL: `SUM(int)`, `COUNT(*)` and `SUM(a > b)` into `i64`, `SUM(double)` into `f64`. `SUM(int)` into `f64` fails
  on both: SQLite says the type is INTEGER.
- `Post::labels.json_contains("north")` on a JSON column, and `Measure::tags.json_contains("حلب")` on a TEXT column
  that holds a JSON list. A field `Option<db::Json<Vec<String>>>` reads and writes a TEXT column, and the stored
  text is `["north","حلب"]` on both.
- `contains`, `starts_with` and `like` ignore the case of ASCII letters: `contains("damascus")` matches `DAMASCUS`.
  `contains("%")` and `contains("_")` match only the text that has the character.
- LIKE does not skip Arabic diacritics: `contains("دمشق")` does not match `دِمَشق`. Neither `=` nor LIKE folds the
  hamza: `احمد` does not match `أحمد`. Search code must fold both, as `ArabicSearch` does.
- Every `Timestamp` field is cut to whole seconds before the write, also one that the code sets with
  `laravel::now()`. A `Date` is stored as `2026-01-31`, a `DateTime` as `2026-02-01 09:30:00`.
- Raw SQL reads a date column into its own type: `scalar::<Timestamp>()`, `scalar::<DateTime>()`, `scalar::<Date>()`.
- An enum field reads back, and the largest `i64` reads into an `i64` field of an unsigned column.
- The table builder writes no timestamps: the row that the upsert made has `created_at` NULL. The row that was there
  keeps its key.
- `tx.query("ALTER TABLE probe_posts ADD FULLTEXT ..").statement()` in the MySQL branch of a migration runs: the
  index is in `information_schema.statistics` with the type FULLTEXT.

### 19.3 The MySQL session

The framework opens each connection with `@@time_zone` `+00:00` and this `@@sql_mode`:
`PIPES_AS_CONCAT,IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION`.
Laravel PHP did not set `PIPES_AS_CONCAT` or `IGNORE_SPACE`: in raw SQL `a || b` now joins text on MySQL, as on
SQLite, and is not a logical OR. `@@collation_connection` is `utf8mb4_0900_ai_ci`, and the columns have
`utf8mb4_unicode_ci` from the server default.

### 19.4 Rules for a port that passes on both

- A PHP `float` cast on a DECIMAL column is a `Decimal` field with `eloquent::float`. Never an `f64` field, and never
  `scalar::<f64>()` or `sum::<f64>()` over a DECIMAL, an `AVG` or a `ROUND`: read a `Decimal` and call `.to_f64()`,
  or use the builder's `.avg(..)`.
- Do not assert the text of a `Decimal` or the key order of a JSON column without a branch on `on_mysql()`. Compare
  a `Decimal` by value (`==` ignores the scale) and JSON by value.
- PHP code that sorted or compared text in SQL saw the MySQL collation in production and the SQLite rules in tests.
  The Rust tests now see both. A test that passed on SQLite because `=` was exact can fail on MySQL.
- Do not assert the number that `upsert` returns.

### 19.5 The body as a map

`request.parse::<serde_json::Map<String, serde_json::Value>>()` compiles and is PHP `$request->all()` for the body
(`raw_body` in `src/probe/measures.rs`, test `the_whole_body_as_a_map`):

```rust
pub async fn raw_body(request: Request) -> laravel::Result<Json<Map<String, Value>>> {
  let all: Map<String, Value> = request.parse()?;

  Ok(Json(all))
}
```

| Request | Map |
|---|---|
| JSON `{"a":1,"b":{"c":[1,2,"x"]},"d":"text","e":null,"f":true,"g":1.5,"h":""}` | `{"a":1,"b":{"c":[1,2,"x"]},"d":"text","e":null,"f":true,"g":1.5,"h":null}` |
| Form `a=1&b[c]=x&tags[]=p&tags[]=q&empty=&d=نص` | `{"a":"1","b":{"c":"x"},"tags":["p","q"],"empty":null,"d":"نص"}` |

A JSON body keeps its types and its key order. A form gives strings, and bracket keys make maps and lists. An empty
string is `null` in both, as PHP's `ConvertEmptyStringsToNull` made it. The query string and uploaded files are not
in the map.
