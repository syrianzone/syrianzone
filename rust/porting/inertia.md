# Appendix: Inertia, the root view, SSR, SEO head tags, Blade to MiniJinja

Read `PORTING.md` first. Citations: `V 13.1` is `verified.md` section 13.1 (compiled and tested in CI). `docs/<file>.md#anchor` is the `laravel-rust-0.1.3/docs` folder. `fw/` is `laravel-rust-0.1.3/src`, `http/` is `laravel-rust-http-0.1.3/src`, `core/` is `laravel-rust-core-0.1.3/src`, `inertia/` is `inertia-laravel-rust-0.1.1/src`, `vite/` is `laravel-vite-rust-0.1.1/src`, `macros/props.rs` is `inertia-laravel-rust-macros-0.1.0/src/props.rs`. A row that cites only a source file was read in the 0.1.3 source and was never compiled: copy its shape exactly. A row marked UNVERIFIED has no source at all: write `TODO(port)` at the use site. In table cells `\|` stands for `|`.

The PHP side runs `inertiajs/inertia-laravel` 3.3.1 with `@inertiajs/react` ^2.3.27. The Rust crate speaks the same page protocol: the same `<script data-page="app" type="application/json">` body (inertia/response.rs:305, PHP `Directive.php:23`), the same `sharedProps`, `onceProps`, `deferredProps`, `mergeProps` and `flash` fields (inertia/page.rs:14 to 79, PHP `PropsResolver.php:241`), and a dot in a top-level key nests in both (V 13.1, PHP `PropsResolver.php:659`).

## 1. What the app uses (grep over `app/` and `routes/`)

| Idiom | Count | Evidence |
|---|---|---|
| `Inertia::render(..)` 81 and the `inertia(..)` helper 25, with a literal array | 70 | `PromiseController.php:36` |
| the same with no props | 21 (15 are route closures that do nothing else) | `routes/web.php:113` |
| the same with a payload expression (`$payload`, `$this->data->forHub()`) | 15 | `GovtCvController.php:35`, `MinistryController.php:22` |
| distinct page components. Top-level prop keys: 115 distinct, 44 camelCase, 6 snake_case, no Rust keyword, no dot | 100 | `resources/js/Pages/**` |
| `use Inertia\Response;` as a handler return type | 15 files | `MinistryController.php:7` |
| `Inertia::once(..)->as(..)`, a closure prop `fn () => ..` | 2, 1 | `HandleInertiaRequests.php:58`, `:63`, `:70` (shared props only) |
| `Inertia::share`, `->toResponse()->setStatusCode(404)` | 1, 1 | `Support/Errors/NotFoundPage.php:51`, `:68` |
| `SeoMeta::remember`, `SeoMeta::remembered`, `SeoMeta::override` | 7, 6, 1 | `PromiseController.php:49`, `PromisePreview.php:49`, `NotFoundPage.php:45` |
| a handler that renders or redirects, a handler that renders or aborts | 4, about 18 | `PlaceController::renderShow`, `MinistryController::show` |
| `$request->header('X-Inertia')` as a test | 2 | `AuthController.php:260`, `HandleInertiaRequests.php:94` |
| `Inertia::defer`, `optional`, `always`, `merge`, `deepMerge`, `lazy`, `scroll`, `location`, `flash`, `encryptHistory`, `clearHistory`, `withViewData`, `Route::inertia` | 0 | do not port support for these |
| `back()->with('success', ..)` | 1 | `DashboardController.php:91` |
| `ValidationException::withMessages` (`withErrors`: 0) | 22 | `SiteNavigationAdminController.php:100`, see `validation.md` |
| Blade views | 2 | `resources/views/app.blade.php`, `components/project-icon.blade.php` |
| string or file responses with a set content type | 10 | `SitemapController.php:28`, `LlmsTxtController.php:15`, `OgCardController.php:62` |

Tests (`assertInertia`, 134 uses) are `testing.md` section 7.

## 2. Wiring in `src/app.rs` (the coordinator writes it; units report what they need)

| PHP | Rust | Source |
|---|---|---|
| `$middleware->web(append: [AutoLoginDevUser, EndBannedSession, SecurityHeaders, HandleInertiaRequests])` (`bootstrap/app.php:40`) | `middleware.web(\|web\| { web.append((auto_login_dev_user::handle, end_banned_session::handle, security_headers::handle, handle_inertia_requests::handle, inertia::middleware(HandleInertiaRequests))); });` A tuple of up to 6 runs in order. `handle_inertia_requests::handle` is the PHP `handle()` override and sits right before the adapter (section 15). Import: `use crate::http::middleware::handle_inertia_requests::{self, HandleInertiaRequests};`. The block of `core.md` section 3 holds this line already: do not append it twice (DECISIONS) | V 13.1, V 7, http/http/middleware/pipeline.rs:650 |
| SecurityHeaders makes the CSP nonce "before HandleInertiaRequests renders" | `security_headers::handle` calls `laravel::view::use_csp_nonce(&nonce);` before `next.run(request)`. It is before the adapter, so the root view and `vite(..)` see the nonce | http/view/mod.rs:544, docs/templates.md#content-security-policy-nonces |
| `View::composer('app', ..)` (`AppServiceProvider.php:69`) | No line. The root view reads `page.props.seo` (section 6) | |
| The framework's own head tags (PHP has none) | `.with_head(\|head, _\| { head.defaults(Head::new().exact_title("")); head.errors(Head::new().exact_title("")); })` with `use laravel::head::Head;`. Without it `{{ inertia_head }}` prints a second `<title data-inertia="title">` (V 13.1), and `tests/Feature/SeoMetaTest.php:108` wants one `<title`. An empty title renders no tag, so the `head` prop is `[]`. The block of `core.md` section 3 lacks this call: the coordinator adds it | fw/foundation/mod.rs:683, http/head/resolve.rs:76, http/head/render.rs:267. Head is not probed (V 18) |
| 404 page (`bootstrap/app.php:154`) | `errors.respond(\|response, _error, request\| not_found_page::respond(response, request));` after the API responder (`core.md` section 3) | section 10, http/errors/mod.rs:299 |
| An unmatched URL (PHP rendered the 404 page for it) | `route.fallback(fallback).without_middleware::<PreventRequestForgery>();` at the end of `web::routes` (`core.md` 4.1 and 4.3). An unmatched URL then runs the web group, so its 404 can be an Inertia page | V 6.6, http/routing/router.rs:298 |
| `error_page()` of the skeleton (`Some("Error")`) | Remove the method. The app has no `Error` component. Every error other than the 404 page keeps the framework's HTML page, as PHP kept Laravel's | http/inertia/mod.rs:133 |
| Files of the PHP app that Rust reads | `rust/resources/js`, `rust/resources/data` and `rust/bootstrap/ssr/app.js` are links (DECISIONS, present in the checkout). The last one points at the PHP bundle `bootstrap/ssr/ssr.js`. `rust/public` is a link too | sections 5 and 7 |

