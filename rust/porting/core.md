# Appendix: core

Routing, handlers, middleware, requests, responses, errors, URLs, rate limits, the service container, providers, configuration and localization. Read `PORTING.md` first. Section 2 fixes the names that other units call. Use them exactly.

Citations: `docs/` is the docs folder of the `laravel-rust-0.1.3` crate. `fw/` is `laravel-rust-0.1.3/src/`. `http/` is `laravel-rust-http-0.1.3/src/`. `core/` is `laravel-rust-core-0.1.3/src/`. `cache/` is `laravel-rust-cache-0.1.3/src/`. `rmacros/` is `laravel-rust-macros-0.1.3/src/`. `axum/` is `axum-0.8.9/src/`. Facts about Laravel PHP and Symfony are from `vendor/`. In table cells `\|` stands for `|`.

## 1. What the app uses (measured in `routes/`, `app/`, `bootstrap/app.php`)

| PHP idiom | Count | Evidence |
|---|---|---|
| `Route::get`, `post`, `put`, `patch`, `delete`, and `->name(..)` | 228, 109, 29, 16, 42, and 315 | `routes/api.php:54` |
| `Route::middleware(..)` and `Route::prefix(..)` groups | 37 and 26 | `routes/api.php:71` |
| `->whereNumber`, `->whereUuid`, `->where(regex)` with `->whereIn`, `->where('x', '.*')`, `->defaults(..)` | 63, 43, 38, 5, 18 | `routes/api.php:141`, `routes/admin.php:88` |
| `Route::redirect(.., 301)`, `->withoutMiddleware('web')`, closure routes | 12, 5, 33 (15 only render a component) | `routes/web.php:208`, `:68`, `:112` |
| `'throttle:N,M'`, the same with a prefix, named limiters | 52, 7, 8 names | `routes/api.php:55`, `app/Providers/AppServiceProvider.php:104` |
| `Envelope::make`, `Envelope::paginated`, `CachedJson::*`, `response()->json` | 180, 11, 36, 94 | `app/Http/Responses/Envelope.php` |
| `redirect(..)`, `back()`, `response()->noContent()`, `response()->file`, `response($text, ..)` | 24, 1, 5, 2, 9 | `app/Http/Controllers/SitemapController.php:28` |
| `abort`, `abort_if`, `abort_unless`, `throw XActionException::factory()` (10 classes) | 34, 16, 1, 156 | `app/Http/Controllers/TransitStudioController.php:30` |
| `app(X::class)`, and controllers and services with a constructor | 401, 54 and 67 | `app/Http/Controllers/PromiseController.php:25` |
| `config('a.b')` | 140: `seo` 41, `services` 37, `filesystems` 33, `app` 9, `mcp` 6, others 14 | `app/Http/Middleware/SecurityHeaders.php:90` |
| `$request->header`, `ip`, `cookie`, `route`, `is`, `path`, `method` | 10, 12, 3, 6, 10, 8, 4 | `app/Http/Middleware/AuditAdminWrites.php:60` |
| `Route::view`, `Route::fallback`, `Route::resource`, route model binding, signed URLs, downloads, streams, `__()`, `trans()` | 0 | Not ported |

NO EQUIVALENT in Laravel Rust 0.1.3, each with a row below: route names, regex constraints, route defaults, text after a parameter in a segment, middleware aliases and the priority list, named limiters, a renderer for a base exception class, container autowiring, a per-request container instance, `config('a.b')` by string, `lang/` files, `URL::forceScheme`.

## 2. Shared contract (same names everywhere)

