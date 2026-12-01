# Appendix: Inertia, the root view, SSR, SEO head tags, Blade to MiniJinja

Read `PORTING.md` first. Citations: `docs/<file>.md#anchor` is the `laravel-rust-0.1.3/docs` folder. `http/...` is `laravel-rust-http-0.1.3/src`, `core/...` is `laravel-rust-core-0.1.3/src`, `inertia/...` is `inertia-laravel-rust-0.1.1/src`, `vite/...` is `laravel-vite-rust-0.1.1/src`, `macros/props.rs` is `inertia-laravel-rust-macros-0.1.0/src/props.rs`.

The PHP side runs `inertiajs/inertia-laravel` 3.3.1 with `@inertiajs/react` 2.3. The Rust crate speaks the same page protocol: same `<script data-page="app" type="application/json">` body (`inertia/response.rs:305`, PHP `Directive.php:24`), same `onceProps`, `deferredProps`, `mergeProps`, `sharedProps`, `flash` fields (`inertia/page.rs`).

## 1. What the app uses (grep over `app/` and `routes/`)

| Idiom | Count | Evidence |
|---|---|---|
| `Inertia::render('X', [...])` / `inertia('X', [...])` with a literal array | ~60 | `PromiseController.php:36` |
| `Inertia::render('X')` with no props | ~21 | `routes/web.php:113` |
| render with a payload expression (`$payload`, `$this->x->forHub()`) | ~20 | `GovtCvController.php:35`, `MinistryController.php` |
| distinct page components | 100 | `resources/js/Pages/**` |
| `Inertia::once(...)->as(...)` | 2 | `HandleInertiaRequests.php:56,61` (shared props only) |
| closure prop `fn () => ...` | 1 | `HandleInertiaRequests.php:68` (`seo`, shared) |
| `Inertia::share` | 1 | `Support/Errors/NotFoundPage.php:51` |
| `->toResponse()->setStatusCode(404)` | 1 | `NotFoundPage.php:68` |
| `Inertia::defer`, `optional`, `always`, `merge`, `deepMerge`, `lazy`, `scroll`, `location`, `flash`, `encryptHistory`, `clearHistory`, `withViewData`, `Route::inertia` | 0 | do not port support for these |
| `back()->with('success', ...)` | 1 | `DashboardController.php:91` |
| `ValidationException::withMessages` / `withErrors` | 22 | `SiteNavigationAdminController.php:100`, see `validation.md` |
| Blade views | 2 | `resources/views/app.blade.php`, `components/project-icon.blade.php` |
| string or file responses with a set content type | 9 | `SitemapController.php:28`, `LlmsTxtController.php:15`, `OgCardController.php:62` |

## 2. Wiring in `src/app.rs` (the coordinator writes it; units report what they need)

| PHP | Rust | Source |
|---|---|---|
| `$middleware->web(append: [AutoLoginDevUser, EndBannedSession, SecurityHeaders, HandleInertiaRequests])` (`bootstrap/app.php:40`) | `middleware.web(\|web\| { web.append(auto_login_dev_user).append(end_banned_session).append(security_headers).append(handle_inertia_requests::handle).append(inertia::middleware(HandleInertiaRequests)); });` Middleware run in the order added, outer first. `handle` is the PHP `handle()` override (section 15) | docs/middleware.md#ordering, docs/inertia.md#the-inertia-middleware |
| SecurityHeaders makes the CSP nonce "before HandleInertiaRequests renders" | The CSP middleware calls `laravel::view::use_csp_nonce(&nonce)` before `next.run`. It must sit before the Inertia adapter, so the root view sees the nonce | docs/templates.md#content-security-policy-nonces, http/view/mod.rs:544 |
| `View::composer('app', fn => $view->with('meta', SeoMeta::resolve(request())))` (`AppServiceProvider.php:69`) | Delete. The root view reads `page.props.seo` (section 6) | |
| Laravel head layer (none in PHP) | `.with_head(\|head, _\| { head.defaults(Head::new().exact_title("")); head.errors(Head::new().exact_title("")); })` with `use laravel::head::Head;`. An empty title renders no `<title>`, so the framework adds no tag next to the app's own SEO tags. The `head` prop is still sent, as `[]` | http/head/render.rs:267, http/head/config.rs:78, http/head/mod.rs:412 |
| Config values the root view prints (`seo.site_name`, `seo.twitter_site`, reverb client, GA id, locale, theme facts) | `.with_views(\|views, config\| { views.share("root", RootViewData::load(config)); })` with one `#[derive(Serialize)]` struct (section 5). Read once at boot | docs/views.md#sharing-data-with-all-views, http/view/config.rs:82 |
| 404 page (`bootstrap/app.php:154`) | `.with_errors(\|errors, _\| { errors.respond(\|response, _error, request\| not_found_page::respond(response, request)); })` (section 10) | docs/errors.md#adjusting-every-error-response, http/errors/mod.rs:299 |
| Unmatched URL gets the web stack (PHP fallback) | Last line of `src/routes/web.rs`: `route.fallback(async \|\| laravel::abort(404));`. Without it an unmatched URL skips route middleware and `request.inertia()` is `None` | docs/inertia.md#error-pages |