## 3. Rendering pages

Imports: `use laravel::inertia::{self, Page, props};` and `use laravel::prelude::*;` (V 13). Props are JSON like any response: `PORTING.md` rule 4 and the DECISIONS wire format hold (key order, `eloquent::timestamp` on model dates, `php::num` on computed floats). Do not pass a bare model with dates as a prop value.

| PHP | Rust | Source |
|---|---|---|
| `return Inertia::render('Promises/Index', ['promises' => $p, 'filters' => $f]);`, the same with `inertia(..)` | `Ok(inertia::render("Promises/Index", props! { promises => p, filters => f }))`. The handler returns `Page`, or `laravel::Result<Page>` when it uses `?` | V 13.1 |
| `Inertia::render('Home')` in a controller | `inertia::render("Home", ())` | V 13.1 |
| A return type `Inertia\Response` | `Page` | http/inertia/mod.rs:173 |
| A route closure that only renders: `function () { return Inertia::render('Games/Index'); }` (15) | `route.inertia("/games", "Games/Index");` It returns the route, so `.middleware(..)` chains. It has no handler, so `route!` cannot name it. A closure with a body is a private `async fn` (`core.md` 4.1) | V 13.3, http/inertia/mod.rs:1054 |
| `Inertia::render('X', $payload)`, the payload is an array from a service | `inertia::render("X", payload)`. The payload is a `#[derive(Serialize)]` struct (fields in PHP key order) or a `serde_json::Value` object. A value that is not a JSON object is a 500 | inertia/props/mod.rs:167 |
| Prop key `'transitCities'`, `'initialWebsites'`, `'can_edit'` | Write the PHP key verbatim: `transitCities => cards`. `props!` never changes case. A key that is not an identifier is quoted: `"my-key" => v`. A keyword is `r#type => v` and sends `type` | V 13.1, macros/props.rs:121 |
| `'poll' => $poll` with a local of the same name | `props! { poll }` borrows `poll` and serializes it at once. `name => value` moves `value`: write `name => &value` when the handler uses it later. A `Prop` (from `inertia::lazy`) cannot be a shorthand: write `stats => stats` | macros/props.rs:124, inertia/lib.rs:84 |
| `'key' => $cond ? $x : null` | `key => if cond { Some(x) } else { None }` (sends `null`). Not `if cond { key => x }` inside `props!`: that leaves the key out | docs/inertia.md#props |
| `->toResponse($request)->setStatusCode(404)` | `.with_status(404)` on the `Page`. It is still a `Page` | http/inertia/mod.rs:194 |
| A handler that renders or redirects (`PlaceController::renderIndex`, `renderShow`, `PlaceHubController::category`, `/muslim`) | It returns `laravel::Result<Response>`. Each branch ends in `.into_response()`: `Ok(inertia::render(..).into_response())`, `Ok(Redirect::to(target).permanent().into_response())` | http/inertia/mod.rs:274, V 5 |
| A handler that renders or aborts (about 18) | `laravel::Result<Page>` with `laravel::abort!(404)` or `.or_abort(404)?`. On a GET the 404 becomes the `Errors/NotFound` page (section 10) | V 6.1 |
| `if ($request->header('X-Inertia'))` | `if request.header("x-inertia").is_some_and(php::truthy_str)` | V 4, `src/support/php.rs` |
| `$request->user()` in a handler | `auth.md` 5.1 | |

Prop helpers. Only `once` and a closure prop exist in this app, both in shared props. The rest are listed so nobody invents them.

| PHP | Rust | Source |
|---|---|---|
| `fn () => expr` as a prop value (resolved after the controller, only when included) | `inertia::lazy(async move \|\| expr)`. The callback is `'static`: move owned values in, never borrow `request` or a local. It may return `laravel::Result<T>`. A plain `async fn` name works too: `inertia::lazy(transit_city_cards)` | V 13.1, V 13.2, inertia/props/mod.rs:274 |
| `Inertia::once(fn () => $v)->as("k:{$key}")` | `inertia::once(async move \|\| v).once_as(format!("k:{key}"))` | inertia/props/mod.rs:338, inertia/props/prop.rs:231 |
| `Inertia::defer(fn)`, `Inertia::optional(fn)` | `inertia::defer(async move \|\| ..)`, `inertia::optional(async move \|\| ..)`. Unused | V 13.2 |
| `Inertia::always($v)`, `Inertia::merge($v)` | `inertia::always(v)`, `inertia::merge(v)`. Unused | inertia/props/mod.rs:368, 427 |
| `Inertia::location($url)` | `inertia::location(url)` returns `laravel::Result<HttpResponse>`. Unused | http/inertia/mod.rs:557 |

## 4. Shared props (`HandleInertiaRequests::share`)