| Item | Shape | Replaces |
|---|---|---|
| Route file | `pub fn routes(route: &mut Router)` in `rust/src/routes/<name>.rs`. `web.rs` also has `pub fn stateless(route: &mut Router)`. Only `channels.rs` differs: it takes `channel: &mut Channels` (`services.md` 7.2) | `routes/<name>.php` |
| `require __DIR__.'/x.php';` | `x::routes(route);` at the same place in the parent function. The file gets the same prefix and group | `routes/api.php:414` to `421`, `routes/web.php:529` |
| Handler | `pub async fn` in `handlers::<module>`, the PHP method name in snake_case | A controller method |
| Middleware | `#[middleware] pub async fn handle` in `http/middleware/<file>.rs`. Signature: extracted arguments (`Auth<User>`, `Inject<T>`, `Section<T>`), then `request: Request, next: Next`, then parameters. It returns `Response` or `laravel::Result<Response>`. The macro turns the function into a struct of the same name: `<file>::handle` is a unit-struct value, `<file>::handle(a, b)` builds one with parameters (each `Clone`, owned or `'static`), and `.without_middleware::<<file>::handle>()` excludes it (laravel-rust-http-macros-0.1.3/src/middleware.rs:26, 70 to 84, docs/middleware.md#middleware-parameters). A route names it `<file>::handle` (`auth.md` 5.3) | A middleware class |
| Named limiter | `#[middleware] pub async fn` in `http/middleware/throttle.rs`: `voting`, `promise_voting`, `public_api`, `compass_stats`, `studio_submit`, `places_geocode`, `places_submit`, `mcp` | `RateLimiter::for(..)` |
| `constrain::handle(name, pattern)` | Section 4.2 | `->where(..)` |
| `Envelope` (`http/responses/envelope.rs`) | A struct with `impl IntoResponse`: the trait of `laravel::prelude` (http/http/into_response.rs:52), not the axum trait of the same name. `Envelope::make(data: impl Serialize)` is `{"data": ..}` with status 200. Builder methods: `.status(u16)`, `.included(impl Serialize)`, `.meta(impl Serialize)`. An empty `included` or `meta` is left out. `Envelope::paginated(&page)` is in `queries.md` | `Envelope::make($d, 201, meta: [..])` is `Envelope::make(d).status(201).meta(json!({ .. }))` |
| `cached_json` (`http/responses/cached_json.rs`, a module) | `pub const MAX_AGE: u64 = 300;` `make(request: &Request, payload: impl Serialize, max_age: u64)`, `share(request: &Request, response: Envelope, max_age: u64)`, `revalidate(request: &Request, response: Envelope)`. All return `laravel::Result<Response>`. Plus `pub async fn etag(request: &Request, response: Response, cache_control: &str) -> laravel::Result<Response>` for the hand-written ETag of section 7: it reads the body bytes as the `api_error_shape` snippet of section 8 does, sets `ETag` and `Cache-Control`, and applies the 304 rule. PORT NOTE: PHP changed the response in place. Here the caller returns the result | `CachedJson::make`, `share`, `revalidate`, and `setEtag` plus `isNotModified` in controllers |
| `api_error_shape` | `pub const STATUSES`, `pub fn standard(status: u16) -> (&'static str, &'static str)` (code, sentence), `handle` (section 8) | `ApiErrorShape` |
| `DomainActionException` | The type of `php-to-rust.md` D2. The rows here use option A: fields `kind`, `message`, `context`, `status: u16`. `Display` prints the message | The base class and its 10 subclasses |
| `not_found_page` (`support/errors/not_found_page.rs`) | `respond(response: Response, request: &Request) -> Response`, sync. It holds the PHP `replaces` test and the `render` body, and gives the response back when the test fails (`inertia.md` 10) | `NotFoundPage` |

## 3. Wiring in `rust/src/app.rs` (coordinator file, without the auth lines of `auth.md` section 4)

```rust
.with_routing(|routing, config| {
  routing
    .web(routes::web::routes) // it also calls admin_console, admin_users and admin_civic_pages
    .routes(routes::web::stateless) // the 5 routes that PHP marks withoutMiddleware('web')
    .api(routes::api::routes) // it also calls api_public_civic, api_bootstrap, api_civic_crud and admin
    .api_prefix(&config.section::<AppSettings>().api_prefix) // env API_PREFIX, default "api"
    .channels(routes::channels::routes)
    .health("/up");
  if config.section::<Mcp>().enabled {
    routing.routes(routes::ai::routes); // no group: no session, no CSRF
  }
})
.with_middleware(|middleware, _| {
  middleware.trust_proxies(["127.0.0.1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]);
  middleware.remove::<TrustHosts>(); // D3
  middleware.prepend(redirect_trailing_slash::handle);
  middleware.append((LimitBody::megabytes(64), LimitUploads::megabytes(64), Timeout::after(60.seconds()))); // Dockerfile:48, 41 (D8)
  middleware.append((noindex_api_responses::handle, no_cookies_on_public_cache::handle, api_error_shape::handle));
  // The lines of auth.md section 4 go here. Its `web.append` gets the three entries of inertia.md section 2, in this order:
  middleware.web(|web| {
    web.append((
      auto_login_dev_user::handle,
      end_banned_session::handle,
      security_headers::handle,
      handle_inertia_requests::handle,
      inertia::middleware(HandleInertiaRequests),
    ));
  });
})
.with_errors(|errors, _| {
  // php-to-rust.md D2, option A: one type. Option B needs these two calls for each of the 10 types.
  errors.dont_report::<DomainActionException>();
  errors.render(|error: &DomainActionException, request, _status| {
    if error.status == 404 && !request.expects_json() {
      // An error as the answer makes the framework render that error: the 404 page.
      return Some(laravel::abort_with(404, error.to_string()).into_response());
    }
    Some(Json(json!({ "message": error.to_string() })).with_status(error.status))
  });
  // PHP shouldRenderJsonWhen. An error of an api-group route is JSON already. This covers the errors that no
  // route renders (405, a 413 before the route runs). They are rendered after the global middleware.
  errors.respond(|response, _error, request| {
    let is_api = request.resembles("api") || request.resembles("api/*");
    if !is_api || request.current_route().is_some() {
      return response;
    }
    let (code, message) = api_error_shape::standard(response.status().as_u16());
    Json(json!({ "message": message, "code": code })).with_status(response.status())
  });
  errors.respond(|response, _error, request| not_found_page::respond(response, request)); // inertia.md section 10
})
```

Imports: `laravel::http::middleware::{LimitBody, LimitUploads, Timeout, TrustHosts}`, `laravel::prelude::*`, `serde_json::json`. Sources: fw/foundation/mod.rs:607, 637, 660. http/http/middleware/pipeline.rs:710, 769, 777, 783, 789. http/errors/mod.rs:215, 261, 299, and 364 (an error that a renderer returns is rendered in its place). Not in this block: `\Sentry\Laravel\Integration::handles` is a tracing layer in `with_logging` (`services.md`). `URL::forceScheme` and the three `prependToPriorityList` calls have no line. The scheme comes from the request, so the proxy must be trusted and `APP_URL` must be `https` (docs/urls.md#configuration).

How `/api/v1` is made: `api_prefix` gives `/api` (http/routing/files.rs:78, 85). `v1` is a `route.prefix("/v1")` group in the route files, as in PHP. The middleware test `api/*` as a literal, so `API_PREFIX` must stay `api`.

Where each route file goes. `api_public_civic::routes(route)` is called inside the `/v1` group of `api::routes`. `api_bootstrap`, `api_civic_crud` and `admin` are called at the end of `api::routes`, and they write their own `/v1` and `/v1/admin` prefix and middleware, as the PHP files do. `admin_console`, `admin_users` and `admin_civic_pages` are called at the end of `web::routes`. `ai` has no group and is registered only when `MCP_ENABLED` is true. `channels` goes to `routing.channels` (`services.md`). `console.php` is `rust/src/console/mod.rs`. Deployment: the server listens on `127.0.0.1:8000`, so set `SERVER_HOST=0.0.0.0` in the container, and start it in `rust/` or set `APP_BASE_PATH` (docs/deployment.md#running-the-server).

## 4. Routing

### 4.1 Idioms

| PHP | Rust | Source |
|---|---|---|
| `Route::get('/x', [XController::class, 'index'])` | `route.get("/x", x::index);` The same for `post`, `put`, `patch`, `delete`. `GET` also answers `HEAD` | docs/routing.md#available-router-methods |
| `Route::prefix('v1')->middleware(['a', 'b'])->group(function () { .. })` | `route.prefix("/v1").middleware((a, b)).group(\|route\| { .. });` A tuple holds up to 6 entries and runs in order. Nest groups as PHP does | http/routing/router.rs:309, 338, http/http/middleware/pipeline.rs:650 to 655 |
| `->middleware('x')` on one route | `.middleware(x)` after the route call. It runs after the middleware of the groups | http/routing/router.rs:593 |
| `->name('api.v1.x')` | NO EQUIVALENT. Keep it as a comment on the route line: `// name: api.v1.x`. D2 | docs/routing.md#routes-are-identified-by-their-handlers |
| `->whereNumber('id')`, `->whereUuid('id')` | No call. The handler takes an `i64` or a `laravel::str::Uuid`, and passes `id.to_string()` where the model key is a `String` (`models.md` M1). A value that does not parse is a 404. Rust also parses `+5`, `-5` and a UUID without hyphens, where PHP gave 404 (D9) | http/routing/params.rs:36, http/routing/params_de.rs:236 |
| `->where('slug', '[a-z0-9-]+')`, `->where([..])`, `->whereIn('m', ['a', 'b'])` | `.middleware(constrain::handle("slug", "[a-z0-9-]+"))`, one for each parameter. `whereIn` is the pattern `"a\|b"`. A group `where` goes on the group | 4.2 |
| `->where('any', '.*')` | No call. Write the parameter as `{*any}`. It must be the last segment | docs/routing.md#route-parameters |
| `->defaults('module', 'sites')` | NO EQUIVALENT. Drop it. All 18 equal the prefix of their group, so `DirectorySuggestionAdminController` reads the path segment before `suggestions`: `request.path().split('/').take_while(\|s\| *s != "suggestions").last()`. PORT NOTE | `routes/admin.php:75` to `95` |
| `Route::redirect('/a', '/b', 301)` | `route.permanent_redirect("/a", "/b");` The target may use the parameters: `"/admin/polls?edit-poll={id}"`. It answers every method, as in PHP | http/routing/router.rs:256 |
| `fn () => redirect('/', 301)` on `/syriafy/{any}` | `route.get("/syriafy/{*any}", async \|\| Redirect::to("/").permanent());` | docs/routing.md#basic-routing |
| `function () { return Inertia::render('Games/Index'); }` | `route.inertia("/games", "Games/Index");` | http/inertia/mod.rs:1054 |
| A closure with a body | A private `async fn` in the same route file, named after the URI (`muslim_prayer_city`), registered by name | Section 5 |
| `->withoutMiddleware('web')` | Put the route in `web::stateless`: no session, no cookies, no CSRF, no Inertia | http/routing/files.rs:39 |
| `Route::fallback` (0 in PHP) | Two are needed. In `web.rs`: `route.fallback(fallback).without_middleware::<PreventRequestForgery>();` It replaces the closure of `inertia.md` section 2, because of 4.3. In `api.rs`: `route.fallback(async \|\| laravel::abort(404));` so an unknown `/api` path is a JSON 404 | http/routing/router.rs:298, docs/routing.md#fallback-routes |
| Route model binding (0 uses) | Do not take a model as a handler argument. Keep the PHP lookup by id or slug. The framework form is `{post:slug}` with a `Post` argument, or `request.model("post")` | docs/routing.md#records-in-route-parameters |
| One method on two routes, one with a parameter (`renderEditor`) | One handler that takes `Params<Option<Uuid>>` | http/routing/params_de.rs:150 |
| `Route::view` (0 uses) | `route.view(uri, "name")` exists. Not used | http/view/routes.rs:20 |

### 4.2 `->where()`: one shared middleware (`rust/src/http/middleware/constrain.rs`, no PHP source)

```rust
static PATTERNS: LazyLock<Mutex<HashMap<&'static str, Regex>>> = LazyLock::new(Mutex::default);

/// `->where($name, $pattern)`: a value that does not match the whole pattern is a 404.
#[middleware]
pub async fn handle(request: Request, next: Next, name: &'static str, pattern: &'static str) -> laravel::Result<Response> {
  // A route without the parameter passes, as in PHP: a group `where` also covers routes that do not have it.
  let matches = request.route(name).is_none_or(|value| {
    let mut patterns = PATTERNS.lock().unwrap_or_else(PoisonError::into_inner);
    let regex = patterns
      .entry(pattern)
      .or_insert_with(|| Regex::new(&format!(r"\A(?:{pattern})\z")).expect("valid route pattern"));

    regex.is_match(value)
  });
  laravel::abort_unless(matches, 404)?;

  Ok(next.run(request).await)
}
```

Imports: `std::collections::HashMap`, `std::sync::{LazyLock, Mutex, PoisonError}`, `laravel::http::{Next, Request, Response, middleware}`, `regex::Regex`. Copy the PHP pattern as it is, in a raw string when it has a backslash: `r"[a-z0-9\-]+"`. The 4 group constraints of `routes/admin.php:430` to `548` go on the group. A misspelled parameter name checks nothing, so copy the name from the URI. `request.route(name)` is the decoded value (http/routing/request.rs:66, http/routing/table.rs:780). Differences from PHP: the 404 comes after the middleware of the groups, so a guest on a guarded route gets 401 first. PHP tried the next route when a pattern failed. Section 4.3 lists the routes that used that.

### 4.3 Routes that cannot be registered as PHP writes them

| PHP route | Problem | Port |
|---|---|---|
| `GET /{key}.txt` (`routes/web.php:79`) | A parameter must end its segment (http/routing/router.rs:45, http/routing/pattern.rs:77). `/{key}` would also hide `public/robots.txt`: a route wins over a public file (http/routing/table.rs:687 to 698) | No route. The private `fallback` handler of `web.rs` tests `request.path()` for `/[A-Za-z0-9-]+\.txt` and calls `index_now::key(key).await`, a plain `pub async fn key(key: &str) -> laravel::Result<Response>`. Any other path: `laravel::abort!(404)`. PORT NOTE: the key file now passes the web group |
| `GET /og/r/{type}/{key}.{format}` (`:86`) | The same | `"/og/r/{type}/{file}"` in `web::stateless` with `constrain::handle("type", "[a-z]+")` and `constrain::handle("file", "[A-Za-z0-9_\\-]+\\.(?:png\|jpg)")`. `og_card::show` takes `Params<(String, String)>` and splits `file` at the last `.` |
| `GET /syofficial/images/governorates/{file}.webp` (`:283`) | The same | `"/syofficial/images/governorates/{file}"`. The handler strips `.webp`. Without that suffix it answers as `syofficial_image` does, the route that PHP fell through to |
| `GET /mishwar/{place}` and `GET /mishwar/{governorate}` (`:365`, `:366`) | Two routes of one method that differ only in the name or the pattern of a parameter stop the start (http/routing/table.rs:584) | One route `"/mishwar/{segment}"` to a private `async fn mishwar(Params(segment): Params<String>, request: Request)` in `web.rs`. `[0-9]+(?:-[^/]*)?` calls `place::render_show(segment, request)`, `[a-z-]+` calls `place_hub::governorate(segment)`, else 404. Both are plain `pub async fn` and get stateful services with `laravel::resolve` |

Route order does not matter in Rust: a fixed segment beats a parameter, and a parameter beats `{*rest}` (docs/routing.md#route-parameters). `/users/` reaches the `/users` route (fw/foundation/kernel.rs:316).

## 5. Handlers

| Rule | Detail | Source |
|---|---|---|
| Body arguments | `Request`, `Valid<T>`, `ValidRequest<T>`, `Json<T>` read the body. At most one, and it is the last argument | http/routing/handler.rs:64 |
| Other arguments | `Params<T>`, `Query<T>`, `Auth<User>`, `Authenticated<User>`, `Session`, `Inject<T>`, `Section<T>`, `Inertia`. Any order, before the body argument. At most 16 arguments in all | docs/handlers.md#handler-arguments, http/routing/handler.rs:123 |
| Order to write | Route parameters, query, user or session, services (constructor properties in PHP order, then method parameters), config sections, body | Convention of this port |
| Return type | `laravel::Result<T>` when the body uses `?` or `abort!`. `T` is `Response` when the branches differ (`.into_response()` on each), else `Json<X>`, `Envelope`, `Page`, `Redirect`, `NoContent` | docs/responses.md#status-codes-and-headers |
| `Params` arity | One value for one parameter. A tuple lists ALL parameters of the route in URI order. A wrong count is a 500 at run time, not a compile error. A `#[derive(Deserialize)]` struct may name a subset | http/routing/params_de.rs:59, 121 |
| Parameter types | `int $id` and model keys: `i64`. `string $slug`: `String`. `whereUuid`: `Uuid`. Read the route before you write the signature: `grep -rn "'methodName'" routes/` | http/routing/params_de.rs:236 |
| Constructor property `$this->presenter` | An argument `presenter: Inject<PromisePresenter>` in each handler that uses it, when the class holds state (section 10). A private controller method that used it takes `&PromisePresenter`. A property of a class without state is dropped: `$this->votes->cast(..)` is `promise_vote_service::cast(..)` | docs/container.md#in-handlers |
| Imports | `use laravel::prelude::*;` gives `Request`, `Response`, `Json`, `Query`, `Redirect`, `Params`, `Router`, `Session`, `Inject`, `Authenticated`, `Valid`, `StatusCode`, `IntoResponse`, `OrAbort`, `ToSpan` (for `60.seconds()`), `route!`, `redirect!`. Not in it: `serde_json::{Value, json}`, `serde::Serialize`, `laravel::config::Section`, `laravel::auth::Auth`, `laravel::http::{Created, NoContent, File, Method, Next, header, middleware}` | fw/prelude.rs:32 to 49 |

## 6. Requests

Input (`validate`, `input`, `query`, `boolean`, `has`, `filled`, `file`) is in `validation.md`. The user is in `auth.md` 5.1.

| PHP | Rust | Source |
|---|---|---|
| `$request->header('If-None-Match')`, `$request->userAgent()`, `$request->server('HTTP_CF_IPCOUNTRY')` | `request.header("if-none-match")`, `request.header("user-agent")`, `request.header("cf-ipcountry")`. Each gives `Option<&str>` | http/http/request.rs:530 |
| `$request->bearerToken()`, `$request->cookie('sz_theme')` | `request.bearer_token()` (`Option<&str>`), `request.cookie("sz_theme")` (`Option<String>`) | http/http/request.rs:546, 573 |
| `$request->query('q')` | An argument `Query(q): Query<XQuery>` with a `#[laravel::query]` struct. It may stand at any place (`validation.md` 9) | docs/requests.md#query-string-input |
| `$request->ip()` | `request.ip().to_string()` (`ip()` is an `IpAddr`). It is the client address only behind a trusted proxy | http/http/request.rs:560 |
| `$request->route('id')`, `$request->route()->parameters()` | `request.route("id")` gives `Option<&str>`. `request.route_as::<i64>("id")?`. `request.current_route().map(\|r\| r.params())` | http/routing/request.rs:66, 89, http/routing/table.rs:114 |
| `$request->path()`, `$request->route()->uri()` | `request.path()` and `route.uri()` have a leading slash. PHP has none (`api/v1/x`). `request.path()` can also keep a trailing slash that the client sent (section 9) | http/http/request.rs:421, 429, http/routing/table.rs:79 |
| `$request->is('api/*')`, `$request->is('api')` | `request.resembles("api/*")`, `request.resembles("api")` | http/http/request.rs:524 |
| `$request->method()`, `$request->isMethod('GET')` | `request.method().as_str()`, `*request.method() == Method::GET` | http/http/request.rs:412 |
| `$request->getQueryString()` | `request.uri().query()` gives `Option<&str>` | http/http/request.rs:421 |
| `$request->expectsJson()`, `$request->wantsJson()` | `request.expects_json()`. It is also true for every route of the api group. `request.wants_json()` | http/routing/request.rs:13, http/http/request.rs:606 |
| `$request->getContent()` | `request.content()` gives `Option<&Bytes>` | http/http/request.rs:725 |
| `$request->all()` (2) | `request.parse::<serde_json::Map<String, Value>>()?`: the body fields, without files and without the query. PORT NOTE | http/validation/request.rs:174, http/validation/decoded.rs:1303 |
| `$request->attributes->set(..)`, `SeoMeta::remember(request(), ..)` | NO EQUIVALENT on a handler's `Request`. See `inertia.md` | |
| `request()` in a service or a route closure (15) | NO EQUIVALENT. Add a `request: &Request` parameter. PORT NOTE | |
| `validate()` plus a header or the IP | `input: ValidRequest<T>`, then `input.request().ip()` | http/validation/mod.rs:3134 |

## 7. Responses

| PHP | Rust | Source |
|---|---|---|
| `response()->json($a)` | `Json(a)`: a `#[derive(Serialize)]` struct with the fields in the PHP key order, or `json!({ .. })` | http/http/json.rs:56 |
| `response()->json($a, 403)` | `Json(a).with_status(403)` (a `Response`) | http/http/into_response.rs:78 |
| `response()->json($a, 403, ['WWW-Authenticate' => $v])`, `->header('ETag', $e)` | `.with_header("www-authenticate", v)`, `.with_headers([("etag", e.as_str()), ("cache-control", c)])`. It takes an array, so every value has one type: write `.as_str()` on a `String`. Write the names in lower case. A header replaces one of the same name | http/http/into_response.rs:111, 122 |
| `Envelope::make(..)`, `CachedJson::..` | Section 2 | |
| `Envelope::make($d)->header('Cache-Control', 'public, max-age=300')` (7, `WeatherController.php:62`) | `Envelope::make(d).with_header("cache-control", "max-age=300, public")`. The trait method gives a `Response`, so the handler returns `laravel::Result<Response>` | http/http/into_response.rs:111 |
| `$response->setEtag(sha1($response->getContent())); $response->isNotModified($request);` outside `CachedJson` (`PollController.php:249`, `PlaceController.php:201`, `HotelController.php:24`) | `cached_json::etag(&request, Json(geo).into_response(), "max-age=60, public").await`. Pass the `Cache-Control` value that PHP built, sorted as the next row says. `setPrivate()` alone is `.with_header("cache-control", "private")` | Section 2 |
| `response()->noContent()` | `NoContent` | http/http/success.rs:44 |
| `response($xml, 200)->header('Content-Type', 'application/xml; charset=UTF-8')` | `xml.with_header("content-type", "application/xml; charset=UTF-8")`. A `String` alone is `text/plain; charset=utf-8` | docs/responses.md#strings-and-json |
| `response('draining', 503)`, `response('', 304)->header(..)` | `"draining".with_status(503)`, `StatusCode::NOT_MODIFIED.with_headers([..])` | http/http/into_response.rs:78, 165 |
| `response()->file($path, $headers)` | `File::new(path).with_headers([..])` with `use laravel::http::File;`. A missing file is a 404. A relative path starts at the base path | http/http/file.rs:45, 48 |
| `redirect('/x')`, `redirect($url, 301)` | `Redirect::to("/x")`, `Redirect::to(url).permanent()`. The `Location` is what you pass: a path stays relative. PHP sent an absolute URL (D9) | http/http/redirect.rs:35, 141 |
| `back()->with('success', $m)` | `Redirect::back().with("success", m)`. Flash needs a session. Inertia flash is in `inertia.md` | http/session/redirect.rs:14, http/http/redirect.rs:77 |
| `redirect()->intended(..)`, `->withCookie(..)` | `auth.md` 5.2 | |
| `Cache-Control` values | Write the directives sorted by name, as Symfony sends them: `'public, max-age=300'` goes out as `max-age=300, public` (`tests/Feature/PrayerTest.php:213`), `'private, no-cache'` as `no-cache, private` | `vendor/symfony/http-foundation/HeaderBag.php:259` |
| `CachedJson::share` headers | `ETag: "<sha1 hex of the body bytes>"` (40 digits, `tests/Feature/PublicApiCachingTest.php:36`) and `Cache-Control: max-age=N, public, s-maxage=N`. `revalidate`: `no-cache, private`. A `GET` or `HEAD` whose `If-None-Match` lists the tag (with or without `W/`) or `*` gets 304 with no body and no `Content-Type` | `vendor/symfony/http-foundation/Response.php:1051`, `:1118` |
| Downloads, streams, SSE (0 uses) | `Download::new`, `Streamed::channel`, `EventStream` exist. Not used | docs/responses.md#streamed-responses |

Do not use the `CacheHeaders` middleware for these endpoints: its tag is 32 hex digits of SHA-256 and its directive order differs (http/http/middleware/cache.rs:218).

## 8. Errors

| PHP | Rust | Source |
|---|---|---|
| `abort(404);` | `laravel::abort!(404);` It returns from the function, which returns `laravel::Result<_>` | core/error.rs:655 |
| `abort(403, 'msg')`, `abort(400, 'Unknown dev role: '.$role)`, `abort(422, $problem)` | `laravel::abort!(403, "msg");` `laravel::abort!(400, "Unknown dev role: {role}");` `laravel::abort!(422, problem);` A literal is a format string: write `{{` for a brace | core/error.rs:659 to 672 |
| `abort_if($x === null, 404);`, `abort_unless($ok, 404);` | `laravel::abort_if(x.is_none(), 404)?;` `laravel::abort_unless(ok, 404)?;` They take no message | core/error.rs:738, 765 |
| `$x = find(..) ?? abort(404);` | `let x = find(..).await?.or_abort(404)?;` | core/error.rs:875 |
| `abort()` in a private method or a trait method | The function returns `laravel::Result<T>` and the caller adds `?` | |
| `throw GovtCvActionException::notFound()` | `return Err(govt_cv_action_exception::not_found("المسؤول").into());` (`php-to-rust.md` D2). The type has no `Status` derive. The renderer of section 3 gives the status. Without it the error is a 500 | http/errors/mod.rs:352 |
| `$exceptions->dontReport`, `->render`, `->respond`, `shouldRenderJsonWhen` | Section 3 | docs/errors.md#customizing-the-error-handler |
| `throw new NotFoundHttpException('m')`, `new HttpException(403, 'm')`, `new ConflictHttpException('m')` (15, `DirectorySuggestionService.php`, `PlaceEditSuggestionService.php`) | `laravel::abort!(404, "m");` `laravel::abort!(403, "m");` `laravel::abort!(409, "m");` Inside a closure that returns `laravel::Result<_>` (a transaction), the same. A 4xx shows the message, a 5xx hides it | core/error.rs:655, 716 |
| `catch (HttpExceptionInterface $e)` (`$e->getStatusCode()`, `$e->getMessage()`) | `Err(e) if e.status() != StatusCode::INTERNAL_SERVER_ERROR =>` then `e.status().as_u16()` and `e.to_string()`. It also catches error types that derive a status. `TODO(port)` when the `try` block can raise one | core/error.rs:201 |
| `report($e)` | `laravel::report(error)` | core/error.rs:926 |
| `catch (UpstreamUnavailable) { return response()->json([..], 502); }` | `Err(e) if e.is::<UpstreamUnavailable>() => return Ok(Json(json!({ .. })).with_status(502)),` | core/error.rs:227 |
| `ValidationException::withMessages` | `validation.md` section 7 | |

JSON bodies on `/api`. The PHP column is the wire body, after `ApiErrorShape`. The Rust column is the framework body before `api_error_shape::handle`, which adds `code` and writes the PHP sentence when the message is empty or is the plain status reason.

| Case | PHP wire body | Laravel Rust 0.1.3 body | Source |
|---|---|---|---|
| 404 `abort(404)` | `{"message":"Not found.","code":"not_found"}` | `{"message":"Not Found"}` | core/error.rs:789 |
| 404 `findOrFail` | The same | ``{"message":"No query results for model `Place` with the key `5`."}`` | laravel-rust-database-0.1.3/src/model/mod.rs:356 |
| 404 unknown path | The same | An HTML page. With the api fallback of 4.1: `{"message":"Not Found"}` | http/routing/table.rs:680 |
| A status with a message: `abort(404, $m)`, a domain refusal | `{"message":"<m>","code":"not_found"}`, the code of the status | `{"message":"<m>"}` | http/errors/mod.rs:433 |
| 403 `abort(403)` | `{"message":"Forbidden.","code":"forbidden"}` | `{"message":"Forbidden"}` | |
| 401 | `{"message":"Unauthenticated.","code":"unauthenticated"}` | `{"message":"Unauthenticated."}` | http/auth/middleware.rs:47 |
| 405 | `{"message":"Method not allowed.","code":"method_not_allowed"}` | HTML, or `{"message":"Method Not Allowed"}` for `Accept: application/json`. No route renders it, so the first `errors.respond` of section 3 writes the PHP body. The `Allow` header is kept | http/routing/table.rs:702, http/errors/boundary.rs:103 |
| 419 | `{"message":"CSRF token mismatch.","code":"session_expired"}` | `{"message":"CSRF token mismatch."}` | http/session/forgery.rs:152 |
| 422 validation | `{"message":"<first> (and 2 more errors)","code":"validation_failed","errors":{"f":["m"]}}` | The same without `code`. The message texts are in `validation.md`. A `Query<T>` failure is a 400 (`validation.md` 9.1) | http/validation/invalid_input.rs:139, 166 |
| 429 `throttle:60,1` | `{"message":"Too Many Attempts.","code":"too_many_requests"}` with `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` | The same message and the same four headers | cache/rate_limit.rs:133, 155 |
| 429 named limiter | `{"message":"<Arabic>","code":"too_many_requests"}` | Section 9 | |
| 500 | `{"message":"Server Error","code":"server_error"}` | `{"message":"Server Error"}`. With `APP_DEBUG` it adds `error`, `file`, `line`, `causes` (PHP adds `exception`, `file`, `line`, `trace`) | http/errors/mod.rs:428 to 450 |

Outside `/api` (JSON requests to web routes) there is no `code`, and `abort(404)` is `{"message":""}` in PHP and `{"message":"Not Found"}` in Rust. The web client words every non-Arabic message itself (D9). HTML error pages and the `Errors/NotFound` page are in `inertia.md`.

The two parts of `api_error_shape.rs` that differ from the PHP file (imports `laravel::axum::{body::Body, http}`, `laravel::http::header`, `serde_json::{Map, Value}`):

```rust
// In `handle`, after `next.run(request).await` and the early return. A body is a stream: read it, then build the response again.
let (mut parts, body) = response.into_http().into_parts();
let bytes = laravel::axum::body::to_bytes(body, usize::MAX).await?;
let fields = match serde_json::from_slice::<Value>(&bytes) {
  Ok(Value::Object(fields)) => fields,
  Ok(Value::Array(items)) if items.is_empty() => Map::new(),
  _ => return Ok(Response::from_http(http::Response::from_parts(parts, Body::from(bytes)))),
};
// `message` and `code` are read from `fields` as in PHP. Then, in the PHP key order:
let mut shaped = Map::new();
shaped.insert("message".to_owned(), Value::String(message));
shaped.insert("code".to_owned(), Value::String(code));
shaped.extend(fields.into_iter().filter(|(key, _)| key != "message" && key != "code"));
parts.headers.remove(header::CONTENT_LENGTH); // the body has a new length
let body = Body::from(serde_json::to_vec(&shaped)?);

Ok(Response::from_http(http::Response::from_parts(parts, body)))

fn says_nothing(message: &str, status: u16) -> bool {
  // PORT NOTE: PHP wrote "" for `abort(404)`. Laravel Rust writes the status reason ("Not Found"), which says as
  // little. A 500 is left alone: both frameworks write "Server Error". Rust also writes "No query results." for a query.
  message.is_empty()
    || (status != 500 && message == laravel::abort(status).to_string())
    || (status == 404 && (message.starts_with("No query results") || message.starts_with("The route ")))
    || (status == 405 && message.contains("method is not supported for route"))
}
```

`$response instanceof JsonResponse` is `content-type` starts with `application/json`. Test the path with `request.resembles(..)` before `next.run(request)`. Sources: `pub use axum` (fw/lib.rs:140), `Response::from_http`, `into_http` (http/http/response.rs:38, 44), `abort(404).to_string()` is `Not Found` (core/error.rs:694, 789).

## 9. Middleware and rate limits

Each file of `app/Http/Middleware` is `<file>::handle`. Read what you need from the request before `next.run(request)`: it takes the request.

| PHP file | Where | Port plan |
|---|---|---|
| `AgentTokensAccess` | route, alias `agent_tokens` | `auth: Auth<User>` first. Three JSON 403 answers. `sanctum::current_access_token()` (`auth.md` 6) |
| `ApiErrorShape` | global, last | Section 8 |
| `AuditAdminWrites` | admin group | Before `next.run`: method, path, `current_route()` uri and params, IP, user agent, the user, the token, and the input (`request.load_input().await?` on a `mut request`, then `request.parse::<Map<String, Value>>()?`). After: write the row for a 2xx or a 403. Log a failed write with `tracing::warn!`. `TODO(port)`: the file summary (the map has no files) and the route name (D2) |
| `AutoLoginDevUser`, `EndBannedSession` | web, api | `auth.md` 5.2 and section 11 |
| `FirstPartyAdminTransport` | admin group | Two JSON 403 answers. After: `response.with_header("cache-control", "no-store, private")` |
| `HandleInertiaRequests` | web, last | `inertia.md`. It also sets `Cache-Control: no-store, private` and `Vary: X-Inertia` on an Inertia visit |
| `ModuleCapabilityGuard` | 16 aliases | `auth.md` 5.3 and D5 |
| `NoCookiesOnPublicCache` | global | After: on an api path, when `Cache-Control` has `public` and has no `private` and no `no-store`: `response.headers_mut().remove(header::SET_COOKIE)` |
| `NoindexApiResponses` | global | After: on an api path, when there is no `x-robots-tag` and the content type contains `json`: `response.with_header("x-robots-tag", "noindex")` |
| `RedirectTrailingSlash` | global, first | `GET` or `HEAD`, and `request.path()` ends with `/` and is not `/`: `Redirect::to(target).permanent()` with the query kept. `request.path()` keeps the slash that the client sent (axum/routing/path_router.rs:378, http/http/request.rs:421), while routing does not see it. UNVERIFIED at run time: the test unit must check that `GET /about/` is a 301 (D7). `isStaticPublicDirectory`: keep the `is_dir` test with `tokio::fs::metadata`. `TODO(port)`: no route matcher exists for `Route::getRoutes()->match()` |
| `RequireApiToken` | `routes/ai.php` | `mcp.md`. The deny answer: `Json(json!({ "message": m, "error": m })).with_status(403).with_header("www-authenticate", "Bearer realm=\"mcp\"")` |
| `ResolveApiUser` | route, alias `api_user` | `auth.md` section 7 |
| `SecurityHeaders` | web | Before: the nonce (`inertia.md`). After: set each header only when `!response.headers().contains_key(..)`. CSP and `Permissions-Policy` only for `text/html`. `Content-Language` is the constant `ar`. Config: section 11 |
| `SuperAdmin` | route, alias `superadmin` | `auth: Auth<User>`. `Json(json!({ "message": "Unauthorized" })).with_status(403)` |

`bootstrap/app.php`: `encryptCookies`, `statefulApi`, `validateCsrfTokens`, `web(append)`, `api(prepend, append)` are in `auth.md` section 4. `trustProxies`, `prepend`, `append` are in section 3 here. `alias([..])` has no line: `'superadmin'` is `super_admin::handle` in the route file. Framework defaults that PHP did not have: `TrustHosts` (D3), and `SecurityHeaders`, which adds `X-Frame-Options` and `X-Content-Type-Options` to every response (http/defaults.rs:16). `TrimStrings`, `ConvertEmptyStringsToNull`, `_method` spoofing and CORS are defaults in both.

| PHP limiter | Rust | Source |
|---|---|---|
| `'throttle:60,1'`, `'throttle:20,60'`, `'throttle:20,1,account-update'` | `Throttle::per_minute(60)`, `Throttle::per(20, 60.minutes())`, `Throttle::per_minute(20).bucket("account-update")` with `use laravel::http::middleware::Throttle;` | http/http/middleware/throttle.rs:84, 117, 152 |
| `'throttle:public-api'` and the other 7 names | `throttle::public_api` (section 2). Each one sets `.bucket("<the PHP name>")`: the PHP counter key includes the limiter name, so a named limiter never shares a counter with a plain `throttle:60,1` | `app/Providers/AppServiceProvider.php:104` to `189` |
| `Limit::perMinute(10)->by($request->ip())` (`voting`, `public-api`) | `Throttle::per_minute(10).bucket("voting").by(request.ip().to_string())`. Keep the `by`: without it a signed-in user is counted by id, not by IP | http/http/middleware/throttle.rs:168, 183 |
| `$request->user() ? perMinute(60)->by('user:'.$id) : perMinute(30)->by('ip:'.$ip)` | `if request.authenticated().await? { Throttle::per_minute(60) } else { Throttle::per_minute(30) }` and no `by`: a `Throttle` counts a user by id and a guest by IP | http/auth/request.rs:46, http/auth/mod.rs:640 |
| `[Limit::perMinute(5)->by(..), Limit::perDay(100)->by(..)]`, `Limit::perMinutes(10, 5)` | `Throttle::per_minute(5).and(Limit::per_day(100))` with `use laravel::rate_limit::Limit;`. `Throttle::per(5, 10.minutes())` | http/http/middleware/throttle.rs:124 |
| `->response($this->throttled('..'))` | `throttled(throttle.bucket("promise-voting").handle(request, next).await, "..")` with the helper below | cache/rate_limit.rs:155 |

```rust
/// A limiter's 429 answer, produced in one place.
fn throttled(result: laravel::Result<Response>, message: &str) -> laravel::Result<Response> {
  match result {
    Err(error) if error.is::<TooManyAttempts>() => {
      let mut response = Json(json!({ "message": message })).with_status(429);
      if let Some(limited) = error.downcast_ref::<TooManyAttempts>() {
        response.headers_mut().extend(limited.headers());
      }

      Ok(response)
    }
    other => other,
  }
}
```

`TooManyAttempts::headers` is `#[doc(hidden)]` in 0.1.3 (cache/rate_limit.rs:155). It is fine while the version is pinned. A limiter is `#[middleware] pub async fn promise_voting(request: Request, next: Next) -> laravel::Result<Response>`. Imports: `laravel::http::{Middleware, Next, middleware}` (`Middleware` gives `.handle`), `laravel::rate_limit::{Limit, TooManyAttempts}` (docs/rate-limiting.md#choosing-a-limit-for-each-request). `mcp` keys by `sanctum::current_access_token()` first. Do not take `Auth<User>` in a limiter: `/mcp/public` has no session, and that argument is a 500 there (http/auth/guard.rs:355). Differences from PHP (D5): the limit is a token bucket, so 60 a minute is a burst of 60 and then one a second. PHP kept one counter for each client over all `throttle:N,M` routes without a prefix. Rust keeps one for each distinct limit, or for each bucket.

## 10. Service container and providers

The class rule of `PORTING.md` decides. "Holds state" means: the PHP class has a constructor with at least one parameter, or a non-static property. Look at the class file, not at the caller (D1).

| PHP class | Rust | How a caller gets it |
|---|---|---|
| Only static methods and constants (58 of the 253 classes in `app/Services` and `app/Support`) | A module (`php-to-rust.md` 12) | `x::m(..)` |
| Instance methods, no state (127, for example `QuranBookmarks`, `PromiseRules`, `GovAppPolicy`) | A module of free functions. `$this->m()` is `m()` | `x::m(..)`. The caller drops the injected property or parameter |
| Holds state (68, for example `PromisePresenter`, `TransitCities`) | `#[singleton] pub struct X { #[inject] dep: Arc<Dep>, .. }` with `use laravel::container::singleton;`. One `#[inject]` field for each constructor parameter that is itself a struct. No field for a module. A unit struct when no field is left. A field without `#[inject]` starts from `Default::default()`. A constructor that only stores config takes an `#[inject] x: Section<X>` field. A constructor with a body (`HalaSyriaService`, `SitemapWriter`, `ImageSitemapWriter`) is a `#[singleton] async fn` on a plain struct, which takes `Section<..>` and `Inject<..>` arguments and returns `laravel::Result<X>`. Any other return type is a compile error (rmacros/service.rs:74, 94). A property that changes later (`GovernorateIconService::$resolved`) is a `Mutex` field. PORT NOTE: it now lives for the process, not for one object | An argument `x: Inject<X>` in a handler, middleware, job or command. Elsewhere `laravel::resolve::<X>().await?` |
| A class without state that a Pest test replaces in the container (`SafeRemoteImageFetcher`, `SquareWebpImageService`, `PromisePreview`: `tests/Feature/Agent/DirectoryToolsTest.php:279`, `tests/Feature/Seo/RecordPreviewsTest.php:203`) | A `#[singleton]` unit struct, so that the test can swap it (`testing.md` 9) | `Inject<X>`, or `laravel::resolve::<X>().await?` |
| An interface bound to a class (`CardRenderer` to `NodeCardRenderer`, swapped in `tests/Feature/Seo/RecordCardEndpointTest.php:54`) | A trait, and `#[singleton(as = dyn CardRenderer)]` on the struct. An async method needs the `async-trait` crate. The other two interfaces (`PreviewResolver`, `CardSource`) are never injected: `inertia.md` 6 | `Inject<dyn CardRenderer>` (docs/container.md#trait-contracts) |
| A value built with `new` or a static factory (9 of the 68, for example `Actor`, `Preview`, `SitemapUrl`) | A plain struct. Not registered | |
| `app(X::class)->m()` (401) | By the rows above: `x::m(..)` or `laravel::resolve::<X>().await?.m(..)` | core/container/mod.rs:234 |
| `app()->instance(AgentContext::class, ..)` for one request | NO EQUIVALENT. A singleton is shared by all requests. Use `laravel::context::add_hidden` with a serializable id, or `request.extensions_mut()` in a middleware. `mcp.md` owns `AgentContext` | docs/context.md#hidden-values, http/http/request.rs:702 |

Sources: rmacros/service.rs:123, 161 (unit structs, `#[inject]` fields, `Default` for the other fields), core/container/mod.rs:141, 147 and core/config/section.rs:90 (an `#[inject]` field is an `Inject<T>`, an `Arc<T>` or a `Section<T>`), `laravel-rust-0.1.3/tests/container_discovery.rs:66` (a usage example), docs/container.md#service-functions. A service that depends on itself through other services fails at the first resolve.

| `AppServiceProvider`, `ApiDocumentationServiceProvider` | Port |
|---|---|
| `register`: `singleton(AgentAuthorizer::class)`, `bind(AgentContext::class, ..)`, `bind(CardRenderer::class, ..)`, `bind(CollectorRegistry::class, ..)` | `mcp.md` for the first two. The trait row above. The registry is dropped (`services.md`, metrics) |
| `boot`: `View::composer`, `Sanctum::authenticateAccessTokensUsing`, model `saved`, `deleted`, `observe` | `inertia.md`, `auth.md` 5.4, `models.md` and `services.md` |
| `boot`: `URL::forceScheme('https')`, 8 `RateLimiter::for(..)` and `throttled()` | No line (section 3). `http/middleware/throttle.rs` (section 9) |
| `ApiDocumentationServiceProvider` | `mcp.md`. It does nothing in production |

The app needs no `ServiceProvider` type: `src/app.rs` has the same hooks, and they run after every package (docs/lifecycle.md#focus-on-service-providers). Code that must run once at startup goes in `.booted(..)` (fw/foundation/mod.rs:592). The app has none.

## 11. Configuration

One section struct for each app config file, in `rust/src/config/<file>.rs`, with `#[derive(Clone, Section)]` and `use laravel::config::Section;`. A nested key joins with `_`: `config('seo.cards.node')` is the field `cards_node`.

| PHP | Rust | Source |
|---|---|---|
| `config('seo.base_url')` in a handler or a middleware | An argument `seo: Section<Seo>`, then `seo.base_url` | core/config/section.rs:45 |
| The same in any other code | `let config = laravel::config();` then `config.section::<Seo>().base_url`. Bind the `Arc` first: `&laravel::config().section::<Seo>().base_url` in one `let` borrows a temporary and does not compile when the value is used later | core/config/mod.rs:167, 414 |
| `config('app.env') === 'production'`, `app()->environment('local', 'testing')` | `config.app.env.is_production()`, `matches!(config.app.env, Environment::Local \| Environment::Testing)` with `use laravel::config::app::Environment;` | core/config/app.rs:97, 132 |
| `config('app.name')`, `app.url`, `app.key`, `session.cookie`, `session.driver` | `config.app.name`, `config.app.url`, `config.app.key` (an `Option<String>`, `php-to-rust.md` 11), `config.session.cookie`, `config.session.driver` (an enum: `matches!(.., Driver::Database)` with `use laravel::config::session::Driver;`) | core/config/app.rs:17, core/config/session.rs:20 |
| `env('X', 'd')` in a config file | `#[env("X", default = "d")] pub x: String`. `Option<String>` when there is no default. `#[env("A", "B")]` reads the first one that is set. `#[env("X", separator = ",")]` for a `Vec<String>` | core/config/mod.rs:119 to 126 |
| A constant value in a config file | `#[section(default = ..)] pub site_name: String` | core/config/mod.rs:129 |
| `public_path('x')`, `storage_path('x')`, `resource_path('x')` | `config.app.public_path("x")`, `.storage_path("x")`, `.resource_path("x")`. The base is `rust/` (`php-to-rust.md` D5) | core/config/app.rs:63 to 77 |

| PHP file | Section type | Fields (env variable, default) |
|---|---|---|
| `config/app.php` (app keys only) | `config::app::AppSettings` | `superadmin_email` (`SUPERADMIN_EMAIL`), `timezone` (`APP_TIMEZONE`, `UTC`), `locale` (`APP_LOCALE`, `ar`), `api_prefix` (`API_PREFIX`, `api`), `auto_login_dev` (`AUTO_LOGIN_DEV`, `auth.md`) |
| `config/seo.php` | `config::seo::Seo` | `base_url` (`SEO_BASE_URL`), `site_name`, `alternate_name`, `same_as`, `default_title`, `default_description`, `twitter_site` (`SEO_TWITTER_SITE`), `cards_node` (`OG_NODE_BINARY`), `cards_timeout` (`OG_RENDER_TIMEOUT`), `cards_image_hosts` (`OG_IMAGE_HOSTS`), `indexnow_enabled` (`INDEXNOW_ENABLED`), `indexnow_key` (`INDEXNOW_KEY`), `indexnow_endpoint` |
| `config/security.php`, `config/places.php` | `config::security::Security`, `config::places::Places` | `csp_enforce` (`CSP_ENFORCE`), `csp_report_only` (`CSP_REPORT_ONLY`, `true`), `csp_report_uri` (`CSP_REPORT_URI`). `min_governorate_places` (`MISHWAR_HUB_MIN_GOVERNORATE_PLACES`, 3), `min_category_places` (`MISHWAR_HUB_MIN_CATEGORY_PLACES`, 5) |
| `config/mcp.php` | `config::mcp::Mcp` | `enabled` (`MCP_ENABLED`), `rate_limiter`, `audit_enabled` (`MCP_AUDIT_ENABLED`, `true`), `audit_redact`, `tool_search_max_tool_calls`, `tool_search_max_output_bytes` |
| `config/services.php` | `config::services::Services` | One field for each leaf, group and key joined: `google_allowed_client_ids` (`GOOGLE_ALLOWED_CLIENT_IDS`, then `GOOGLE_CLIENT_ID`), `google_places_key`, `openweather_url`, `prayer_url`, `metrics_token`, `x_tierlist_enabled` and so on. The env names and defaults are in the PHP file |
| `config/sanctum.php`, `config/filesystems.php` | `config::sanctum::Sanctum`, `config::filesystems::Media { disk }` and the disks | `auth.md` 5.4, `services.md` 11.1 |
| `config/cors.php` | `#[config::section] fn cors(env: &Env) -> Cors` in `config/cors.rs` | `paths`: `api/*`, `sanctum/csrf-cookie`, `user`, `logout`, `auth/*`. `origins`: `Allowed::only(..)` with `FRONTEND_URL`, plus the two `:3000` origins when `APP_ENV` is not `production`. `credentials: true`. `max_age: Some(0.seconds().into())` (docs/routing.md#cors) |
| `auth`, `cache`, `database`, `logging`, `mail`, `queue`, `reverb`, `scout`, `session`, `broadcasting`, `inertia`, `backup` | Framework sections, read from the environment | `services.md`, `auth.md`, `inertia.md` |

A section is built at startup, before the application context exists. A default cannot call `laravel::config()` or an async function. `seo.base_url` takes its default from `resources/data/site.json`: read it with `std::fs` in a `with = fn(&Env) -> Option<String>` function (core/config/mod.rs:125). An env value that does not parse stops the start. An empty value and `null` count as unset (core/config/env.rs:207, 330). The file needs a `pub mod` line in `config/mod.rs`.

## 12. Localization and URLs

The app has no `__()` and no `trans()` call. `lang/ar/validation.php` (447 lines: the rule messages and 250 field names) is used by every `$request->validate`: `validation.md` owns it. `lang/ar/pagination.php` (2 lines) is used by `LengthAwarePaginator::toArray()`: `queries.md` owns it. `app()->getLocale()` (2 uses) is the constant `ar`: write `"ar"` (`SecurityHeaders.php:81`, the root view).

| PHP | Rust | Source |
|---|---|---|
| `url('/mcp/admin')` (9, `app/Http/Controllers/ApiTokenAdminController.php:72`) | `laravel::url::to("/mcp/admin")` gives a `String`: the scheme and host of the request, or `APP_URL` outside a request. An absolute URL comes back as it is, as in PHP (`SiteSetting.php:113`) | http/routing/url.rs:81, laravel-rust-core-0.1.3/src/http/url.rs:5 |
| `route('login')` (1) | `auth.md` 5.6. For a handler: `route!(dashboard::index)?`. It fails for a handler that serves two URIs (http/routing/table.rs:327) | docs/urls.md#urls-for-routes |
| `$request->route()?->named('dev.impersonate')` | `request.route_is(dev::impersonate)` | http/routing/request.rs:49 |

## 13. Gotchas that break silently

1. A body argument that is not last gives the compile error "this function can't handle requests". Add `#[laravel::routing::debug_handler]` to find the argument (docs/handlers.md#when-a-function-cant-handle-requests).
2. `Params<i64>` on a route with two parameters is a 500 at run time (http/routing/params_de.rs:59). Count the parameters of the whole URI, with the prefixes.
3. A route wins over a file in `public/`. In PHP behind Nginx the file won. Do not add a wildcard route over a real public directory.
4. Global middleware run before routing: `request.current_route()` is `None`, there is no session, and `Auth<User>` is a 500 (docs/middleware.md#ordering).
5. An error that no route renders (405, a 413 from `Content-Length`, an unknown path without a fallback) is rendered after the global middleware. A global middleware sees an empty body with the status, not the JSON (core/errors/report.rs:169, fw/foundation/kernel.rs:38).
6. `route.without_middleware::<T>()` removes every middleware of that type that the route has so far, and the copy of the `web` or `api` group. Call it before `.middleware(..)` when you add the same type again (http/routing/router.rs:620).
7. Middleware order is the written order. PHP ran `auth` and `api_user` before `throttle` by priority. Where a group has `throttle` and a route in it adds `api_user` (`routes/api.php:214` to `226`), write on the route `.without_middleware::<Throttle>().middleware((resolve_api_user::handle, Throttle::per_minute(30), throttle::compass_stats))`.
8. Two `Throttle` values with the same numbers share a counter. Do not add a bucket where PHP had no prefix.
9. `serde_json` writes `/` and Arabic as they are. PHP wrote `\/` and `\u0627`. Parsed values are equal, but an ETag or a hash of the bytes differs between the two apps (`php-to-rust.md` 10).
10. Symfony added `Cache-Control: no-cache, private` to every response without the header. Rust sends none (D6).
11. `laravel::abort(404);` as a statement does nothing. Use the macro `laravel::abort!(404);` (core/error.rs:57).
12. An error type without a status is a 500 and is reported. `?` compiles either way.
13. A `Section`, a `#[singleton]`, a `#[middleware]` or a route file in a module that no `mod` line declares does not exist, without a warning (docs/structure.md#adding-your-own-modules).
14. A `#[middleware]` function is not a function after expansion: it is a struct. Do not call `x::handle(request, next)` from other code. To run a framework middleware inside yours, call `Middleware::handle` on a value, as section 9 does with `Throttle`.
15. `route.permanent_redirect` and `route.fallback` answer every method. A `Section` field of type `bool` reads `off` and `no` as `false`. PHP `(bool) env(..)` read them as `true`.

## 14. Decisions for the coordinator

| Id | Decision | Options |
|---|---|---|
| D1 | Which classes are container services | (a) The state rule of section 10, as `PORTING.md` and `auth.md` 5.5 say, recommended. (b) Every injected class is a `#[singleton]` struct. `services.md` (`Inject<XApiClient>`, `Inject<IndexNow>`) and the `validation.md` example (`Inject<RadioUsage>`) follow (b) for classes without state. Make the appendices agree. Two more conflicts: `inertia.md` 6 gives `CardRenderer` no trait and makes `PromisePreview` a module behind an enum, but a test replaces each of them (section 10). `services.md` writes `Inject<CardRenderer>` |
| D2 | Route names (315) | They are stored in `admin_audit_events.action`, they filter the OpenAPI spec, and `ModuleCapabilityRoutesTest` reads them. (a) Keep `// name:` comments and generate a `(method, uri)` to name table for those three users, recommended. (b) Store `METHOD uri` and drop the names |
| D3 | `TrustHosts` | PHP never checked the host. (a) Remove it, as section 3 does. (b) `middleware.trust_hosts([..])` with the public hosts and the host that the `/healthcheck` probe sends. In production the default answers 400 to a probe by IP (docs/middleware.md#trusting-hosts) |
| D4 | `->where()` | (a) `constrain::handle`, recommended. (b) A check at the top of each handler. Both need the `regex` crate |
| D5 | Throttle behavior | A token bucket, and one counter for each distinct limit. Accept, or write a fixed-window limiter on `cache` by hand |
| D6 | `Cache-Control` | (a) Write sorted directives by hand and send no default header, recommended. (b) One global middleware that adds `no-cache, private` when the header is missing |
| D7 | Trailing slash | The port of `RedirectTrailingSlash` needs `request.path()` to keep the slash. If the CI test fails, redirect in Caddy |
| D8 | Limits | `LimitBody` and `LimitUploads` of 64 MB match `PHP_POST_MAX_SIZE`. PHP also caps one file at 52 MB (`Dockerfile:49`): NO EQUIVALENT, the validation rules cap each file. The Rust default timeout is 30 s with a 503 (http/http/middleware/limits.rs:277). PHP-FPM stops a request at 60 s (`Dockerfile:41`), so section 3 sets `Timeout::after(60.seconds())`. Accept, or keep 30 s |
| D9 | Accepted wire differences | A relative `Location`. `{"message":"Not Found"}` in place of `{"message":""}` on web JSON errors. Arabic and `/` not escaped in JSON. An Inertia visit to an `/api` path gets JSON, where PHP kept the redirect with errors (`bootstrap/app.php:137`). `resources/js` sends no such visit. A typed route parameter also matches `+5`, `-5` and a UUID without hyphens. API responses get `X-Frame-Options` and `X-Content-Type-Options` from the framework default |
| D10 | New files without a PHP source | `http/middleware/throttle.rs`, `http/middleware/constrain.rs`, `config/{app,seo,security,places,mcp,services,filesystems}.rs`. `web.rs` gets `stateless`, `fallback`, `mishwar`. `cached_json.rs` gets `etag` (section 2), which has no PHP method. Each needs a unit |
| D11 | `/healthcheck` | It reads `storage/framework/draining`. The Rust base path is `rust/`. Either `deploy.sh` writes the flag under `rust/storage`, or the handler reads the PHP path |
| D12 | Names in `app.rs` | `auth.md` and this file name a middleware `<file>::handle`. `inertia.md` section 2 writes `auto_login_dev_user` without `::handle`. Use `<file>::handle` everywhere |

## 15. Worked example: `app/Http/Controllers/QuranBookmarkController.php` to `rust/src/http/handlers/quran_bookmark.rs`

Routes: `routes/api.php:134` to `143`, in the `auth:sanctum` group, with `whereNumber` on both parameters. In `api.rs` the last one is `route.delete("/quran-bookmarks/{surah}/{ayah}", quran_bookmark::destroy).middleware(Throttle::per_minute(60)); // name: api.v1.quran-bookmarks.destroy`. Rows used: sections 2 (`Envelope`), 5, 7, 10, `auth.md` 5.1, `validation.md` 2. Formatted with the `PORTING.md` `rustfmt` command.

```rust
use laravel::http::NoContent;
use laravel::prelude::*;
use serde_json::json;

use crate::http::responses::envelope::Envelope;
use crate::models::User;
use crate::services::account::account_rules::QuranBookmarkInput;
use crate::services::account::quran_bookmarks;

// Ayah bookmarks for logged-in users. Mirrors
// PlaceEngagementController::save/unsave/mySaves: updateOrCreate +
// unique(user,surah,ayah), session + CSRF (lives in web.php auth group).
//
// PORT NOTE: `QuranBookmarks` holds no state, so it is the module `quran_bookmarks`. No handler takes it as an argument.
pub async fn index(user: Authenticated<User>) -> laravel::Result<Envelope> {
  let list = quran_bookmarks::list_for(user.id).await?;

  Ok(Envelope::make(list))
}

pub async fn store(user: Authenticated<User>, Valid(validated): Valid<QuranBookmarkInput>) -> laravel::Result<Envelope> {
  let bookmark = quran_bookmarks::save(user.id, &validated).await?;

  Ok(Envelope::make(bookmark).status(201))
}

// PORT NOTE: the route parameters come first and the PHP `Request` argument is gone: nothing reads the body.
pub async fn destroy(Params((surah, ayah)): Params<(i64, i64)>, user: Authenticated<User>) -> laravel::Result<Response> {
  if surah < 1 || surah > 114 || ayah < 1 || ayah > 286 {
    return Ok(Json(json!({ "message": "العنصر غير موجود." })).with_status(404));
  }

  quran_bookmarks::remove(user.id, surah, ayah).await?;

  // No release of the web app reads a body here.
  Ok(NoContent.into_response())
}

// PORT STATUS
//   source:     app/Http/Controllers/QuranBookmarkController.php (45 lines)
//   confidence: medium
//   todos:      0
//   notes:      quran_bookmarks::save takes the validated struct by reference: check it against that unit. Envelope is section 2 of core.md.
```

Checks for the test unit, with a signed-in user: `DELETE /api/v1/quran-bookmarks/x/1` is 404 `{"message":"Not found.","code":"not_found"}`. `DELETE /api/v1/quran-bookmarks/115/1` is 404 with the Arabic message and the same code. A guest gets 401 `{"message":"Unauthenticated.","code":"unauthenticated"}`. `POST` answers 201 with `{"data": {..}}`.