## 3. Rendering pages

Imports: `use laravel::inertia::{self, Page, props};`. A handler returns `Page` or `laravel::Result<Page>` (docs/inertia.md#rendering-pages, http/inertia/mod.rs:417).

| PHP | Rust | Source |
|---|---|---|
| `return Inertia::render('Promises/Index', ['promises' => $p, 'filters' => $f]);` | `Ok(inertia::render("Promises/Index", props! { promises => p, filters => f }))` | docs/inertia.md#props |
| `inertia('X', [...])` helper | Same as `Inertia::render` | |
| `Inertia::render('Priorities/Index')` | `inertia::render("Priorities/Index", ())` | docs/inertia.md#rendering-pages |
| Route closure `Route::get('/x', fn () => Inertia::render('X'))` (`routes/web.php:113`, 4 sites) | `route.get("/x", async \|\| inertia::render("X", ()));` | docs/responses.md#strings-and-json |
| `Inertia::render('X', $payload)` where `$payload` is an assoc array from a service | `inertia::render("X", payload)` where `payload` is a `#[derive(Serialize)]` struct (fields in PHP key order) or a `serde_json::Value` object. Any `Serialize` that serializes to an object works | inertia/props/mod.rs:167 |
| Prop key `'transitCities'`, `'initialWebsites'`, `'currentRole'` | Write the PHP key verbatim: `transitCities => cards`. `props!` never changes case (`name.unraw().to_string()`). Keys that are not Rust identifiers: `"my-key" => v` | macros/props.rs:121, docs/inertia.md#props |
| A local variable whose name is the key, `'poll' => $poll` | Shorthand `props! { poll }` borrows `poll`. Use it only when the Rust variable name equals the PHP key exactly | docs/inertia.md#props |
| `'key' => $cond ? $x : null` | `key => cond.then_some(x)` (sends `null`). Do NOT use `if cond { key => x, }` inside `props!`: that omits the key | docs/inertia.md#props |
| `->toResponse($request)->setStatusCode(404)` | `.with_status(404)` on the `Page` | http/inertia/mod.rs:194 |
| `$request->user()` in a handler | see `auth.md` | |

Prop helpers. Only `once` and a closure prop exist in this app, both in shared props. The rest are listed so nobody invents them.

| PHP | Rust | Source |
|---|---|---|
| `fn () => expr` as a prop value (resolved after the controller, only when included) | `inertia::lazy(async move \|\| expr)`. The callback is `'static`: move owned values in, never borrow `request` or locals. It may return `laravel::Result<T>` | inertia/props/mod.rs:274, docs/inertia.md#lazy-deferred-and-other-props |
| `Inertia::once(fn () => $v)->as("k:{$key}")` | `inertia::once(async move \|\| v).once_as(format!("k:{key}"))` | inertia/props/mod.rs:338, inertia/props/prop.rs:231 |
| `Inertia::defer(fn)` / `Inertia::optional(fn)` | `inertia::defer(async move \|\| ..)` / `inertia::optional(async move \|\| ..)`. Unused | inertia/props/mod.rs:317,328 |
| `Inertia::always($v)` / `Inertia::merge($v)` | `inertia::always(v)` / `inertia::merge(v)`. Unused | inertia/props/mod.rs:368,427 |
| `Inertia::location($url)` | `inertia::location(url)` returns `laravel::Result<HttpResponse>`. Unused | http/inertia/mod.rs:557 |

## 4. Shared props (`HandleInertiaRequests::share`)

Rust signature: `async fn share(&self, request: &Request) -> laravel::Result<Props>` inside `impl inertia::Middleware for HandleInertiaRequests` (http/inertia/mod.rs:110). It runs before the handler. The framework builds the shared map in this order: `errors` (always), then what `share` returns, then `head` (inertia/response.rs:212-220, http/inertia/mod.rs:782). Page props follow; a page key that equals a shared key replaces its value in place (inertia/props/resolver.rs:72).

| PHP key (order) | PHP value | Rust | Note |
|---|---|---|---|
| `errors` | `...parent::share($request)`: `Inertia::always(resolveValidationErrors)` | Added by the framework. Do not write it | Same shape: first message per field, `{}` when none, bag name key when `X-Inertia-Error-Bag` is sent (inertia/errors.rs:124) |
| `auth` | `['user' => $request->user()?->toAuthPayload()]` | `auth => json!({ "user": auth_user })` with `let user: Option<User> = request.user().await?;` | auth.md row "`$request->user()` where only a `&Request` exists" |
| `client` | `ClientHints::fromRequest($request)` | `client => client_hints::from_request(request)` | sync, eager |
| `dev` | `['enabled', 'roles', 'currentRole']` | `json!` built from locals (no `if` inside `json!`) | key order kept by `preserve_order` |
| `sitePopup` | `Inertia::once(fn)->as("sitePopup:{$popupKey}")` | `inertia::once(async move \|\| popup).once_as(format!("sitePopup:{popup_key}"))` | |
| `siteNavigation` | same, `siteNavigation:{$navKey}` | same | |
| `seo` | `fn () => SeoMeta::resolve($request)` | `inertia::lazy(async move \|\| seo_meta::resolve(&seo_request).await)` with `let seo_request = SeoRequest::from_request(request);` before `props!` | lazy runs after the handler, inside the request context (http/inertia/mod.rs:792 relies on it) |
| (none) | | `head` is added by the framework, value `[]` with section 2's `with_head`. A page or shared prop named `head` fails with a 500. No PHP page uses that key | http/inertia/mod.rs:801 |

## 5. The root view: `app.blade.php` to `rust/resources/views/app.html`

`page.view("app")` gives the template `page` (component, props, url, version), `inertia` (body) and `inertia_head` (head) (http/inertia/mod.rs:936). Every template also has `app_name`, `app_url`, `csrf_token()`, `csp_nonce()`, `vite(..)`, `vite_react_refresh()` (http/view/jinja.rs:145-187). Undefined variables are an error (`SemiStrict`, jinja.rs:127); `x is defined` and `{% if x %}` are safe. Escaping matches Blade `{{ }}` byte for byte (`&#039;` for `'`, core/html.rs:18).

| Blade | MiniJinja | Source |
|---|---|---|
| `{{ $x }}` | `{{ x }}` | docs/templates.md#displaying-data |
| `{!! $x !!}` | `{{ x\|safe }}`, or pass `Html` with `View::with_html` | docs/templates.md#escaping |
| `{{-- c --}}` | `{# c #}`. Keep `<!-- -->` comments as they are: PHP sends them too | docs/templates.md#comments |
| `@json($v)` inside `<script>` | `{{ v\|tojson }}`. Never inside a double-quoted attribute | docs/templates.md#passing-data-to-scripts |
| `@if/@elseif/@else/@endif`, `@unless (x)`, `@isset($x)` | `{% if %}{% elif %}{% else %}{% endif %}`, `{% if not x %}`, `{% if x is defined and x is not none %}` | docs/templates.md#if-statements |
| `$a ?? $b` | `a if a is not none else b` | docs/templates.md#operators |
| `@php ... @endphp` | Move the logic to Rust: global data in `with_views`, per-request data in `root_view` via `with_html`, or read `page.props` | |
| `str_replace('_', '-', app()->getLocale())` | `{{ root.locale\|replace("_", "-") }}` (`root.locale` from `APP_LOCALE`, default `ar`) | |
| `csrf_token()` | `{{ csrf_token() }}` | docs/templates.md#forms-and-csrf |
| `\Sentry\Laravel\Integration::sentryMeta()` | NO EQUIVALENT. Print nothing, keep a `{# PORT NOTE #}`. The browser SDK starts a new trace instead of continuing the server's | docs/logging.md#sentry |
| `$meta[...]` | `meta.title` etc. with `{% set meta = page.props.seo if page.props.seo is defined else none %}` | section 6 |
| `config('app.name', ...)` | `app_name` | docs/templates.md#displaying-data |
| `config('seo.site_name')`, `config('seo.twitter_site')`, `config('services.google_analytics.id')`, reverb client host/port/scheme/key | `root.site_name`, `root.twitter_site`, `root.ga_id`, `root.reverb.host` etc. | section 2 `with_views` |
| `ClientHints::isSyrianIp(request())` | `page.props.client.syrianIp` (the same function fills it, `ClientHints.php:41`). Booleans print `true`/`false` | http/view/jinja.rs:497 |
| `Facts::themes()` and the `$darkThemeIds` filter | Fields of `root.theme` computed in Rust at boot: `key`, `system`, `light_default`, `dark_default`, `cookie`, `font_key`, `font_cookie`, `legacy_settings_key`, `syrian_font`, `other_font`, `dark_ids` | |
| `\Illuminate\Support\Facades\Vite::cspNonce()` | `{{ csp_nonce() }}` (empty string when unset, as PHP) | http/view/jinja.rs:151 |
| `@viteReactRefresh` | `{{ vite_react_refresh() }}` | docs/templates.md#assets-with-vite |
| `@vite($viteEntries)` and the second `@php` block | `{{ vite_tags }}`, built by `root_view` (section 15). Reads `public/build/manifest.json` through the `rust/public` symlink; `vite()` skips a missing entry with a warning | vite/lib.rs:143,236 |
| `@inertiaHead` | `{{ inertia_head }}` (keyed head tags, then the SSR head elements) | http/inertia/mod.rs:878 |
| `@inertia` | `{{ inertia }}` (root id `app`) | inertia/config.rs:52 |
| `<x-project-icon>` component | DECISION NEEDED (D-I5) | |

The head of `rust/resources/views/app.html` (the rest of the file is copied from Blade with the rows above; inline scripts keep their text and use `{{ csp_nonce() }}` and `|tojson`):

```html
<!DOCTYPE html>
<html lang="{{ root.locale|replace("_", "-") }}" dir="rtl" suppressHydrationWarning>
<head>
    <meta charset="utf-8">
    ...text-scale, color-scheme, csrf-token as in Blade...
    {% set meta = page.props.seo if page.props.seo is defined else none %}
    <title inertia>{{ meta.title if meta else app_name }}</title>
    {% if meta %}
    <meta name="description" content="{{ meta.description }}" inertia>
    ...one line per Blade tag, `$meta['x']` becomes `meta.x`...
    {% set twitter_site = meta.twitter_site if meta.twitter_site is not none else root.twitter_site %}
    {% if twitter_site %}<meta name="twitter:site" content="{{ twitter_site }}" inertia>{% endif %}
    {% if meta.json_ld %}<script type="application/ld+json" inertia>{{ meta.json_ld|safe }}</script>{% endif %}
    {% endif %}
    {% if not page.props.client.syrianIp %}...two font preloads...{% endif %}
    <script nonce="{{ csp_nonce() }}">
        window.IS_SYRIAN_IP = {{ page.props.client.syrianIp }};
        ... localStorage.getItem({{ root.theme.key|tojson }}) ... {{ root.theme.dark_ids|tojson }} ...
    </script>
    {{ vite_react_refresh() }}
    {{ vite_tags }}
    {{ inertia_head }}
</head>
<body class="font-sans antialiased">
    {{ inertia }}
    ...bfcache, service worker scripts with nonce="{{ csp_nonce() }}"...
    {% if root.ga_id %}<script nonce="{{ csp_nonce() }}">window.GA_ID = "{{ root.ga_id }}";</script>{% endif %}
</body>
</html>
```

## 6. SEO meta: how it reaches the root view

PHP resolves `SeoMeta::resolve($request)` twice per full load (view composer and shared prop), memoised on `$request->attributes`. Rust resolves it once, in the lazy `seo` shared prop. The root view then prints `page.props.seo`, the same object `<SeoHead>` receives. On a full page load every non-optional prop is resolved before the root view renders (inertia/response.rs:173-178), so `seo` is present. Do not use `laravel::head::merge` or `Head` builders for these tags: the framework stamps `data-inertia` keys, while `<SeoHead>` replaces tags that carry the `inertia` attribute, and its title template is `%s · {app}`.

| PHP | Rust | Source |
|---|---|---|
| `SeoMeta::resolve(Request $request): array` | `pub async fn resolve(request: &SeoRequest) -> laravel::Result<SeoData>`. `SeoData` is `#[derive(Clone, Serialize, Deserialize)]` with fields in PHP key order: `title, og_title, description, r#type, image, image_type, image_width, image_height, url, canonical, robots, twitter_site, json_ld` | `SeoMeta.php:92` |
| `$request` inside a lazy prop | `pub struct SeoRequest { pub path: String, pub query: String }` plus `fn from_request(&Request) -> Self` and `fn query(&self, key: &str) -> Option<String>`. Resolvers use only `path()` and `query()` (7 sites) | `grep '$request->' app/Support/Seo` |
| memo `$request->attributes` (`seo_meta`) and `SeoMeta::override` | `laravel::context::get_hidden::<SeoData>("seo_meta")` / `add_hidden("seo_meta", &meta)`. Request scoped, never logged | docs/context.md#hidden-values, core/context/values.rs:61,92 |
| `SeoMeta::remember($request, $kind, $record)` (14 sites) | DECISION NEEDED (D-I4) | |
| `json_encode(..., UNESCAPED_SLASHES \| UNESCAPED_UNICODE \| HEX_TAG \| HEX_AMP)` for `json_ld` | `php::json_encode(&value, flags)` (php-to-rust.md D1). The template prints it with `\|safe` | `SeoMeta.php:376` |

Port plan for the 43 files in `app/Support/Seo` (targets per `PORTING.md` file placement):

| Files | Rust shape | Notes |
|---|---|---|
| `SeoMeta.php` | module `support::seo::seo_meta` (static methods become functions) | async because resolvers query |
| `Pages.php`, `LlmsTxt.php` | modules; `Pages` reads `resources/data/seo.json` once (`LazyLock`) | needs php-to-rust D5 (data path) |
| `Preview/Preview.php` | `pub struct Preview` with every field; callers name all fields (php-to-rust.md section 12) | `published`/`modified` are `Option<Timestamp>` |
| `Preview/PreviewResolver.php`, `Og/CardSource.php`, `Og/CardRenderer.php` (interfaces) | No `dyn` trait (async fns are not object safe). `Previews` holds `pub enum Resolver { Promise, GovtOfficial, ... }` in the `RESOLVERS` order with `async fn resolve(&self, request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>>`, `fn card_type`, `fallback_card`, `async fn card`, each a `match` that calls the resolver module | PORT NOTE at the enum |
| `Preview/Previews.php` | `resolve` loops the enum; `catch (\Throwable) { report; continue; }` becomes `match .. { Err(e) => { laravel::report(e); continue; } }` | |
| `Preview/DescribesCards.php` (trait), `Preview/Arabic.php` | free functions | |
| 24 `Preview/Resolvers/*Preview.php` | one module each, `resolve` and `card` as free async fns | wave units 4 to 6 in `manifest.tsv` |
| `Og/StaticCards.php`, `Og/RecordCard.php`, `Og/DrawnCard.php`, `Og/StoredCard.php`, `Og/CardRenderFailed.php` | structs; `CardRenderFailed` a `thiserror` error | `public_path('og/..')` is `laravel::config().app.public_path(..)` (core/config/app.rs:69) |
| `Og/CardCache.php`, `Og/TransitLines.php` | storage and cache rows in `services.md` | |
| `Og/CardImages.php`, `Og/NodeCardRenderer.php` | GD `imagecreatefromstring`/`imagejpeg` has NO EQUIVALENT in the framework: crate `image`. `Process::path(base_path())` must point at the repo root (scripts/og), not `rust/` | `services.md` processes |

## 7. SSR

| PHP | Rust | Source |
|---|---|---|
| `INERTIA_SSR_ENABLED` (default `true`, `config/inertia.php:11`) | `INERTIA_SSR` (default `false`). Production `.env` must set `INERTIA_SSR=true` | core/config/inertia.rs:12 |
| `url => http://127.0.0.1:13714` | Same default, POST `{url}/render` | inertia/ssr.rs:79,167 |
| Bundle `bootstrap/ssr/ssr.js` (`docker/s6/inertia-ssr-run`) | The gateway sends nothing unless `{APP_BASE_PATH}/bootstrap/ssr/app.js` exists, so SSR silently stays off. DECISION NEEDED (D-I2) | http/inertia/mod.rs:985, inertia/ssr.rs:159 |
| Dev: Vite hot file, `/__inertia_ssr` proxied by `vite.config.js` | Same URL: `{hot}/__inertia_ssr` from `public/hot` | inertia/ssr.rs:155 |
| Fallback to client rendering when the server is down | Same (returns `None`, logs a warning once) | inertia/ssr.rs:197 |
| `withoutSsr` paths | `HttpGateway::except`. Unused | |
| Production checks the bundle once | Outside debug the bundle and hot file are checked once per process | http/inertia/mod.rs:986 |

## 8. Asset versioning and 409

| PHP | Rust | Source |
|---|---|---|
| `version()`: `hash_file('xxh128', public/build/manifest.json)` | Default: FNV-1a of the same file, 16 hex chars. Different string, same role. DECISION NEEDED (D-I3) if PHP and Rust serve one audience at the same time | vite/lib.rs:315, http/inertia/mod.rs:976 |
| GET Inertia visit with a stale `X-Inertia-Version` returns 409 + `X-Inertia-Location`, session reflashed | Same, automatic | inertia/protocol.rs:16, http/inertia/mod.rs:760 |
| 302 after PUT/PATCH/DELETE becomes 303; empty 200 becomes redirect back; redirect with `#` becomes 409 `X-Inertia-Redirect` | Same, automatic | inertia/protocol.rs:46 |
| `Vary: X-Inertia` | Added by the adapter; `handle` (section 15) still sets it on Inertia visits like PHP | inertia/protocol.rs:110 |

## 9. History encryption

Not used (`encryptHistory`, `clearHistory`: 0 sites). Do not call `encrypt_history` or `configure`.

## 10. Error pages

PHP renders only one error as an Inertia page: `Errors/NotFound` for a GET HTML 404 outside `api/*` and `superadmin*` (`NotFoundPage.php:35`). Every other error gets Laravel's stock HTML page. Rust:

| PHP | Rust | Source |
|---|---|---|
| no generic Inertia error component | Keep `error_page` at its default `None`. Setting it would send every error as an `error` prop to one component, which this app does not have | http/inertia/mod.rs:133 |
| `$exceptions->respond(fn ($response, $e, $request) => NotFoundPage::replaces(..) ? NotFoundPage::render(..) : $response)` | `errors.respond(\|response, _error, request\| not_found_page::respond(response, request))`. The hook is sync and runs inside the handler boundary, so the `Page` it returns still passes through the Inertia adapter and every web middleware | http/errors/mod.rs:299, http/errors/boundary.rs:1 |
| `replaces()`: `404 && isMethod('GET') && !expectsJson() && !is('api/*', 'superadmin*')` | `response.status() == 404 && request.method().as_str() == "GET" && !request.expects_json() && !request.resembles("api/*") && !request.resembles("superadmin*")` | http/http/request.rs:412,524, http/routing/request.rs:13 |
| `Inertia::share(app(HandleInertiaRequests)->share($request))` | Delete with a PORT NOTE: the adapter already shared the props for this request before the handler ran | http/inertia/mod.rs:721 |
| `SecurityHeaders::beginResponse()` / `applyHeaders()` replay | Delete with a PORT NOTE: the response still leaves through the CSP middleware | http/errors/boundary.rs:1 |
| `Inertia::render('Errors/NotFound', [...])->...->setStatusCode(404)` | `let Some(inertia) = request.inertia() else { return response; }; inertia.render("Errors/NotFound", props! { status => 404, path => format!("/{}", request.path().trim_start_matches('/')), transitCities => inertia::lazy(async \|\| transit_city_cards().await) }).with_status(404).into_response()` | http/inertia/mod.rs:309,1034 |
| `transitCityCards()` reads the DB in a try/catch | Must be lazy (the hook cannot await). Inside: `match TransitCities::for_cards().await { Ok(c) => c, Err(e) => { tracing::warn!(error = %e, "404 transit city cards unavailable"); Vec::new() } }` | |
| `SeoMeta::override($request, [...])` | Sync call before `render`; it writes the hidden context value that the lazy `seo` prop reads | section 6 |

Medium confidence: test `GET /no-such-page` asserts 404, component `Errors/NotFound`, and a `Content-Security-Policy-Report-Only` header.

## 11. Redirects, flash data, validation errors

| PHP | Rust | Source |
|---|---|---|
| `back()->with('success', $msg)` (1 site, no page reads it) | `Redirect::back().with("success", msg)`. Session flash, the same as PHP. Do NOT use `inertia::flash`: it adds a `flash` field the PHP page never had | docs/responses.md#redirecting-with-flashed-session-data, http/http/redirect.rs:77 |
| `redirect()->intended('/dashboard')` | `auth.md` | |
| `$request->validate()` failing on an Inertia visit | `Valid<T>` / `request.validate::<T>()` redirects back and fills `errors`. See `validation.md` | docs/inertia.md#validation-errors |
| `throw ValidationException::withMessages(['f' => 'msg'])` | `invalid!(f => "msg")` with `use laravel::validation::invalid;` (see `validation.md` for JSON routes) | docs/inertia.md#validation-errors |
| Errors flashed by validation reach the page | The framework merges the session's `errors` bags into the Inertia `errors` prop | http/inertia/mod.rs:1003 |

## 12. Non-Inertia responses

`IntoResponse::with_header` and `with_headers` exist on every response type and replace a header of the same name (http/http/into_response.rs:111). Import `IntoResponse` and `Response` from `laravel::prelude::*`.

| PHP | Rust | Source |
|---|---|---|
| `response($xml, 200)->header('Content-Type', 'application/xml; charset=UTF-8')->header('Cache-Control', 'public, max-age=3600')` (`SitemapController.php:28`, 2 sites) | `xml.with_headers([("Content-Type", "application/xml; charset=UTF-8"), ("Cache-Control", "public, max-age=3600")])`, return `Response` | docs/responses.md#status-codes-and-headers |
| `response($text, 200)->header('Content-Type', 'text/plain; charset=UTF-8')` (`LlmsTxtController.php:15`, `IndexNowController.php:22`) | same shape with `text/plain; charset=UTF-8` | |
| `response('draining', 503)->header('Content-Type', 'text/plain')` (`routes/web.php:56`) | `"draining".with_status(503).with_header("Content-Type", "text/plain")` | docs/responses.md#status-codes-and-headers |
| `response('', 304)` (`BootstrapController.php:22`) | `StatusCode::NOT_MODIFIED.into_response()` | |
| `response()->file($file, ['Content-Type' => 'image/png', 'Cache-Control' => $cc])` (`OgCardController.php:97`) | `File::new(file).content_type("image/png").with_header("Cache-Control", cc)` with `use laravel::http::File;`. A missing file is a 404 | docs/responses.md#file-responses |
| `public/robots.txt`, `public/manifest.json`, `public/sw.js`, `public/og/*.png` | Served from `rust/public` (symlink) without a route | docs/responses.md#file-responses |
| Routes with `->withoutMiddleware('web')` (sitemap, llms.txt, og cards) | see `core.md`. They must not be in the web group: no session cookie, and `inertia::render` there is a 500 | docs/inertia.md#the-inertia-middleware |
| `htmlspecialchars($v, ENT_XML1 \| ENT_QUOTES, 'UTF-8')` (`SitemapWriter.php:45`, `ImageSitemapWriter.php:118`) | A private `xml_escape`: `&` `&amp;`, `<` `&lt;`, `>` `&gt;`, `"` `&quot;`, `'` `&apos;`. Do not use the template escaper: it writes `&#039;` | core/html.rs:18 |
| `new \SimpleXMLElement($body, LIBXML_NOCDATA \| LIBXML_NONET)` (`FeedService.php:90`, reads RSS/Atom) | NO EQUIVALENT in the framework: crate `roxmltree` (no network access, namespaces via `has_tag_name((ATOM_NS, "entry"))`). Feeds are parsed, never emitted: `FeedController` returns JSON | |

## 13. Gotchas that break silently

1. **Prop callbacks are `'static`.** `inertia::lazy`, `once`, `defer` cannot borrow `request` or locals. Clone or snapshot before `props!` (docs/inertia.md#deferred-props).
2. **`if` inside `props!` drops the key.** PHP `'k' => null` must stay a key with `null`: use an `Option` value (docs/inertia.md#props).
3. **Dots in a top-level prop key nest it.** `"a.b" => v` becomes `{"a":{"b":v}}`, also for keys that come from a serialized struct or `Value` (inertia/props/resolver.rs:75,413). PHP sends a flat key. Check payload maps with dotted keys.
4. **`inertia::render` outside the web group is a 500**, as is `inertia::share`/`flash` (http/inertia/mod.rs:667).
5. **`share` runs before the handler.** Anything the handler changes (the SEO record, an override) must be read in a lazy prop.
6. **The `head` prop is always sent** (`"head":[]`) and listed in `sharedProps`. It is the one wire difference of every Inertia JSON response. Tests that compare a whole props object must allow it (D-I1).
7. **A string response is `text/plain` in Rust, `text/html` in PHP.** Set `Content-Type` wherever PHP relied on the default.
8. **`page.props.x` in the root view must exist on every page.** Use `is defined` for anything optional; `SemiStrict` fails a render on an undefined print.
9. **Paths resolve against `rust/`.** `resource_path`, `public_path` and the SSR bundle use `APP_BASE_PATH`. `resources/js/Pages` and `resources/data` are outside it (D-I2, php-to-rust.md D5).
10. **`assert_inertia().component(..)` checks `resources/js/pages` (lower case) only when it exists**, so page files are not checked here (laravel-rust/src/testing/response.rs:1262). See `testing.md`.
11. **The root view and the Vite manifest are cached at startup outside debug** (docs/inertia.md#the-root-view). Restart after a frontend build.

## 14. Decisions for the coordinator

| Id | Question | Options |
|---|---|---|
| D-I1 | Extra `head` prop on every Inertia page | A: accept (the React 2.3 client ignores it; proposed). B: none in 0.1.3, the prop can only be renamed (`HeadConfig::inertia_prop`) |
| D-I2 | SSR bundle and page files live outside `rust/` | A: symlinks `rust/bootstrap/ssr/app.js -> ../../../bootstrap/ssr/ssr.js` and `rust/resources/js -> ../../resources/js`, like `rust/public` (proposed). B: depend on `inertia-laravel-rust` directly and set `HttpGateway::new().bundle(..)` in `configure` |
| D-I3 | Asset version string | A: override `version()` to return `xxh128(manifest)` hex like PHP, so a split deployment does not force reloads on every hop. B: keep the framework hash (one reload at cutover) |
| D-I4 | `SeoMeta::remember` passes Eloquent models to resolvers | A: store `serde_json::to_value(&record)` in a hidden context value; resolvers read fields from the `Value`. B: store the id and query again (`PERF(port)`). C: derive `Deserialize` on the 8 models involved |
| D-I5 | `components/project-icon.blade.php` has no consumer in this checkout (it served Filament) | A: skip it and list it in `skipped.tsv`. B: port it as a `{% macro %}` plus a `views.minijinja` function `project_icon_body(name)` holding the regex code |
| D-I6 | `sentryMeta()` tags | A: drop. B: add `sentry` and print `sentry-trace`/`baggage` from the current span |

## 15. Worked example: `app/Http/Middleware/HandleInertiaRequests.php` to `rust/src/http/middleware/handle_inertia_requests.rs`

Rows used: section 4 (all keys), 3 (`once_as`, `lazy`), 5 (vite entries), 2 (middleware order), php-to-rust.md D1 and the `xxh128` row. Formatted with the `PORTING.md` rustfmt command. Sibling unit signatures (`SiteSetting::shared`, `client_hints::from_request`, `auto_login_dev_user::*`, `seo_meta::*`, `User::to_auth_payload`) follow `PORTING.md` names and are assumed.

```rust
//! Shared props, the root view and the no-store headers of every Inertia page.

use laravel::http::{Next, middleware};
use laravel::inertia::{self, Props, RootPage, props};
use laravel::prelude::*;
use laravel::view::Html;
use serde_json::{Value, json};

use crate::http::middleware::auto_login_dev_user;
use crate::models::User;
use crate::models::site_setting::SiteSetting;
use crate::support::client_hints;
use crate::support::php;
use crate::support::seo::seo_meta::{self, SeoRequest};

/// Keep in sync with DEFERRED_PAGES in resources/js/Lib/pages.ts.
const DEFERRED_PREFIXES: [&str; 1] = ["Transit/admin"];

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
  // PORT NOTE: PHP `$rootView = 'app'`. The Vite entry list that app.blade.php built in its
  // second @php block is built here, because a template cannot test whether a file exists.
  fn root_view(&self, page: &RootPage<'_>) -> laravel::Result<Html> {
    let vite_entries = vite_entries(&page.page().component);

    page.view("app").with_html("vite_tags", laravel::view::vite(vite_entries)).render()
  }

  // PORT NOTE: the framework adds `errors` first (PHP `...parent::share($request)`) and `head`
  // last. Do not add `errors` here.
  async fn share(&self, request: &Request) -> laravel::Result<Props> {
    let dev_mode = auto_login_dev_user::is_dev_mode();

    // TODO(port): assumes SiteSetting::shared() returns a struct with `popup` and `navigation`
    // as serde_json::Value (PHP returns ['popup' => ..., 'navigation' => ...]).
    let site = SiteSetting::shared().await?;
    // Once-prop keys are a hash of the content itself, not the stored
    // `version` alone: the navigation is merged with the
    // `resources/data/site-modules.json` defaults, so a deploy that adds a
    // module changes it without an admin edit bumping the version.
    let nav_key = content_key(&site.navigation);
    let popup_key = content_key(&site.popup);

    let user: Option<User> = request.user().await?;
    let auth_user = user.map(|user| user.to_auth_payload());
    let roles = if dev_mode { auto_login_dev_user::presets() } else { Vec::new() };
    let current_role = if dev_mode {
      Some(auto_login_dev_user::resolve_role(request))
    } else {
      None
    };
    let popup = site.popup;
    let navigation = site.navigation;
    // PORT NOTE: a prop callback cannot borrow `request`, so SeoMeta gets an owned snapshot.
    let seo_request = SeoRequest::from_request(request);

    Ok(props! {
      auth => json!({ "user": auth_user }),
      // What the browser will render with (platform, theme, font), so the
      // server renders the same thing and nothing changes on hydration.
      // Only the first page's value is read (Lib/clientHints.tsx).
      client => client_hints::from_request(request),
      dev => json!({
        "enabled": dev_mode,
        "roles": roles,
        "currentRole": current_role,
      }),
      sitePopup => inertia::once(async move || popup).once_as(format!("sitePopup:{popup_key}")),
      // The site-module catalogue merged with the admin's stored override
      // row: `resources/data/site-modules.json` is the default, so the
      // browser never falls back to a second, hand-written list. Sent once:
      // Inertia omits it on later visits until its content key changes.
      siteNavigation => inertia::once(async move || navigation).once_as(format!("siteNavigation:{nav_key}")),
      // One resolved SEO object per request, rendered by the single
      // <SeoHead> component. The root view renders the same values
      // server-side from `page.props.seo`. See docs/guidelines/seo.md.
      // Lazy, so it runs after the handler: a page that already loaded its
      // record (SeoMeta::remember) is not queried for it a second time.
      seo => inertia::lazy(async move || seo_meta::resolve(&seo_request).await),
    })
  }
}

/// A short, stable key for a once-prop's content.
fn content_key(value: &Value) -> String {
  // TODO(port): the JsonFlags constant for PHP's default flags is named by support/php.rs (D1).
  let json = php::json_encode(value, php::JsonFlags::default());
  let hash = format!("{:032x}", xxhash_rust::xxh3::xxh3_128(json.as_bytes()));

  hash[..12].to_owned()
}

/// Prevents caching of Inertia responses to avoid back-button JSON issues.
///
/// `no-store` is used (not `no-cache`) because it is the only Cache-Control directive
/// that instructs the browser NOT to store the response in the Back/Forward Cache (bfcache).
/// Without this, navigating back can surface the raw Inertia JSON payload.
/// We only apply these headers to Inertia XHR requests so full-page responses are unaffected.
///
/// PORT NOTE: PHP overrides `Middleware::handle`. `inertia::Middleware` has no such hook, so this
/// is its own middleware. `src/app.rs` appends it to the web group right before
/// `inertia::middleware(HandleInertiaRequests)`, so it sees the response Inertia produced.
#[middleware]
pub async fn handle(request: Request, next: Next) -> Response {
  let inertia_visit = request.header("X-Inertia").is_some_and(php::truthy_str);

  let response = next.run(request).await;

  if inertia_visit {
    return response.with_header("Cache-Control", "no-store, private").with_header("Vary", "X-Inertia");
  }

  response
}

/// The Vite entries of a first visit: the app, plus the page's own module when it can be
/// preloaded. Ported from the second @php block of resources/views/app.blade.php.
fn vite_entries(page_component: &str) -> Vec<String> {
  let mut vite_entries = vec!["resources/js/app.tsx".to_owned()];
  let is_deferred_component = DEFERRED_PREFIXES
    .iter()
    .any(|prefix| page_component == *prefix || page_component.starts_with(&format!("{prefix}/")));

  if !page_component.is_empty()
    && !page_component.contains("..")
    && !is_deferred_component
    && laravel::config().app.resource_path(format!("js/Pages/{page_component}.tsx")).is_file()
  {
    // PORT NOTE: PHP also checked public/build/manifest.json outside hot mode. `vite()` skips an
    // entry that the manifest lacks by itself (laravel-vite-rust lib.rs:236) and logs a warning.
    vite_entries.push(format!("resources/js/Pages/{page_component}.tsx"));
  }

  vite_entries
}

// PORT STATUS
//   source:     app/Http/Middleware/HandleInertiaRequests.php (101 lines) + the vite block of resources/views/app.blade.php
//   confidence: medium
//   todos:      2
//   notes:      sibling signatures (SiteSetting::shared, client_hints, auto_login_dev_user, seo_meta) are assumed; app.rs registers `handle` before the Inertia adapter
```

Checks for the test unit: an Inertia visit to `/` returns `Cache-Control: no-store, private`; a first visit to `/promises` has `<title inertia>` with the `seo.json` title and a `modulepreload` for `resources/js/Pages/Promises/Index.tsx`; `/transit/admin` has no page entry; `sharedProps` lists `errors, auth, client, dev, sitePopup, siteNavigation, seo, head`.