Rust signature: `async fn share(&self, request: &Request) -> laravel::Result<Props>` inside `impl inertia::Middleware for HandleInertiaRequests` (V 13.1). It may await (docs/inertia.md#shared-data). It runs before the handler, on every request of the web group, also for a redirect or a JSON answer. The framework builds the shared map in this order: `errors`, then what `share` returns, then `head` (V 13.1). Page props follow. A page key that equals a shared key replaces its value in place (inertia/props/resolver.rs:73).

| PHP key (order) | PHP value | Rust | Note |
|---|---|---|---|
| `errors` | `...parent::share($request)` | Added by the framework. Do not write it | The first message of each field, `{}` when none (V 13.4). The bag name is the key when `X-Inertia-Error-Bag` is sent (inertia/errors.rs:124) |
| `auth` | `['user' => $request->user()?->toAuthPayload()]` | `auth => json!({ "user": auth_user })` after `let user: Option<User> = request.user().await?;` and `let auth_user = user.map(\|user\| user.to_auth_payload());` | `auth.md` 3 and 5.1, docs/inertia.md#shared-data |
| `client` | `ClientHints::fromRequest($request)` | `client => client_hints::from_request(request)` | sync, eager. The root view reads `client.syrianIp` |
| `dev` | `['enabled', 'roles', 'currentRole']` | `json!` built from locals: `let current_role = dev_mode.then(\|\| auto_login_dev_user::resolve_role(request));`. No `if` inside `json!` | key order kept (V 0, trap 23) |
| `sitePopup`, `siteNavigation` | `Inertia::once(fn)->as("sitePopup:{$popupKey}")` | `inertia::once(async move \|\| popup).once_as(format!("sitePopup:{popup_key}"))` | `onceProps` gets `"sitePopup:<key>": {"prop": "sitePopup", "expiresAt": null}`, as PHP (inertia/page.rs:94). An Inertia visit whose `X-Inertia-Except-Once-Props` lists the key gets no prop (inertia/props/resolver.rs:264). Contract: `tests/Feature/PerformanceOptimizationTest.php:91` |
| `seo` | `fn () => SeoMeta::resolve($request)` | `inertia::lazy(async move \|\| seo_meta::resolve(&seo_request).await)` with `let seo_request = SeoRequest::from_request(request);` before `props!` | It runs after the handler. It does not run for a JSON or redirect answer |
| (none) | | `head`, added by the framework, last. `[]` with the `with_head` line of section 2 | A page or shared prop named `head` is a 500 (http/inertia/mod.rs:787, 801). No PHP page has that key |

## 5. The root view: `app.blade.php` to `rust/resources/views/app.html`

`root_view` (section 15) renders `view("app", data! { page => page.page(), root })` with the markup `inertia` and `inertia_head` (the two that `RootPage::view` adds, http/inertia/mod.rs:936) and `vite_tags`. `View` has no method that adds data, only `with_html` (http/view/mod.rs:142), so `page.view("app")` cannot carry `root`. `page` has `component`, `props`, `url`, `version`. Every template also has `app_name`, `app_url`, `csrf_token()`, `csp_nonce()`, `vite(..)`, `vite_react_refresh()` (http/view/jinja.rs:129 to 171). `SemiStrict` (jinja.rs:127): an undefined value is an error when it is printed, looped over or read through. `x is defined` and `{% if x %}` are safe. The view ends with a `{# PORT STATUS .. #}` comment (DECISIONS).

| Blade | MiniJinja | Source |
|---|---|---|
| `{{ $x }}` | `{{ x }}`. A string is escaped as Blade does it (`&#039;` for `'`). `none` prints nothing, a bool prints `true` or `false` | core/html.rs:18, http/view/jinja.rs:489 |
| `{!! $x !!}` | `{{ x\|safe }}`. Markup that Rust builds is passed with `.with_html("name", html)` and printed as `{{ name }}` | docs/templates.md#escaping, http/view/mod.rs:142 |
| `{{-- c --}}` | `{# c #}`. Keep `<!-- -->` comments: PHP sends them too | docs/templates.md#comments |
| `@json($v)` inside `<script>` (10 lines) | `{{ v\|tojson }}`. It escapes `<`, `>`, `&`, `'`, so the script parses to the same value. Not the framework filter `js`: it prints `JSON.parse(..)` | minijinja-2.24.0/src/filters.rs:1136, http/view/mod.rs:637 |
| `@if/@elseif/@else/@endif`, `@unless (x)`, `@isset($x)` | `{% if %}{% elif %}{% else %}{% endif %}`, `{% if not x %}`, `{% if x is defined and x is not none %}`. A `{% %}` line leaves an empty line in the HTML: harmless | docs/templates.md#if-statements |
| `$a ?? $b` | `a if a is defined and a is not none else b`. Drop `is defined and` when the key always exists | docs/templates.md#missing-data |
| `$c ? 'true' : 'false'` | `{{ "true" if c else "false" }}` | docs/templates.md#operators |
| `@php` assignments | `{% set name = expr %}`, one for each PHP variable, in snake_case. `array_filter` then `array_map` over a list is `list\|selectattr("isDark")\|map(attribute="id")\|list`. Code that needs config, a file or a regex goes to Rust | minijinja-2.24.0/src/filters.rs:1375, 1445 |
| `str_replace('_', '-', app()->getLocale())` | The constant `ar` (`core.md` section 12) | |
| `csrf_token()` | `{{ csrf_token() }}`. It needs the session, so the web group | http/view/jinja.rs:170 |
| `\Sentry\Laravel\Integration::sentryMeta()` | Dropped (DECISIONS). Leave a `{# PORT NOTE #}` | |
| `$meta[..]` | `meta.title` and so on, after `{% set meta = page.props.seo if page.props.seo is defined else none %}` | section 6 |
| `config('app.name', ..)` | `app_name` | http/view/jinja.rs:129 |
| `config('seo.site_name')`, `config('seo.twitter_site')`, `config('services.google_analytics.id')`, `Facts::themes()` | `root.site_name`, `root.twitter_site`, `root.ga_id`, `root.themes` | `root_data` of section 15 |
| `config('broadcasting.connections.reverb.client.host')`, `.port` (default 443), `.scheme` (default `https`), `connections.reverb.key` | `root.reverb.host`, `.port`, `.scheme`, `.key`. The framework's `Reverb` section has no client fields (core/config/broadcasting.rs:127), so they come from the app section of `config/broadcasting.rs` (wave 0). Its port needs the default 443: an unset port prints nothing and breaks the script | `root_data` of section 15 |
| `ClientHints::isSyrianIp(request())` | `page.props.client.syrianIp`. The same function fills the shared `client` prop (`ClientHints.php:41`) | |
| `\Illuminate\Support\Facades\Vite::cspNonce()` | `{{ csp_nonce() }}` (an empty string when unset, as PHP) | http/view/jinja.rs:151 |
| `@viteReactRefresh` | `{{ vite_react_refresh() }}` | http/view/jinja.rs:148 |
| `@vite($viteEntries)` and the second `@php` block | `{{ vite_tags }}`, built by `root_view`. Without a manifest it is `<!-- Vite manifest not found -->` | V 13.1, vite/lib.rs:225 |
| `@inertiaHead`, `@inertia` | `{{ inertia_head }}` (the SSR head elements), `{{ inertia }}` (root id `app`) | http/inertia/mod.rs:897, 903, inertia/config.rs:52 |
| `<x-project-icon name="..">` (`components/project-icon.blade.php`, ported: DECISIONS) | View `rust/resources/views/components/project-icon.html`, name `components.project-icon` (a hyphen is legal, http/view/finder.rs:295). MiniJinja has no regex, so the `@php` block is Rust: `pub fn render(name: Option<&str>) -> laravel::Result<Html>` in `rust/src/support/project_icon.rs`, with the private `resolve` and `paint`. It ends in `view("components.project-icon", data! { icon }).with_html("body", Html::raw(body)).render()`, or `view("components.project-icon", ()).render()` for an unknown name. The view: `{% if body is defined %}<svg viewBox="{{ icon.viewBox }}" ..>{{ body }}</svg>{% endif %}`. `{{ $attributes }}` has no caller: drop it with a PORT NOTE. The Rust file has no PHP source and no manifest row: the view unit reports it (`PORTING.md` rule 7). `tests/Feature/SiteModuleCatalogueTest.php:133` is the contract | V 5, http/view/mod.rs:142, http/http/html.rs:21 |

`rust/resources/views/app.html`. Only the lines that are not a mechanical copy are shown. Inline scripts keep their text.

```html
<!DOCTYPE html>
{# PORT NOTE: app()->getLocale() is the constant ar (core.md 12). The Sentry meta tags are dropped (DECISIONS). #}
<html lang="ar" dir="rtl" suppressHydrationWarning>
<head>
    ...charset, viewport, text-scale, color-scheme as in Blade...
    <meta name="csrf-token" content="{{ csrf_token() }}">
    {% set meta = page.props.seo if page.props.seo is defined else none %}
    <title inertia>{{ meta.title if meta else app_name }}</title>
    {% if meta %}
    <meta name="description" content="{{ meta.description }}" inertia>
    ...one line for each Blade tag: `$meta['x']` is `meta.x`, `config('seo.site_name', ..)` is `root.site_name`...
    {% set twitter_site = meta.twitter_site if meta.twitter_site is not none else root.twitter_site %}
    {% if twitter_site %}
    <meta name="twitter:site" content="{{ twitter_site }}" inertia>
    {% endif %}
    {% if meta.json_ld %}
    <script type="application/ld+json" inertia>{{ meta.json_ld|safe }}</script>
    {% endif %}
    {% endif %}
    {% set is_syrian_ip = page.props.client.syrianIp %}
    {% set theme_facts = root.themes %}
    {% set theme_key = theme_facts.theme.key %}
    ...the other nine assignments of the first @php block, the same way...
    {% set dark_theme_ids = theme_facts.themes|selectattr("isDark")|map(attribute="id")|list %}
    {% if not is_syrian_ip %}...the two font preloads...{% endif %}
    <script nonce="{{ csp_nonce() }}">
        window.IS_SYRIAN_IP = {{ "true" if is_syrian_ip else "false" }};
        ...`@json($themeKey)` is `{{ theme_key|tojson }}`, `@json($darkThemeIds)` is `{{ dark_theme_ids|tojson }}`...
    </script>
    ...REVERB_CONFIG: host: "{{ root.reverb.host }}", port: {{ root.reverb.port }}, and so on...
    {{ vite_react_refresh() }}
    {{ vite_tags }}
    {{ inertia_head }}
</head>
<body class="font-sans antialiased">
    {{ inertia }}
    ...the bfcache, service worker and GA_ID scripts, with nonce="{{ csp_nonce() }}" and {% if root.ga_id %}...
</body>
</html>
```

## 6. SEO meta: how it reaches the root view

PHP resolves `SeoMeta::resolve($request)` twice for a full load (the view composer and the shared prop), memoised on `$request->attributes`. Rust resolves it once, in the lazy `seo` shared prop, and the root view prints `page.props.seo`, the same object `<SeoHead>` receives. On a full load every prop that is not optional is resolved before the root view renders (inertia/response.rs:173 to 178), so `seo` is there. Do not use `laravel::head::merge` or `Head` builders for these tags: the framework stamps `data-inertia` keys, while `<SeoHead>` replaces the tags that carry the `inertia` attribute.

The contract of `rust/src/support/seo/seo_meta.rs` (wave 4, before every caller). The SEO unit may change the inside, not the signatures. Imports: `std::any::Any`, `std::collections::HashMap`, `std::sync::{Arc, Mutex, MutexGuard, PoisonError}`, `laravel::prelude::*`, `serde::Serialize`. Not compiled: UNVERIFIED in CI.

| PHP | Rust | Source |
|---|---|---|
| `SeoMeta::resolve(Request $request): array` (`SeoMeta.php:71`) | `pub async fn resolve(request: &SeoRequest) -> laravel::Result<SeoData>`. A memo in the bag is returned as a clone. Else `build(request).await?` (the port of `SeoMeta.php:79` to `112`), then the taken `changes` go through `apply(request, meta, changes)` (`:183` to `199`: the `og_title` default, the merge, the rebuilt `json_ld`), then the memo is stored. Bind each `bag()` read in its own `let`: a `MutexGuard` held across `.await` makes the future not `Send` (gotcha 16) | http/inertia/mod.rs:110 |
| The array of `SeoMeta.php:92` | `#[derive(Debug, Clone, Serialize)] pub struct SeoData`, fields in that key order: `title, og_title, description, r#type, image, image_type, image_width, image_height, url, canonical, robots, twitter_site, json_ld`. `twitter_site` is an `Option<String>`, the image sizes `u32`, the rest `String`. Serde writes `r#type` as `type` | |
| `$request->attributes` (`seo_meta`, `seo_record_<kind>`) | `#[derive(Clone, Default)] pub struct SeoAttributes(Arc<Mutex<SeoBag>>);` and `#[derive(Default)] struct SeoBag { meta: Option<SeoData>, changes: Option<SeoChanges>, records: HashMap<String, Box<dyn Any + Send>> }`. Private `fn bag(&self) -> MutexGuard<'_, SeoBag>` is `self.0.lock().unwrap_or_else(PoisonError::into_inner)`. `handle_inertia_requests::handle` inserts one on every web request (section 15). Clones share the bag, so `share`, the handler and the 404 responder see one. Not `laravel::context`: a test resolves several URLs in one context, and a hidden context value is copied into every queued job (laravel-rust-queue-0.1.3/src/queue/payload.rs:97) | V 12.5, http/http/request.rs:697 |
| `$request` in `SeoMeta` and the resolvers: `path()` 3, `query('route')`, `query('place')`, `query('c')`, `query('state')` | `#[derive(Clone)] pub struct SeoRequest { path: String, query: String, attributes: SeoAttributes }`. `pub fn from_request(request: &Request) -> Self`: `path: format!("/{}", request.path().trim_matches('/'))`, `query: request.uri().query().unwrap_or_default().to_owned()`, `attributes: request.extension::<SeoAttributes>().cloned().unwrap_or_default()`. `pub fn new(uri: &str) -> Self` splits at `?`, with a fresh bag: PHP `Request::create($uri)` for the 49 test calls of `seoMetaFor` (`tests/Support/Fixtures.php:131`). `pub fn path(&self) -> &str`. `pub fn query(&self, key: &str) -> Option<String>`: the last pair with that key of `serde_urlencoded::from_str::<Vec<(String, String)>>(&self.query).unwrap_or_default()` | V 4 |
| `SeoMeta::remember($request, 'promise', $promise)` (7 sites, also where PHP wrote `request()`) | `seo_meta::remember(&request, "promise", Some(&promise));` with `pub fn remember<T: Clone + Send + 'static>(request: &Request, kind: &str, record: Option<&T>)`: when the extension and the record exist, `bag().records.insert(kind.to_owned(), Box::new(record.clone()))`. The handler takes `request: Request` as its last argument. A model is `Clone` (laravel-rust-model-macros-0.1.3/src/model.rs:1411) | DECISIONS |
| `SeoMeta::remembered($request, 'promise') ?? $this->find(..)` (6 resolvers) | `match seo_meta::remembered::<Promise>(request, "promise") { Some(promise) => promise, None => .. }` with `pub fn remembered<T: Clone + 'static>(request: &SeoRequest, kind: &str) -> Option<T>`: `request.attributes.bag().records.get(kind)?.downcast_ref::<T>().cloned()`. The clone has the relations that were loaded when the handler called `remember`. A resolver loads a relation that it reads and that is missing (`models.md`), as PHP lazy loading did | |
| `SeoMeta::override($request, [..])` (`NotFoundPage.php:45`) | `pub fn r#override(request: &Request, changes: SeoChanges)` sets `meta = None` and `changes = Some(changes)` in the extension's bag. `#[derive(Debug, Clone, Default)] pub struct SeoChanges { pub title, pub og_title, pub description, pub robots }`, each an `Option<String>`. `override` is a reserved word. PORT NOTE: PHP resolved and merged at once. The caller is a sync responder, so `resolve` applies the changes | section 10 |
| `Pages::type($path)` | `pages::r#type(path)`: `type` is a keyword too | |
| `json_encode(.., JSON_UNESCAPED_SLASHES \| JSON_UNESCAPED_UNICODE \| JSON_HEX_TAG \| JSON_HEX_AMP)` for `json_ld` (`SeoMeta.php:378`) | `php::json_encode(&value, php::JsonFlags::UNESCAPED_SLASHES \| php::JsonFlags::UNESCAPED_UNICODE \| php::JsonFlags::HEX_TAG \| php::JsonFlags::HEX_AMP)`. The template prints it with `\|safe` | `src/support/php_impl/json.rs:59` |

The 43 files of `app/Support/Seo` follow the DECISIONS class rule. What is not obvious:

| Files | Rust shape |
|---|---|
| `SeoMeta.php`, `Pages.php`, `LlmsTxt.php`, `Og/StaticCards.php`, `Og/CardCache.php`, `Og/CardImages.php`, `Og/TransitLines.php`, `Preview/Arabic.php` | Modules of free functions: no constructor parameter, no non-static property. A `private static ?array` memo is a `LazyLock` |
| `Preview/Preview.php`, `Og/RecordCard.php`, `Og/DrawnCard.php`, `Og/StoredCard.php`, `Og/CardRenderFailed.php` | Plain structs built by their callers (every field named), and a `thiserror` error. `Preview::published` and `modified` are `Option<Timestamp>` |
| `Og/CardRenderer.php`, `Og/NodeCardRenderer.php` | `core.md` section 10: a trait and `#[singleton(as = dyn CardRenderer)]` |
| `Preview/PreviewResolver.php`, `Og/CardSource.php` | Never injected. The target file holds the doc comment of the interface and a PORT NOTE, and no item: most resolvers are modules, and a module cannot implement a trait. The contract is the signatures of the next row |
| 24 `Preview/Resolvers/*Preview.php` (waves 4 to 13) | A `#[singleton]` struct when the class has a constructor parameter (`SyOfficialPreview`, `MinistryPreview`, `PlaceHubPreview`, `AbroadCountryPreview`, `WildSpeciesPreview`, `PlacePreview`) or a test swaps it (`PromisePreview`). A module for the other 17. The same signatures in both, with `&self` first on a struct: `pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>>`, and for a `CardSource`: `pub fn card_type() -> &'static str`, `pub fn fallback_card() -> &'static str`, `pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>>` |
| `Preview/DescribesCards.php` (a trait) | A free function `address(path: &str) -> String` in its own module |
| `Preview/Previews.php` (wave 14, called by `seo_meta` of wave 4) | `pub enum Resolver` with one variant for each class, and `pub const RESOLVERS: [Resolver; 24]` in the PHP order. Free functions: `pub async fn resolve(request: &SeoRequest, path: &str) -> Option<Preview>` (it never fails, as PHP) and `pub fn card_source(card_type: &str) -> Option<Resolver>`. Methods of `Resolver`, each a `match`: `async fn resolve(&self, request, path) -> laravel::Result<Option<Preview>>`, `fn card_type(&self) -> Option<&'static str>` (`None` for a resolver that is not a `CardSource`), `fn fallback_card(&self) -> Option<&'static str>`, `async fn card(&self, key) -> laravel::Result<Option<RecordCard>>`. An arm calls `x::resolve(request, path).await` for a module and `laravel::resolve::<X>().await?.resolve(request, path).await` for a `#[singleton]`. `catch (\Throwable $e) { report($e); continue; }` is `Err(error) => { laravel::report(error); continue; }` |
| Images, the Node process, storage paths | `crates.md` (`image`), `services.md` (`Process`, disks). `public_path('og/..')` is `laravel::config().app.public_path(..)` (core/config/app.rs:69) |

## 7. SSR

| PHP | Rust | Source |
|---|---|---|
| `INERTIA_SSR_ENABLED` (default `true`, `config/inertia.php:12`) | `INERTIA_SSR` (default `false`). The production environment sets `INERTIA_SSR=true`. Tests keep `false` (`src/testing.rs`) | core/config/inertia.rs:12 |
| `url => http://127.0.0.1:13714` | The same default. POST `{url}/render` with the page object as JSON, 5 seconds at most | inertia/ssr.rs:79, 167, 237 |
| The bundle `bootstrap/ssr/ssr.js`, started by `docker/s6/inertia-ssr-run` | The gateway asks nothing unless `{APP_BASE_PATH}/bootstrap/ssr/app.js` exists: the link of section 2. The Node process still runs the PHP path. That is deployment, not this port | http/inertia/mod.rs:985, inertia/ssr.rs:159 |
| Dev: the Vite hot file, `/__inertia_ssr` proxied by `vite.config.js` | The same URL, `{hot}/__inertia_ssr`, from `public/hot` | inertia/ssr.rs:155 |
| Client rendering when the server is down | The same: no SSR, and one warning in the log for each process | inertia/ssr.rs:197 to 206 |
| A test that binds an SSR `Gateway` (`SeoMetaTest.php:97`) | No swap point: the gateway is built from config (http/inertia/mod.rs:981). Port the assertions with SSR off | |
| `<SeoHead>` renders nothing during SSR | No change. `{{ inertia_head }}` prints only what other `<Head>` uses render | http/inertia/mod.rs:873 |
| The check of the bundle and the hot file | Once for each process outside debug mode. Restart after a build | http/inertia/mod.rs:986 |

## 8. Asset versioning and 409

| PHP | Rust | Source |
|---|---|---|
| `version()`: `hash_file('xxh128', public/build/manifest.json)` (`vendor/inertiajs/inertia-laravel/src/Middleware.php:54`) | Do not override `version()`. The default is FNV-1a of the same file, 16 hex digits, and `""` without a manifest. A different string with the same role: accepted (DECISIONS). A test reads the version from a first visit (`assert_inertia().page().version`), it does not hash the manifest | vite/lib.rs:315, http/inertia/mod.rs:978, inertia/testing.rs:102 |
| A GET Inertia visit with a stale `X-Inertia-Version`: 409 with `X-Inertia-Location`, the session flash is kept | The same, automatic. The handler does not run. PHP ran it first | inertia/protocol.rs:16, inertia/axum/layer.rs:103, http/inertia/mod.rs:764 |
| A 302 after PUT, PATCH or DELETE becomes 303. An empty 200 becomes a redirect back. A redirect to a URL with `#` becomes 409 with `X-Inertia-Redirect` | The same, automatic | inertia/protocol.rs:46 |
| `Vary: X-Inertia` | Added by the adapter. `handle` (section 15) sets it again on Inertia visits, as PHP did | inertia/protocol.rs:110 |

## 9. History encryption

Not used (`encryptHistory`, `clearHistory`: 0 sites). Do not call `encrypt_history`, and do not override `configure`.

## 10. Error pages

PHP renders one error as an Inertia page: `Errors/NotFound` for a GET HTML 404 outside `api/*` and `superadmin*` (`NotFoundPage.php:35`). Every other error keeps the framework's HTML page. `rust/src/support/errors/not_found_page.rs` (wave 7):

| PHP | Rust | Source |
|---|---|---|
| `$exceptions->respond(fn ($response, $e, $request) => ..)` | `errors.respond(..)` calls `respond(response: Response, request: &Request) -> Response`. A responder is sync. It runs in the error boundary of the handler or middleware that failed, with that code's view of the request, so the `Page` it returns still passes the Inertia adapter and every web middleware above it | http/errors/mod.rs:299, 375, http/errors/boundary.rs:99, http/http/middleware/pipeline.rs:417 |
| `replaces()`: `isMethod('GET')`, `expectsJson()`, `is('api/*', 'superadmin*')` | `request.method().as_str() == "GET"`, `request.expects_json()`, `request.resembles(..)` once for each pattern. An Inertia visit does not expect JSON, in PHP and in Rust | V 4, http/routing/request.rs:13 |
| `Inertia::render(..)` in an exception handler | `request.inertia()` gives `Option<Inertia>`: `None` outside the web group and for an error raised before the adapter. `render` returns `None` then, and the framework's 404 stays | http/inertia/mod.rs:1034, docs/inertia.md#rendering-an-error-as-a-page |
| `Inertia::share(app(HandleInertiaRequests::class)->share($request))`, the `SecurityHeaders` replay | Dropped, with a PORT NOTE: the adapter shared the props before the handler, and the page leaves through `security_headers::handle` | http/inertia/mod.rs:698 |
| `'path' => '/'.ltrim($request->path(), '/')` | `format!("/{}", request.path().trim_matches('/'))`. `request.path()` has a leading slash, PHP's has none, and PHP's trims a trailing one | V 4 |
| `transitCityCards()`: `app(TransitCities::class)->forCards()` in a `try` | A private `async fn` behind `inertia::lazy`: a responder cannot await. `TransitCities` is a `#[singleton]` (DECISIONS). `CityCard` below stands for the item type that `for_cards` returns in the wave 6 file: use its real name | core/container/mod.rs:234 |
| `DomainActionException` with status 404 on a page request | The renderer of `core.md` section 3 turns it into a plain 404. This responder then replaces it | http/errors/mod.rs:364 to 382 |

`TITLE` and `DESCRIPTION` are the literals of `NotFoundPage.php:46` and `:47`, byte for byte (the description holds a long dash: keep it, it is wire text).

```rust
use laravel::inertia::{self, props};
use laravel::prelude::*;

use crate::services::transit::transit_cities::{CityCard, TransitCities};
use crate::support::seo::seo_meta::{self, SeoChanges};

/// PHP `$exceptions->respond(..)` of `bootstrap/app.php:154`.
pub fn respond(response: Response, request: &Request) -> Response {
  if !replaces(request, &response) {
    return response;
  }
  render(request).unwrap_or(response)
}

pub fn replaces(request: &Request, response: &Response) -> bool {
  response.status() == 404
    && request.method().as_str() == "GET"
    && !request.expects_json()
    && !request.resembles("api/*")
    && !request.resembles("superadmin*")
}

/// PORT NOTE: `None` outside the web group, where no page can render: the framework's 404 stays.
pub fn render(request: &Request) -> Option<Response> {
  let inertia = request.inertia()?;
  let changes = SeoChanges {
    title: Some(TITLE.to_owned()),
    description: Some(DESCRIPTION.to_owned()),
    robots: Some("noindex, follow".to_owned()),
    ..SeoChanges::default()
  };
  seo_meta::r#override(request, changes);

  let page = inertia.render(
    "Errors/NotFound",
    props! {
      status => 404,
      path => format!("/{}", request.path().trim_matches('/')),
      transitCities => inertia::lazy(transit_city_cards),
    },
  );

  Some(page.with_status(404).into_response())
}

/// PORT NOTE: a lazy prop, because a responder cannot await. A failed read still leaves the grid empty.
async fn transit_city_cards() -> Vec<CityCard> {
  let cards: laravel::Result<Vec<CityCard>> = async { laravel::resolve::<TransitCities>().await?.for_cards().await }.await;
  match cards {
    Ok(cards) => cards,
    Err(error) => {
      tracing::warn!(error = %error, "404 transit city cards unavailable");
      Vec::new()
    }
  }
}
```

UNVERIFIED in CI: a responder that returns a `Page`. V 6.6 covers the same path with `error_page()`. Checks for the test unit (`tests/Feature/NotFoundPageTest.php`): `GET /some-non-existent-page` is 404 with the component `Errors/NotFound`, `status` 404, `path` `/some-non-existent-page`, no `section`, the props `siteNavigation`, `sitePopup` and `auth`, `transitCities` from the table, a `Content-Security-Policy-Report-Only` header, and its nonce on the inline scripts. The same URL with `Accept: application/json` is `{"message":"Not Found"}` (DECISIONS).

## 11. Redirects, flash data, validation errors

| PHP | Rust | Source |
|---|---|---|
| `back()->with('success', $msg)` (1 site, no page reads it) | `Redirect::back().with("success", msg)`: session flash, as PHP. Not `inertia::flash`: that adds a top-level `flash` field the PHP page never had | V 13.4, V 17 |
| `redirect(..)`, `redirect()->intended(..)` | `core.md` section 7, `auth.md` 5.2 | |
| `$request->validate()` fails on a web route | `Valid<T>` or `request.validate::<T>()` redirects back, and the next page has the first message of each field in `errors` | V 13.4, `validation.md` |
| The same on an `/api` path from an Inertia form | A JSON 422, not a redirect. Accepted (DECISIONS, wire format) | |
| `throw ValidationException::withMessages(['f' => 'msg'])` | `invalid!(f => "msg");` (`validation.md` section 7 for a computed key such as `items.{$idx}.text`) | V 10.4 |

## 12. Non-Inertia responses

`core.md` section 7 owns responses (`response('draining', 503)`, a 304). `crates.md` owns XML parsing (`roxmltree`). These rows are the SEO endpoints.

| PHP | Rust | Source |
|---|---|---|
| `response($xml, 200)->header('Content-Type', 'application/xml; charset=UTF-8')->header('Cache-Control', 'public, max-age=3600')` (`SitemapController.php:28`, `:47`. The same with `text/plain; charset=UTF-8` in `LlmsTxtController.php:15`, `IndexNowController.php:22`) | `xml.with_headers([("content-type", "application/xml; charset=UTF-8"), ("cache-control", "max-age=3600, public")])`, a `Response`. The directives are sorted, as Symfony sent them (DECISIONS). A `String` alone is `text/plain; charset=utf-8`. The PHP default was `text/html` | V 5, http/http/into_response.rs:122 |
| `response()->file($file, ['Content-Type' => 'image/png', 'Cache-Control' => $cc])` (`OgCardController.php:62`, `:97`) | `File::new(file).content_type("image/png").with_header("cache-control", cc)` with `use laravel::http::File;`. The file is opened after the handler returns, and a missing file is a 404. So `catch (FileNotFoundException)` (`:66`) becomes a test before: `if !tokio::fs::try_exists(&stored.file).await.unwrap_or(false) { .. the fallback .. }`. PORT NOTE | http/http/file.rs:48, 78, http/errors/boundary.rs:117 |
| `public/robots.txt`, `public/manifest.json`, `public/sw.js`, `public/og/*.png` | Served from `rust/public` without a route | docs/responses.md#file-responses, http/routing/table.rs:683 |
| Routes with `->withoutMiddleware('web')` (the sitemaps, `llms.txt`, the key file, the og cards) | `web::stateless` (`core.md` 4.1). No session and no Inertia there: `inertia::render` is a 500, and a 404 is the framework's page, not `Errors/NotFound`. PORT NOTE | http/inertia/mod.rs:667 |
| `htmlspecialchars($v, ENT_XML1 \| ENT_QUOTES, 'UTF-8')` (`SitemapWriter.php:45`, `ImageSitemapWriter.php:118`) | `php::xml_escape(&v)`. Not the template escaper: it writes `&#039;`, and XML wants `&apos;` | `src/support/php.rs`, core/html.rs:18 |

## 13. Gotchas that break silently

1. **Prop callbacks are `'static`.** `inertia::lazy` and `once` cannot borrow `request` or a local. Clone or snapshot before `props!` (docs/inertia.md#deferred-props).
2. **`if` inside `props!` drops the key.** PHP `'k' => null` stays a key with `null`: use an `Option` value.
3. **`inertia::render`, `inertia::share` and `inertia::flash` outside the web group are a 500** (http/inertia/mod.rs:667).
4. **`share` runs before the handler.** What the handler changes (the SEO record, an override) is read in a lazy prop.
5. **The lazy callbacks of one level run together** (`join_all`, inertia/props/resolver.rs:141). No callback may depend on another one.
6. **The `head` prop.** Every full visit has `"head":[]`, and `sharedProps` ends with `head`. Accepted (DECISIONS). A test that compares all props or `sharedProps` adds it.
7. **The page `url` keeps the query string as the client sent it** (inertia/request.rs:27). PHP sorted the keys (`vendor/symfony/http-foundation/Request.php:709`). No test pins it: keep the framework behavior, and write a query in the sent order in `.url(..)`.
8. **`page.props.x` in the root view must exist on every page**, also on the 404 page. Use `is defined` for anything optional.
9. **Paths resolve against `rust/`.** `resource_path`, `public_path` and the SSR bundle use `APP_BASE_PATH`. `resources/js`, `resources/data` and `public` are reached through the links.
10. **`assert_inertia().component(..)` checks the page file only when `rust/resources/js/pages` exists** (fw/testing/response.rs:1262). The PHP folder is `Pages`, so on Linux the check does not run (V 13.1).
11. **The root view and the Vite manifest are cached at startup outside debug mode** (docs/inertia.md#the-root-view). Restart after a frontend build.
12. **Reserved words.** `SeoMeta::override` and `Pages::type` are `seo_meta::r#override` and `pages::r#type`. `rustfmt` names the error.
13. **Own methods return the same type.** `Page` and `View` have their own `with_status`. `Page`, `View` and `File` have their own `with_header` and `with_headers`. `File` has no own `with_status`: the trait method gives a `Response`. Call `.into_response()` last when the handler returns `Response` (http/inertia/mod.rs:194, 221, http/view/mod.rs:121, http/http/file.rs:45).
14. **A `String` response is `text/plain`.** Set `content-type` wherever PHP relied on its `text/html` default.
15. **Every Inertia GET with a wrong `X-Inertia-Version` is a 409**, also in a test with a manifest. Without a manifest the version is `""`.
16. **Never hold a `MutexGuard` across `.await`** in `share` or a prop callback: the future must be `Send` (http/inertia/mod.rs:110). Bind the value first, as `seo_meta::resolve` does.

## 14. Decisions applied (`DECISIONS.md`)

| Decision | Consequence here |
|---|---|
| The extra `head` prop, the different asset version hash, a JSON 422 for an Inertia visit to `/api` | Accepted: sections 2, 4, 8, 11, gotcha 6. No `version()` override |
| `rust/resources/js`, `rust/resources/data`, `rust/bootstrap/ssr/app.js` are links | Sections 2, 5 and 7. `vite_entries` tests `resource_path("js/Pages/..")` |
| `SeoMeta::remember(record)` keeps the record without a second query | Section 6: `SeoAttributes`, a request extension. Handlers call `seo_meta::remember(&request, kind, Some(&record))` |
| The Sentry meta tags are dropped. The once-prop key is a truncated SHA-256 | Section 5. `content_key` in section 15: the first 12 hex digits of `php::sha256_hex` |
| `components/project-icon` is ported | Section 5, last row |
| A middleware is `<file>::handle`. `TransitCities`, `PromisePreview`, `CardRenderer` are `#[singleton]`. Items by full path (`PORTING.md`) | Sections 2, 6, 10 and 15 (`crate::models::user::User`, not `crate::models::User`) |

## 15. Worked example: `app/Http/Middleware/HandleInertiaRequests.php` to `rust/src/http/middleware/handle_inertia_requests.rs`

Rows used: section 4 (all keys), 3 (`once_as`, `lazy`, the header test), 5 (`root`, `vite_tags`), 6 (`SeoAttributes`, `SeoRequest`), 2 (middleware order), DECISIONS (the SHA-256 key, full item paths). Checked with the `PORTING.md` rustfmt command. It is in wave 5: the sibling files exist by then, so read their real signatures (`PORTING.md` rule 1). `SiteSetting::shared()` is assumed to give `popup` and `navigation` as `serde_json::Value`. The config fields follow `core.md` section 11 (a nested key joins with `_`). UNVERIFIED in CI: `root_view` with `view(..)`, a `#[middleware]` function next to `impl inertia::Middleware`, async closures that move a non-`Copy` value.

```rust
//! Shared props, the root view and the no-store headers of every Inertia page.

use laravel::http::{Next, middleware};
use laravel::inertia::{self, Props, RootPage, props};
use laravel::prelude::*;
use laravel::view::Html;
use serde_json::{Value, json};

use crate::config::{broadcasting::Broadcasting, seo::Seo, services::Services};
use crate::http::middleware::auto_login_dev_user;
use crate::models::{site_setting::SiteSetting, user::User};
use crate::support::seo::seo_meta::{self, SeoAttributes, SeoRequest};
use crate::support::{client_hints, facts, php};

/// Keep in sync with DEFERRED_PAGES in resources/js/Lib/pages.ts.
const DEFERRED_PREFIXES: [&str; 1] = ["Transit/admin"];

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
  /// PORT NOTE: PHP `$rootView = 'app'`. The data of `RootPage::view`, plus `root` (what app.blade.php read with
  /// `config(..)`) and `vite_tags` (its second @php block). No caller uses `withViewData`, so none is passed.
  fn root_view(&self, page: &RootPage<'_>) -> laravel::Result<Html> {
    let object = page.page();
    let root = root_data();
    let vite_tags = laravel::view::vite(vite_entries(&object.component));

    view("app", data! { page => object, root })
      .with_html("inertia", page.body())
      .with_html("inertia_head", page.head())
      .with_html("vite_tags", vite_tags)
      .render()
  }

  /// Define the props that are shared by default.
  ///
  /// PORT NOTE: the framework adds `errors` first (PHP `...parent::share($request)`) and `head` last.
  async fn share(&self, request: &Request) -> laravel::Result<Props> {
    let dev_mode = auto_login_dev_user::is_dev_mode();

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
    let current_role = dev_mode.then(|| auto_login_dev_user::resolve_role(request));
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
      // The site-module catalogue merged with the admin's stored override row. Sent once:
      // Inertia omits it on later visits until its content key changes.
      siteNavigation => inertia::once(async move || navigation).once_as(format!("siteNavigation:{nav_key}")),
      // One resolved SEO object per request, for <SeoHead> and the root view. Lazy, so it runs after
      // the controller: a record that SeoMeta::remember kept is not queried a second time.
      seo => inertia::lazy(async move || seo_meta::resolve(&seo_request).await),
    })
  }
}

/// A short, stable key for a once-prop's content.
///
/// PORT NOTE: PHP cut an xxh128 hash to 12 digits. The port cuts SHA-256 (DECISIONS.md).
fn content_key(value: &Value) -> String {
  let mut hash = php::sha256_hex(php::json_encode(value, php::JsonFlags::NONE));
  hash.truncate(12);

  hash
}

/// Prevents caching of Inertia responses to avoid back-button JSON issues. `no-store` is the only directive that
/// keeps the response out of the bfcache. Only Inertia XHR requests get it, so full-page responses are unaffected.
///
/// PORT NOTE: PHP overrode `Middleware::handle`. `inertia::Middleware` has no such method, so this is a middleware
/// of its own, right before the adapter (inertia.md 2). It also puts PHP's `$request->attributes` on the request.
#[middleware]
pub async fn handle(mut request: Request, next: Next) -> Response {
  request.extensions_mut().insert(SeoAttributes::default());
  let inertia_visit = request.header("x-inertia").is_some_and(php::truthy_str);

  let response = next.run(request).await;

  if inertia_visit {
    return response.with_headers([("cache-control", "no-store, private"), ("vary", "X-Inertia")]);
  }

  response
}

/// The Vite entries of a first visit: the app, and the page's own module when it can be preloaded. Ported from
/// the second @php block of resources/views/app.blade.php.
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
    // PORT NOTE: PHP also asked public/build/manifest.json outside hot mode. `vite()` skips an entry that the
    // manifest lacks by itself, with a warning in the log (laravel-vite-rust lib.rs:236).
    vite_entries.push(format!("resources/js/Pages/{page_component}.tsx"));
  }

  vite_entries
}

/// What app.blade.php read with `config(..)` and `Facts::themes()`. The template reads it as `root`.
fn root_data() -> Value {
  let config = laravel::config();
  let seo = config.section::<Seo>();
  let services = config.section::<Services>();
  let broadcasting = config.section::<Broadcasting>();

  json!({
    "site_name": seo.site_name,
    "twitter_site": seo.twitter_site,
    "ga_id": services.google_analytics_id,
    "reverb": {
      "host": broadcasting.connections_reverb_client_host,
      "port": broadcasting.connections_reverb_client_port,
      "scheme": broadcasting.connections_reverb_client_scheme,
      "key": broadcasting.connections_reverb_key,
    },
    "themes": facts::themes(),
  })
}

// PORT STATUS
//   source:     app/Http/Middleware/HandleInertiaRequests.php (101 lines), and the @php blocks of resources/views/app.blade.php
//   confidence: medium
//   todos:      0
//   notes:      sibling names read from waves 0 to 4 (SiteSetting::shared, client_hints, facts, auto_login_dev_user, config sections); app.rs registers `handle` before the adapter
```

Checks for the test unit: an Inertia visit to `/` has `Cache-Control: no-store, private` and `Vary: X-Inertia`. A first visit to `/syid` has `<title inertia>الهوية البصرية السورية | Syrian Zone</title>` and exactly one `<title` (`tests/Feature/Seo/SyIdPagesTest.php:26`, `SeoMetaTest.php:108`). `sharedProps` is `errors, auth, client, dev, sitePopup, siteNavigation, seo, head`. The once keys start with `sitePopup:` and `siteNavigation:`, and a second visit that lists them gets neither prop (`PerformanceOptimizationTest.php:91`). With a build manifest the HTML of `/` holds the chunk file of `resources/js/Pages/Home.tsx`, the 404 page holds the one of `Errors/NotFound.tsx`, and `/transit/admin` lacks its own (`PerformanceOptimizationTest.php:142`).
