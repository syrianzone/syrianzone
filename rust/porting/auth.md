# Appendix: auth

Sessions, API tokens, Google login, roles and permissions. Read `PORTING.md` first. Section 3 fixes the names that other units call. Use them exactly. Every row assumes decision D1 (a) of section 10.

Citations: `docs/` is the docs folder of the `laravel-rust-0.1.3` crate. `fw/` is `laravel-rust-0.1.3/src/`. `http/` is `laravel-rust-http-0.1.3/src/`. `core/` is `laravel-rust-core-0.1.3/src/`. `macros/` is `laravel-rust-http-macros-0.1.3/src/`. Sanctum facts are from `laravel/sanctum` 4.3 (`Guard.php`, `PersonalAccessToken.php`, `HasApiTokens.php`, `Http/Middleware/EnsureFrontendRequestsAreStateful.php`). In a table cell, `\|` stands for `|`.

## 1. What the app uses (measured in `app/` and `routes/`)

| PHP idiom | Count | Note |
|---|---|---|
| `Actor::fromRequest($request)`, then `$policy->authorize($actor, CAP)` and its variants | 141, 143 | The main authorization path. `app/Services/GovApps/GovAppPolicy.php:30` |
| `$request->user()` | 97 (74 in controllers) | `app/Http/Controllers/DashboardController.php:42` |
| Module guard tags `'x_admin:cap'`, bare `'x_admin'` | 171, 27 | `routes/web.php:438` to `441` |
| `is_banned` checks | 53 | `app/Http/Middleware/EndBannedSession.php:33` |
| `isSuperAdmin()`, `hasPermission()`, `allowedTransitCities()` | 35, 20, 21 | `app/Models/User.php:79` to `167` |
| `'auth:sanctum'`, `'auth:web,sanctum'`, `'auth'`, `'api_user'` | 9, 2, 3, 6 | `routes/api.php:92`, `routes/web.php:382`, `routes/admin-console.php:6`, `routes/api.php:147` |
| `abort(403)`, `abort(401)` | 9, 2 | `app/Http/Controllers/TransitStudioController.php:30` |
| `currentAccessToken()`, `createToken()` | 8, 2 | `app/Support/Auth/Actor.php:43`, `app/Services/Auth/MobileTokenIssuer.php:24` |
| `Auth::login`, logout, `Socialite` | 3, 5, 2 | `app/Http/Controllers/AuthController.php:34` to `67` |
| `Hash::make`, `bcrypt()` | 5 | `app/Services/Account/GoogleAccounts.php:102` |
| `Gate::define` | 1 | `app/Providers/ApiDocumentationServiceProvider.php:123` |
| Laravel policies, `can:`, `$this->authorize()` of the base controller, `abort_unless` on a permission, `guest`, `verified`, password login, password reset | 0 | Do not port what the app does not use |

The 15 `*Policy` classes in `app/Services` are plain classes that take an `Actor`. They are not Laravel policies. Port them as plain Rust. Do not use `#[policy]` (docs/authorization.md) anywhere.

## 2. What Laravel Rust 0.1.3 has and lacks

| Need | Framework | Source |
|---|---|---|
| Session guard, remember cookie, login, logout | Yes | docs/authentication.md, http/auth/guard.rs |
| Google OAuth redirect and callback | Yes, `laravel::auth::social` | docs/social-login.md |
| bcrypt | Yes. `check` accepts `$2y$`, `$2b$`, `$2a$`, so the stored `$2y$12$` hashes verify as they are. `make` writes `$2y$` | core/hash/mod.rs:69, 90, 157 |
| Sanctum personal access tokens (table, abilities, `last_used_at`, expiry, issue) | NO EQUIVALENT. Only the `RequestGuard` trait exists. Hand-written, section 6 | docs/authentication.md#request-guards |
| Sanctum stateful API (session and CSRF on `/api` for our own pages only) | NO EQUIVALENT. The `api` group is empty. Hand-written, section 7 | http/defaults.rs:22 to 26 |
| Optional token auth (`api_user`) | NO EQUIVALENT. `Authenticate::via` only rejects. Hand-written, section 7 | http/auth/middleware.rs:143 |
| `Option<Authenticated<User>>` | Does NOT compile. The shipped skill is wrong. Only `Inertia` is an optional extractor | http/inertia/mod.rs:386 |
| Soft-deleted users are guests | NO EQUIVALENT. `model::Users` finds trashed rows | fw/model/users.rs:76, 92 |
| `Gate::define`, ambient `auth()` or `request()->user()` in a service | NO EQUIVALENT. See 5.1 and 5.5 | |
| Route middleware list at run time (`gatherMiddleware`) | NO EQUIVALENT. `CurrentRoute` has handler, uri, params only | http/routing/table.rs:41 to 116 |

## 3. Shared contract (hand-written, same names everywhere)

| Item | Signature | Replaces |
|---|---|---|
| `crate::models::PersonalAccessToken` (new file `models/personal_access_token.rs`) | A `#[model]` struct. The table name `personal_access_tokens` is inferred (docs/models.md#table-and-column-names). Fields: `id: i64`, `tokenable_type: String`, `tokenable_id: i64`, `name: String`, `#[serde(skip)] token: String`, `abilities: Option<String>`, and `last_used_at`, `expires_at`, `created_at`, `updated_at` as `Option<Timestamp>`. `abilities_list(&self) -> Vec<String>` parses the JSON text and gives `[]` when it is null or invalid | Sanctum's model. `abilities` is a TEXT column. `Option<db::Json<Vec<String>>>` reads it too (SQLite: rust/tests/probe/auth.rs:141. MySQL takes a string column: sqlx-mysql-0.9.1/src/types/json.rs:18). But invalid JSON in one row then fails the read, where PHP gave `null`. Keep `Option<String>` |
| `crate::support::auth::sanctum::SanctumGuard` (new file `support/auth/sanctum.rs`) | `#[singleton] pub struct SanctumGuard;` with `impl RequestGuard` | The `sanctum` guard |
| `sanctum::resolve` | `async fn resolve(request: &Request) -> laravel::Result<Option<(PersonalAccessToken, User)>>` | Token branch of `Auth::guard('sanctum')->user()` |
| `sanctum::current_access_token` | `async fn current_access_token() -> laravel::Result<Option<PersonalAccessToken>>` | `$user->currentAccessToken()` when it is a `PersonalAccessToken`. `None` for a session user |
| `sanctum::create_token` | `async fn create_token(user: &User, name: &str, abilities: &[String], expires_at: Option<Timestamp>) -> laravel::Result<NewAccessToken>` | `$user->createToken($name, $abilities, $expiresAt)` |
| `sanctum::NewAccessToken` | `{ pub access_token: PersonalAccessToken, pub plain_text_token: String }` | `->accessToken`, `->plainTextToken` |
| `sanctum::TOKENABLE_TYPE` | `pub const TOKENABLE_TYPE: &str = "App\\Models\\User";` | `User::class` in `tokenable_type`. The app has no morph map |
| `sanctum::from_frontend` | `fn from_frontend(request: &Request) -> bool` | `EnsureFrontendRequestsAreStateful::fromFrontend`. The rule is in section 6 |
| `sanctum::has_session`, `sanctum::Stateless` | `fn has_session(request: &Request) -> bool` is `request.session().is_ok() && request.extension::<Stateless>().is_none()`. `#[derive(Clone, Copy)] pub struct Stateless;` is a request extension. `ensure_frontend_requests_are_stateful` sets it (section 7) | `$request->hasSession()`. PHP starts no session for an `/api` request that does not come from our pages. D1 (a) gives that request an empty one |
| `crate::support::auth::users::Users` (new file, D4) | `#[singleton] pub struct Users;` with `impl UserProvider` | Eloquent provider plus the SoftDeletes scope |
| `crate::support::auth::actor::Actor` | Fields `pub user: Option<User>` (17 uses in other units), `pub channel: &'static str`, `pub token_id: Option<i64>`. Constants `Actor::CHANNEL_SESSION` (`"session"`), `CHANNEL_BEARER`, `CHANNEL_AGENT`, `CHANNEL_SYSTEM`. `async fn from_request(request: &Request) -> laravel::Result<Actor>`: `request.user::<User>().await?`, then `sanctum::current_access_token().await?`, where a token gives `CHANNEL_BEARER` and `token_id: Some(token.id)`. `fn system(on_behalf_of: Option<User>) -> Actor`, `fn id(&self) -> Option<i64>`, `fn can(&self, capability: &str) -> bool`, `fn can_in_city(&self, capability: &str, city_id: Option<&str>) -> bool`, `fn is_super_admin(&self, agent_capability: &str) -> bool`. `from_agent`: see `mcp.md` | `Actor`. PORT NOTE: `from_request` is async and fallible |
| `User` methods (`models/user.rs`) | `to_auth_payload(&self) -> AuthPayload`, `is_super_admin(&self) -> bool`, `has_permission(&self, permission: &str) -> bool`, `has_any_permission(&self, permissions: &[impl AsRef<str>]) -> bool`, `effective_permissions(&self) -> Vec<String>`, `allowed_transit_cities(&self) -> Option<Vec<String>>`, `is_transit_scope_restricted(&self) -> bool`, `has_permission_in_city(&self, permission: &str, city_id: Option<&str>) -> bool`, `has_any_permission_in_city(&self, permissions: &[impl AsRef<str>], city_id: Option<&str>) -> bool` | The same methods. All sync, no query |
| `crate::http::middleware::module_capability_guard` | Two `#[middleware]` functions that return `laravel::Result<Response>`. `handle(auth: Auth<User>, request: Request, next: Next, alias: &'static str, perms: &'static [&'static str])` is the tagged guard of a route. `group(auth: Auth<User>, request: Request, next: Next, alias: &'static str)` is the bare alias of a group (D5). Also `pub const ANY: &str = "any";` and `pub const ALIASES: [(&str, &str); 16]` | `ModuleCapabilityGuard`. PHP read the alias from the route (`gatherMiddleware`). Rust gets it as a parameter |
| `crate::support::permissions::permission_catalogue` | A module, not a struct. `pub const TRANSIT_APPROVE: &str = "transit.approve";` for each constant, `all() -> Vec<&'static str>`, `for_module(module: &str) -> Vec<&'static str>`, `is_known(permission: &str) -> bool`, `label(permission: &str) -> String`, `groups()`, `group_meta()` | `PermissionCatalogue::X` becomes `permission_catalogue::X` |

`AuthPayload` is a `#[derive(Serialize)]` struct. Field order: `id`, `name`, `email`, `role`, `is_banned`, `avatar_url`, `permissions`, `effective_permissions`, `permission_scopes`, `transit_scope`, `settings`. `permission_scopes` is a `serde_json::Map`, so an empty value prints `{}`. `transit_scope` and `settings` are `Option` and print `null`. It is the one shape of the signed-in user: Inertia `auth.user`, `GET /api/v1/user`, the token responses, the account update. Other user shapes (the admin users list) are built by hand too. Never return `Json(user)`.

How `effective_permissions()` works (`app/Models/User.php:111`): take `permission_catalogue::all()`. A `superadmin`, or a user whose stored `permissions` contain `*`, gets the whole list. Every other user gets the catalogue entries that are in the stored list, in catalogue order. Unknown stored ids drop out. `has_permission` is `true` for a superadmin. For other users it is `true` when the stored list contains the id or `*`. The frontend reads `auth.user.effective_permissions` and never computes it.

`Users` implements the four required methods of `UserProvider` (http/auth/mod.rs:336) with `type User = User;`. `find(&self, id: &i64)` is `User::query().filter(User::id.eq(*id) & User::deleted_at.is_null()).first().await`. `find_for_login` returns `Ok(None)`, because the app has no password login. `update_remember_token(&self, user: &User, token: &str)` is `let id = user.id; db::query!("update users set remember_token = {token} where id = {id}").update().await?; Ok(())` with `use laravel::db;`. `update_password` is the same statement with `password = {password}`. Both are the framework's own example (http/auth/mod.rs:322 to 332). Raw SQL leaves `updated_at` alone, as PHP did for the remember token.

## 4. Wiring in `rust/src/app.rs` (coordinator file, auth lines only)

```rust
.with_auth(|auth, _| {
  auth.session::<Users>(); // D4. The skeleton has model::Users<User>.
})
.with_middleware(|middleware, _| {
  let csrf = PreventRequestForgery::new().except([
    "api/v1/transit/studio/routes",
    "api/v1/auth/google/token",
    "api/v1/guesswho/broadcasting/auth",
  ]);

  middleware.replace(EncryptCookies::except(["sz_theme", "sz_font"]));
  middleware.replace(csrf.clone());
  middleware.web(|web| {
    web.append((auto_login_dev_user::handle, end_banned_session::handle));
  });
  // D1: the api group gets a session, as Sanctum's statefulApi() gave it. The order matters.
  middleware.api(|api| {
    api.prepend((
      ensure_frontend_requests_are_stateful::handle,
      EncryptCookies::except(["sz_theme", "sz_font"]),
      StartSession,
      csrf,
      auto_login_dev_user::handle,
    ));
    api.append(end_banned_session::handle);
  });
})
```

Imports: `laravel::cookie::EncryptCookies`, `laravel::session::StartSession`, `laravel::http::middleware::PreventRequestForgery` (docs/csrf.md, docs/cookies.md, http/http/middleware/pipeline.rs:758, 795). `replace` only changes a group that already holds the type, so the api group gets its own copies. MCP routes go through `routing.routes(..)`: no group, no session (http/routing/files.rs:39).

## 5. Idiom tables

### 5.1 The user in a handler or a middleware

| PHP | Rust | Source |
|---|---|---|
| `$request->user()` used without a null check (the route has `auth`, `auth:sanctum` or `auth:web,sanctum`) | Argument `user: Authenticated<User>`. It derefs to `&User`. Use `Authenticated(user)` to own it, `Authenticated(mut user)` before `update!` | docs/authentication.md#retrieving-the-logged-in-user, http/auth/guard.rs:283 |
| `$request->user()` with a null check, `?->`, or `instanceof User` | Argument `auth: Auth<User>`, then `let user = auth.user().await?;` gives `Option<User>`. Keep the PHP null check | http/auth/guard.rs:377 |
| `$request->user()` where only a `&Request` exists (Inertia `share`, a helper) | `let user: Option<User> = request.user().await?;` | http/auth/request.rs:27 |
| `Auth::check()`, `Auth::id()`, `$user->getAuthIdentifier()` | `auth.check().await?`, `auth.id().await?`, `user.id` | http/auth/guard.rs:397, 406 |
| `$user->currentAccessToken() instanceof PersonalAccessToken` | `sanctum::current_access_token().await?.is_some()` | section 6 |
| `Actor::fromRequest($request)` | `Actor::from_request(&request).await?`. With `ValidRequest<T>`: `Actor::from_request(input.request()).await?` | section 3 |
| `auth()->id()`, `request()->user()` inside a service (2 places: `app/Services/Transit/StudioDrafts.php:199`, `app/Services/Users/UserRules.php:59`) | NO EQUIVALENT. Add a parameter and pass the user from the handler. Write a `PORT NOTE` and report it | |
| `$request->bearerToken()` (`DashboardController::updateAccount`, `MetricsController`) | `request.bearer_token()` gives `Option<&str>`. `!== null` becomes `.is_some()`. An empty token is `None` in Rust and `""` in PHP | http/http/request.rs:546 |

Rules. `Request`, `Valid<T>`, `ValidRequest<T>` and `Json<T>` read the body: use only one of them, as the last argument (http/routing/handler.rs:63). `Auth<User>`, `Authenticated<User>` and `Session` come before it. In a `#[middleware]` function the extracted arguments come before `request: Request, next: Next`, and parameters come after (macros/middleware.rs:26). The user is loaded once for each request. If PHP uses `$request->user()` without a null check on a route that has no guard at all, take `Auth<User>` and write `// TODO(port): PHP is a 500 for a guest here`. Imports: `Authenticated`, `Session`, `Request`, `Json` and `Redirect` come from `laravel::prelude::*`. `Auth` needs `use laravel::auth::Auth;` and `ValidRequest` needs `use laravel::validation::ValidRequest;`.

### 5.2 Login, logout, session

| PHP | Rust | Source |
|---|---|---|
| `Auth::login($user, true)` | `auth.login(&user).remember(true).await?;` It gives the session a new id and a new CSRF token | http/auth/guard.rs:484, 689, http/session/mod.rs:293 |
| `Auth::guard('web')->logout(); $request->session()->invalidate(); $request->session()->regenerateToken();` on a web route | `auth.logout().await?;` One call does all three and cycles the remember token | http/auth/guard.rs:528, docs/authentication.md#logging-out |
| The same three lines on a route that also accepts tokens | `deleteAccount`: `if sanctum::current_access_token().await?.is_none() { auth.logout().await?; }` because `logout()` on a token user cycles that user's remember token, and PHP did not. `apiLogout` has the branch already: `if let Some(access_token) = sanctum::current_access_token().await? { access_token.delete().await?; } else { auth.logout().await?; }` | http/auth/guard.rs:531 |
| `Auth::logout()` alone (`DevController::impersonate`) | `auth.logout().await?;` NO EQUIVALENT for a logout that keeps the other session data: Rust clears the session too. Write a `PORT NOTE` | http/auth/guard.rs:539 |
| `$request->hasSession()` | `sanctum::has_session(&request)`. Not `request.session().is_ok()`: under D1 (a) that is true for every `/api` request, and Pest tests then fail (section 9). Drop `&& $request->session()->isStarted()`: a Rust session is always started | section 3 |
| `session(['k' => $v])`, `$request->session()->get('k')` | Argument `session: Session`. `session.put("k", v);` and `session.get::<String>("k")` | docs/session.md#storing-data |
| `session(['url.intended' => $redirect])` | `session.put("url.intended", redirect);` The framework reads the same key | http/auth/mod.rs:159 |
| `redirect()->intended('/dashboard')` | `Redirect::intended(dashboard::index, ())`. The fallback is a handler, not a path | http/auth/redirect.rs:29 |
| `redirect('/')->withCookie(cookie('dev_role', $role, 60 * 24 * 30))` | `Redirect::to("/").with_cookie(Cookie::new("dev_role", role).max_age(30.days()))` with `use laravel::cookie::Cookie;` | docs/cookies.md#cookie-attributes |
| `$request->cookie('dev_role')` | `request.cookie("dev_role")` gives `Option<String>`, already decrypted | docs/cookies.md#reading-cookies |
| `$request->route()?->named('dev.impersonate')` | `request.route_is(dev::impersonate)` | http/routing/request.rs:49 |
| `config('app.env')` in `['local', 'staging']` and `env('AUTO_LOGIN_DEV', false) === true` | `let config = laravel::config();` then `matches!(config.app.env, Environment::Local \| Environment::Staging) && config.section::<AppSettings>().auto_login_dev` with `use laravel::config::app::Environment;`. The field is `#[env("AUTO_LOGIN_DEV", default = false)] pub auto_login_dev: bool` of `crate::config::app::AppSettings` (`core.md` section 11) | docs/configuration.md#your-own-config-sections, core/config/app.rs:97 |
| `$target->setRememberToken(Str::random(60)); $target->save();` (`UserModerationService::endAccess`) | `update!(target { remember_token: laravel::str::random(60) }).await?;` A `String` fills a `RememberToken` column | laravel-rust-database-0.1.3/src/model/write.rs:84 |
| `config('session.driver') === 'database'`, `config('session.table')`, `config('session.connection')` | With `let config = laravel::config();`: `config.session.driver == Driver::Database` and `use laravel::config::session::Driver;`, `config.session.table` (a `String`), `config.session.connection` (an `Option<String>`). With D2 (a) the table is `rs_sessions`. The driver fills its `user_id` | core/config/session.rs:19 to 43, fw/session/database.rs:85 |

The remember cookie is `remember_web`, encrypted, 400 days (http/auth/guard.rs:30, 726). Mark `handlers::auth::redirect_to_provider` with `#[laravel::auth::page(login)]`. It replaces the route name `login`: guests of `Authenticate` go to `/auth/google`, and a GET URL is kept for `Redirect::intended` (http/auth/middleware.rs:62 to 95). Mark no other page. Do not derive `MustVerifyEmail`: the app would refuse to serve without a `verify_email` page (http/auth/mod.rs:146). Port `AutoLoginDevUser` line by line with these rows. It takes `auth: Auth<User>` and runs in both groups after the session middleware (section 4). Its other methods are plain `pub` functions of the same module, because `handlers::dev`, `HandleInertiaRequests` (`inertia.md` section 15) and the tests call them. Use these signatures: `fn is_dev_mode() -> bool`, `fn presets() -> Vec<Preset>` with `#[derive(Serialize)] pub struct Preset { pub id: &'static str, pub label: &'static str, pub icon: &'static str }`, `fn names() -> Vec<&'static str>`, `fn resolve_role(request: &Request) -> &'static str` (always one of `names()`), `async fn ensure_dev_user(preset: &str) -> laravel::Result<User>`. `DEV_USERS` and `ENVIRONMENTS` stay `pub const`.

### 5.3 Route middleware

By the `PORTING.md` name rule, a middleware class becomes a module and its `handle` method keeps its name: `SuperAdmin::handle` is `#[middleware] pub async fn handle` in `http/middleware/super_admin.rs`.

| PHP | Rust | Source |
|---|---|---|
| `'auth'` (session only) | `Authenticate` from `laravel::auth` | docs/authentication.md#protecting-routes |
| `'auth:sanctum'`, `'auth:web,sanctum'` (session, then token) | `Authenticate::via::<SanctumGuard>()` | http/auth/middleware.rs:127 |
| `'api_user'` (token if present, guest allowed) | `resolve_api_user::handle` | section 7 |
| `'superadmin'`, `'agent_tokens'`, `FirstPartyAdminTransport::class`, `RequireApiToken::class` | `super_admin::handle`, `agent_tokens_access::handle`, `first_party_admin_transport::handle`, `require_api_token::handle` | docs/middleware.md#defining-middleware |
| `'transit_admin:transit.approve'` | `module_capability_guard::handle("transit_admin", &["transit.approve"])` | docs/middleware.md#middleware-parameters |
| `'transit_admin'` (bare, on the group) | `module_capability_guard::group("transit_admin")` with `// TODO(port): D5` on the line. `group` sends a guest away as `handle` does and lets a signed-in user pass | D5 |
| `'throttle:20,1'`, `'throttle:10,60'`, `'throttle:20,1,account-update'` | `Throttle::per_minute(20)`, `Throttle::per(10, 60.minutes())`, `Throttle::per_minute(20).bucket("account-update")`. Named limiters: see `core.md` | docs/rate-limiting.md#throttling-routes |
| `['auth:sanctum', 'throttle:60,1']` | `.middleware((Authenticate::via::<SanctumGuard>(), Throttle::per_minute(60)))`. Always write the guard first | docs/rate-limiting.md#how-requests-are-counted |

The two signatures of the guard are in section 3. A middleware with parameters is called in the route file: the macro makes a tuple struct of the parameters. A middleware without parameters is passed by name (macros/middleware.rs:69 to 85). `'x_admin:any'` is `&["any"]`.

Auth route limits (`routes/api.php:72` to `109`): `auth/google/token` 20 a minute, `auth/logout` 30, `auth/logout-devices` 10, `auth/token/refresh` 10, `user` 60, `PATCH account` 20 with bucket `account-update`, `account/avatar` 10, `DELETE account` 5 with bucket `account-delete`, `v1/admin/*` 120. `/auth/google`, the callback and `POST /logout` have none. Differences that `core.md` owns: Rust uses a token bucket, not a fixed window. PHP keeps one counter for each client across all `throttle:` routes without a prefix. Rust keeps one for each distinct limit.

### 5.4 Tokens

The plain token that the client holds is `<id>|<prefix><40 letters and digits><crc32b of the 40, 8 hex>`. The prefix is `SANCTUM_TOKEN_PREFIX`, default `sz_`. The `token` column holds the lowercase hex SHA-256 of everything after the first `|`. The lookup is by `id`, then a constant-time compare of the hash. A token without `|` is looked up by hash. Keep all of this and the tokens on the phones continue to work. Two kinds of token exist: `mobile` (a phone session) and agent tokens whose abilities are capability ids. An agent token authenticates only on `mcp` paths. A banned owner's token authenticates nowhere (`app/Support/Agents/TokenAbilities.php:38`).

| PHP | Rust |
|---|---|
| `$user->createToken($name, [TokenAbilities::MOBILE], $expiresAt)` | `sanctum::create_token(&user, name, &[token_abilities::MOBILE.to_owned()], Some(expires_at)).await?` |
| `$token->plainTextToken`, `$token->accessToken->expires_at` | `token.plain_text_token`, `token.access_token.expires_at` |
| `$accessToken->delete()` | `access_token.delete().await?` |
| `PersonalAccessToken::whereKey($id)->delete() !== 1` | `PersonalAccessToken::query().filter(PersonalAccessToken::id.eq(id)).delete().await? != 1` |
| `$user->tokens()` | `PersonalAccessToken::query().filter(PersonalAccessToken::tokenable_type.eq(sanctum::TOKENABLE_TYPE) & PersonalAccessToken::tokenable_id.eq(user.id))`, then `.get()` or `.delete()` |
| `$token->abilities ?? []`, `$token->getKey()`, `$token->tokenable` | `token.abilities_list()`, `token.id`, `User::find(token.tokenable_id).await?` with a trashed user treated as `None`. For a list (`->with('tokenable:..')`) run one query, `User::query().filter(User::id.is_in(ids) & User::deleted_at.is_null()).get().await?`, and match the owners by `id`. `'abilities' => $token->abilities` without `?? []` (`ApiTokenAdminController.php:185`) prints `null` for a NULL column: `token.abilities.as_ref().map(\|_\| token.abilities_list())` |
| `Sanctum::authenticateAccessTokensUsing(..)` in `AppServiceProvider::boot` | Inside `sanctum::authenticate`. Signature change: `token_abilities::authenticates(token: &PersonalAccessToken, owner: &User, on_mcp: bool) -> bool`. `is_mobile_token(token: Option<&PersonalAccessToken>) -> bool` keeps its shape |
| `config('sanctum.mobile_token_ttl_days')`, `token_prefix`, `expiration`, `stateful` | `crate::config::sanctum::Sanctum`, a `#[derive(Clone, Section)]` struct: `#[env("SANCTUM_MOBILE_TOKEN_TTL_DAYS", default = 90)] pub mobile_token_ttl_days: i64`, `#[env("SANCTUM_TOKEN_PREFIX", default = "sz_")] pub token_prefix: String`, `#[env("SANCTUM_EXPIRATION")] pub expiration: Option<i64>`, `#[env("SANCTUM_STATEFUL_DOMAINS", separator = ",")] pub stateful: Vec<String>`. Read it with `laravel::config().section::<Sanctum>()` |

### 5.5 Roles, permissions, authorization

| PHP | Rust |
|---|---|
| `$this->policy->authorize($actor, GovAppPolicy::EDIT)` (throws `ActionNotAllowed`, 403) | `gov_app_policy::authorize(&actor, gov_app_policy::EDIT)?;` A class without state is a module. The error type carries status 403 (`core.md`, errors) |
| `$actor->can($cap)`, `$actor->isSuperAdmin($cap)`, `$actor->canInCity($cap, $city)` | `actor.can(cap)`, `actor.is_super_admin(cap)`, `actor.can_in_city(cap, city)` |
| `$user->isSuperAdmin()`, `$user->hasPermission(PermissionCatalogue::USERS_BAN)` | `user.is_super_admin()`, `user.has_permission(permission_catalogue::USERS_BAN)` |
| `if (! $user \|\| ! $this->overview->canAccess($user)) { abort(403); }` | `let Some(user) = user.filter(\|user\| overview.can_access(user)) else { laravel::abort!(403); };` One statement keeps the test and leaves a `User`, not an `Option`. When the test awaits, write `let Some(user) = user else { laravel::abort!(403); };` and then the `if`. The body of a bare `abort(403)` is in `core.md` section 8 |
| `abort(403, 'لا تملك صلاحية تنفيذ هذا الإجراء')` | `laravel::abort!(403, "لا تملك صلاحية تنفيذ هذا الإجراء");` The handler returns `laravel::Result<..>` (docs/errors.md#http-errors) |
| `abort(401, 'سجل الدخول للمتابعة')` | `laravel::abort!(401, "سجل الدخول للمتابعة");` |
| `Gate::define('viewApiDocs', fn (User $user) => $user->isSuperAdmin())` | NO EQUIVALENT (no gate registry). The one caller is Scramble's `RestrictedDocsAccess` (`vendor/dedoc/scramble/src/Http/Middleware/RestrictedDocsAccess.php:9`): pass in `local`, else pass a superadmin, else `abort(403)`. The docs unit (`mcp.md`) writes that test in its own middleware: `if !laravel::config().app.env.is_local() && !auth.user().await?.is_some_and(\|user\| user.is_super_admin()) { laravel::abort!(403); }`. Do not use `super_admin::handle` there: it has no `local` pass and it answers JSON |
| The `superadmin` role | A string in `users.role`: `superadmin` or `user`. `SUPERADMIN_EMAIL` sets it at Google sign-in (`GoogleAccounts::resolve`). A superadmin passes every `has_permission`, has the whole catalogue, and has no transit scope. A banned superadmin passes nothing through `Actor` |

### 5.6 Refusals: redirect or JSON

| Case | PHP | Rust |
|---|---|---|
| Guest on `Authenticate` or `Authenticated<User>`, browser | Redirect to `route('login')` | Redirect to the `login` page. Automatic |
| The same, when the request expects JSON or the route is in the api group | `401 {"message":"Unauthenticated."}` | The same body. Automatic (http/auth/middleware.rs:47 to 84, http/routing/request.rs:13) |
| A middleware that sends a guest to log in (`ModuleCapabilityGuard`) | `redirect()->guest(route('login'))` | `return Authenticate.handle(request, next).await;` The framework does not export its `unauthenticated` error (fw/auth/mod.rs:57). `handle` is a method of the trait `laravel::http::Middleware`. Inside a `#[middleware]` function the trait is in scope already. Do not import it there: the import is unused and fails `clippy -D warnings` (rust/src/probe/auth.rs:229, which overrules the import list of `core.md` section 9). In every other function (a helper, a handler) add `use laravel::http::Middleware;` |
| Explicit JSON refusal in a middleware or a handler (15 with 401, 17 with 403) | `response()->json(['message' => 'Unauthorized'], 403)` | `return Ok(Json(json!({ "message": "Unauthorized" })).with_status(403));` (http/http/into_response.rs:78) |
| JSON or redirect test | `$request->expectsJson() \|\| $request->is('api/*')` | `request.expects_json() \|\| request.resembles("api/*")` |

PHP answers a redirect for an Inertia visit to an `/api` path. Rust answers JSON for every route of the api group. `ApiErrorShape` adds `code` in both apps (`core.md`).

### 5.7 Google login

| Socialite | Laravel Rust | Source |
|---|---|---|
| `Socialite::driver('google')->redirect()` | `social::redirect(Provider::GOOGLE)` with `use laravel::auth::social::{self, Provider};`. It returns `laravel::Result<Redirect>`. An Inertia visit gets 409 with `X-Inertia-Location` | fw/auth/social/mod.rs:308, 438 |
| `try { $googleUser = Socialite::driver('google')->user(); } catch (\Exception $e) { return redirect('/?error=auth_failed'); }` | `let Ok(google_user) = social::user(Provider::GOOGLE).await else { return Ok(Redirect::to("/?error=auth_failed")); };` It panics on a route without a session | fw/auth/social/mod.rs:463 |
| State in the session | State and PKCE in the session key `social.google`. Each callback works once | fw/auth/social/mod.rs:400, 512, 645 |
| `getId()`, `getName()`, `getAvatar()` | `google_user.id` (claim `sub`), `.name`, `.avatar` (claim `picture`), the last two `Option<String>`. They come from the ID token, not from userinfo | fw/auth/social/providers.rs:28 to 46 |
| `getEmail()` | `google_user.email.as_ref().map(\|email\| email.address.as_str())`. The source does not check that Google verified the address. Do not use `verified_email()` | fw/auth/social/mod.rs:193, 207 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URL` | The same first two. The third is `GOOGLE_REDIRECT_URI`. Unset means `/auth/google/callback`, which is the PHP route | core/config/social.rs:105 |

`POST /api/v1/auth/google/token` is not social login. Port `AuthController::googleToken` line by line with the HTTP client (`services.md`).

### 5.8 Hashing

| PHP | Rust | Source |
|---|---|---|
| `Hash::make($plain)`, `bcrypt($plain)` | `laravel::hash::make(plain).await?` gives a `PasswordHash`. Pass it to `create!` or `update!` | docs/hashing.md#hashing-passwords |
| `bcrypt(str()->random(16))` | `laravel::hash::make(laravel::str::random(16)).await?` | docs/strings.md#random-strings-and-identifiers |
| `'password' => 'hashed'` cast, `$hidden`, `extends Authenticatable` | `#[model] #[derive(Authenticatable)] pub struct User` with the fields `#[serde(skip)] pub password: PasswordHash` and `#[serde(skip)] pub remember_token: Option<RememberToken>`. Imports: `laravel::auth::{Authenticatable, RememberToken}`, `laravel::hash::PasswordHash`. Without the derive `Auth<User>` and `impl UserProvider for Users` do not compile. `create!` and `update!` hash a `String` or `&str` given to `password`. So pass the `PasswordHash` of `hash::make` itself, never `hash.as_str()`: that stores a hash of the hash | docs/authentication.md#your-user-type, http/auth/mod.rs:257, 338, laravel-rust-database-0.1.3/src/model/write.rs:82, 208 |

## 6. The Sanctum guard (`rust/src/support/auth/sanctum.rs`, no PHP file in `app/`)

```rust
const CURRENT_ACCESS_TOKEN: &str = "sanctum.current_access_token";

#[singleton]
pub struct SanctumGuard;

impl RequestGuard for SanctumGuard {
  type User = User;

  async fn user(&self, request: &Request) -> laravel::Result<Option<User>> {
    // config('sanctum.guard') is ['web']: the session user wins over a bearer token.
    if request.session().is_ok()
      && let Some(user) = request.user::<User>().await?
    {
      return Ok(Some(user));
    }
    let Some((token, user)) = resolve(request).await? else {
      return Ok(None);
    };
    // Only the id. Hidden context values travel into queued jobs, so the plain token must never go here.
    context::add_hidden(CURRENT_ACCESS_TOKEN, token.id);
    Ok(Some(user))
  }
}
pub async fn resolve(request: &Request) -> laravel::Result<Option<(PersonalAccessToken, User)>> {
  let Some(bearer) = request.bearer_token() else {
    return Ok(None);
  };
  authenticate(bearer.to_owned(), request.resembles("mcp") || request.resembles("mcp/*")).await
}
/// One lookup and one `last_used_at` write for each request, however often it is asked.
#[laravel::once]
async fn authenticate(bearer: String, on_mcp: bool) -> laravel::Result<Option<(PersonalAccessToken, User)>> {
  let Some(mut token) = find_token(&bearer).await? else {
    return Ok(None);
  };
  if token.tokenable_type != TOKENABLE_TYPE || expired(&token) {
    return Ok(None);
  }
  // Eloquent's `tokenable` relation applied the SoftDeletes scope: a trashed owner does not authenticate.
  let Some(user) = User::find(token.tokenable_id).await?.filter(|user| user.deleted_at.is_none()) else {
    return Ok(None);
  };
  if !token_abilities::authenticates(&token, &user, on_mcp) {
    return Ok(None);
  }
  update!(token { last_used_at: laravel::now() }).await?;
  Ok(Some((token, user)))
}
/// `PersonalAccessToken::findToken` and `Guard::isValidBearerToken`.
async fn find_token(bearer: &str) -> laravel::Result<Option<PersonalAccessToken>> {
  let Some((id, plain)) = bearer.split_once('|') else {
    return PersonalAccessToken::first_where(PersonalAccessToken::token.eq(php::sha256_hex(bearer))).await;
  };
  if !id.bytes().all(|byte| byte.is_ascii_digit()) || plain.is_empty() || plain == "0" {
    return Ok(None);
  }
  let Ok(id) = id.parse::<i64>() else {
    return Ok(None);
  };
  let token = PersonalAccessToken::find(id).await?;
  Ok(token.filter(|token| php::hash_equals(&token.token, &php::sha256_hex(plain))))
}
pub async fn current_access_token() -> laravel::Result<Option<PersonalAccessToken>> {
  let Some(id) = context::get_hidden::<i64>(CURRENT_ACCESS_TOKEN) else {
    return Ok(None);
  };
  laravel::once_for(id, async |id: i64| PersonalAccessToken::find(id).await).await
}
```

Imports: `laravel::auth::RequestGuard`, `laravel::container::singleton`, `laravel::context`, `laravel::model::{create, update}`, `laravel::prelude::*`, `crate::config::sanctum::Sanctum`, `crate::models::{PersonalAccessToken, User}`, `crate::support::agents::token_abilities`, `crate::support::php`. `php::sha256_hex`, `php::hash_equals` (PHP `hash_equals`, constant time) and `php::crc32` are the shared helpers of `crates.md` section 4. Do not write a second copy. Do not import `subtle`, `crc` or `crc32fast` in this file: a crate in `Cargo.lock` is importable only after `Cargo.toml` names it (`crates.md` section 2). Also in this file, each a port of `vendor/laravel/sanctum/src`:

- `fn expired(token: &PersonalAccessToken) -> bool` (`Guard.php:127`): `token.expires_at.is_some_and(|at| at.is_past()) || laravel::config().section::<Sanctum>().expiration.is_some_and(|minutes| token.created_at.is_some_and(|at| at.plus(minutes.minutes()).is_past()))`. `is_past`, `plus` and `minutes` come from the prelude (core/time/dates.rs:249, 286). `SANCTUM_EXPIRATION` is unset by default. A NULL `created_at` counts as not expired. PHP fails on it.
- `from_frontend` (`Http/Middleware/EnsureFrontendRequestsAreStateful.php:73`). Take the `referer` header, or `origin` when `referer` is missing or empty. No value gives `false`. Then `value.replacen("https://", "", 1).replacen("http://", "", 1)`, and add a `/` at the end when there is none. The list is `Sanctum.stateful` without its empty entries. When that is empty, the list is `localhost`, `localhost:3000`, `127.0.0.1`, `127.0.0.1:8000`, `::1`, the host and port of `config.app.url`, and the host and port of the request. Both are the text after `://` up to the next `/`: of `config.app.url` (a `String`, core/config/app.rs:31) and of `request.origin()`. The answer is `true` when `value.resembles(&format!("{}/*", entry.trim()))` holds for one entry (`config/sanctum.php:10`, core/str/mod.rs:194, http/http/request.rs:447).
- `create_token` (`HasApiTokens.php:60`). `let config = laravel::config();` then `let prefix = &config.section::<Sanctum>().token_prefix;` (bind the `Arc` first) then `let entropy = laravel::str::random(40);` then `let plain = format!("{prefix}{entropy}{:08x}", php::crc32(&entropy));` then `let access_token = create!(PersonalAccessToken { tokenable_type: TOKENABLE_TYPE, tokenable_id: user.id, name, token: php::sha256_hex(&plain), abilities: serde_json::to_string(abilities)?, expires_at }).await?;` (the probe compiles this `create!` shape, rust/src/probe/auth.rs:158). The plain token is `format!("{}|{plain}", access_token.id)`.

Sources: `RequestGuard` (http/auth/mod.rs:490), `bearer_token` (http/http/request.rs:546), hidden context (docs/context.md#hidden-values, core/context/values.rs:61), `#[laravel::once]` and `once_for` (docs/context.md#memoizing-with-once, fw/lib.rs:366), `first_where`, `find`, `update!` (docs/models.md#retrieving-models). `Authenticate::via` skips the guard when the request already has a user, as with `acting_as` (http/auth/middleware.rs:145). The guard and `resolve_api_user` test `request.session().is_ok()` on purpose, not `has_session`: the test only keeps `request.user()` away from the 500 of gotcha 1, and a `Stateless` session holds no user.

## 7. Stateful API and CSRF

| Topic | Sanctum and Laravel 13 | Laravel Rust 0.1.3 |
|---|---|---|
| Session on `/api` | Only when `Referer` or `Origin` is a stateful host | Never. D1 adds it for every request. The middleware below drops the cookies of other callers and marks them `Stateless` |
| CSRF pass rule | `Sec-Fetch-Site: same-origin` passes without a token. Otherwise a token. Pinned by `tests/Feature/AdminApiRoutesTest.php:144` to `170` | The same: `GET`, `HEAD`, `OPTIONS` pass, same-origin passes, otherwise a `_token` field, `X-CSRF-TOKEN`, or `X-XSRF-TOKEN` (http/session/forgery.rs:90 to 134) |
| `XSRF-TOKEN` cookie | Encrypted, readable by scripts | The same. It is set on every response of a group that has the middleware. `X-XSRF-TOKEN` is decrypted, as axios and Inertia send it (http/session/forgery.rs:159 to 184) |
| Failure | 419 `CSRF token mismatch.` | The same status and message (http/session/forgery.rs:152) |
| Cookie encryption | AES-256-CBC with `APP_KEY` | The same format. A PHP cookie decrypts in Rust with the same key (http/cookie/mod.rs:211, 276) |
| Session payload, remember cookie | PHP `serialize`, cookie `remember_web_<sha1>` | JSON, cookie `remember_web`. NOT compatible. Every browser user signs in again once at cutover |

```rust
// rust/src/http/middleware/ensure_frontend_requests_are_stateful.rs. First in the api group.
#[middleware]
pub async fn handle(mut request: Request, next: Next) -> Response {
  if sanctum::from_frontend(&request) {
    return next.run(request).await;
  }
  // Not from our pages: no cookies in, no cookies out. PreventRequestForgery passes a same-origin request, and a
  // request without cookies has no session to forge. The mark makes `sanctum::has_session` answer false.
  request.extensions_mut().insert(sanctum::Stateless);
  request.headers_mut().remove(header::COOKIE);
  request.headers_mut().insert("sec-fetch-site", HeaderValue::from_static("same-origin"));

  let mut response = next.run(request).await;
  response.headers_mut().remove(header::SET_COOKIE);
  response
}

// rust/src/http/middleware/resolve_api_user.rs
#[middleware]
pub async fn handle(request: Request, next: Next) -> laravel::Result<Response> {
  let has_session_user = request.session().is_ok() && request.user::<User>().await?.is_some();

  if !has_session_user && sanctum::resolve(&request).await?.is_some() {
    return Authenticate::via::<SanctumGuard>().handle(request, next).await;
  }
  Ok(next.run(request).await)
}
```

Imports: `laravel::http::{HeaderValue, Middleware, Next, header, middleware}`, `laravel::auth::Authenticate`, `laravel::prelude::*`, `crate::models::User`, `crate::support::auth::sanctum::{self, SanctumGuard}`. `Response` derefs to the `http` response, so `headers_mut()` works (http/http/response.rs:85). `extensions_mut()` is http/http/request.rs:702. A call to `handle` on a framework middleware is the documented way to delegate (docs/rate-limiting.md#choosing-a-limit-for-each-request). The forged `sec-fetch-site` relies on http/session/forgery.rs:92. Check it again at each framework upgrade. The four tests at `tests/Feature/AdminApiRoutesTest.php:144` to `170` are the acceptance contract of this section.

## 8. Gotchas that break silently

1. `Auth<User>`, `Authenticated<User>` and `Session` answer 500 on a route with no session and no guard user (http/auth/guard.rs:339 to 358). That is every route outside the web and api groups, and every route that PHP declares `withoutMiddleware('web')`.
2. The Rust `database` session driver writes `last_activity` as a timestamp (fw/session/database.rs:65, 89). The PHP table has `integer('last_activity')`. SQLite accepts it, and tests use the `memory` driver, so the suite stays green. On MySQL the write fails or the read never matches (the type mismatch is verified, the failure mode is UNVERIFIED). DECISION NEEDED D2.
3. Both apps name the session cookie `syrian_zone_session` (core/config/session.rs:71 to 76) and both can decrypt it. On one host they overwrite each other's session. Set `SESSION_COOKIE` for the Rust app while both run.
4. The session stores a fingerprint of the password hash (http/auth/guard.rs:836). Every write to `users.password` logs that user out everywhere. `UserAdminService::update` and the account purge write it.
5. Middleware run in written order: global, group, route groups, route (docs/middleware.md#ordering). PHP sorted by a priority list. Where a group `throttle` wraps a route-level `api_user`, the Rust throttle counts by IP. Move the guard to the group or flag it. PHP in fact ran `Authenticate` and `ThrottleRequests` before `AutoLoginDevUser` and `EndBannedSession` on every guarded route: the two `prependToPriorityList(Authenticate::class, ..)` calls (`bootstrap/app.php:57`, `61`) name a class that is not in the priority list, so both went to its end (`vendor/laravel/framework/src/Illuminate/Foundation/Http/Kernel.php:487`, measured with `Router::gatherRouteMiddleware`). Section 4 runs both before the route guards, which is what the PHP comment wanted. The answers are the same, with one difference: dev auto-login now also works on the first request to a guarded route. Write a `PORT NOTE` in both files. A route guard also runs inside `SecurityHeaders` and `HandleInertiaRequests` now. PHP ran `Authenticate` before those two.
6. `acting_as` does not log in to the session and does not run the guard (fw/testing/request.rs:384). So `current_access_token()` is `None` and the `Actor` channel is `session`, as with Pest `actingAs`.
7. `auth.user()` returns the guard user after `Authenticate::via` ran. Only in a group middleware, before any route guard, is it the session user.
8. `Redirect::to("/path")` sends a relative `Location`. PHP sent an absolute URL. See `core.md`.
9. `session.put("a.b", v)` nests the value under `a`. `request.cookie(..)` returns the decrypted value only where `EncryptCookies` ran.
10. `User` derives `Serialize` through `#[model]`. A `PasswordHash` or `RememberToken` field without `#[serde(skip)]` does not compile.
11. `#[middleware]` finds its arguments by type name: they must be spelled `Request` and `Next` (macros/middleware.rs:28).
12. `#[model]` makes an associated constant for each field (`User::email`), so a method of a model cannot have the name of a field. That is why the token has `abilities_list()` (laravel-rust-model-macros-0.1.3/src/model.rs:516).

## 9. Tests

See `testing.md`. Facts from this topic: `$this->actingAs($user)` (1016 uses) becomes `.acting_as(&user)` on each request. It is not sticky. `withToken($plain)` (45 uses) becomes `.token(plain)` and runs the real guard (fw/testing/request.rs:218). The test client sends `Sec-Fetch-Site: same-origin`, so CSRF passes (fw/testing/request.rs:169). With D1 a request to `/api` without `Referer` is stateless: use `.from("/")` when a test carries session cookies to `/api`. `acting_as` works without it, and `sanctum::has_session` is then `false`, as `hasSession()` was in Pest. Four assertions depend on that: a banned `actingAs` user on `/api` must get the 403 message of the handler, not the one of `EndBannedSession` (`tests/Feature/PlacesTest.php:369`, `UnifiedDashboardTest.php:32`, `Transit/TransitHardeningTest.php:251`, `255`). `assert_authenticated()` and `assert_guest()` read the session only.

## 10. Decisions for the coordinator

| Id | Decision | Options |
|---|---|---|
| D1 | How `/api` gets the browser session | (a) Sections 4 and 7 as written. Every row assumes it. Cost: `StartSession` reads and writes the store for each request (http/session/middleware.rs:141, 177), so each stateless call (a phone, a crawler, an attacker) makes one throwaway session. (b) No session on `/api`: the web client stops working. (c) A session only for our pages, as Sanctum did: three wrappers in the api group, each `if sanctum::from_frontend(&request) { X.handle(request, next).await } else { Ok(next.run(request).await) }`, for `EncryptCookies`, `StartSession` and the CSRF check. No throwaway session, no forged header, no `Stateless` mark. But `Auth<User>`, `Authenticated<User>` and `Session` then answer 500 for a guest on a stateless call (gotcha 1). Every guest-allowed `/api` handler and both group middleware must then read the user with `if request.authenticated().await? { request.user().await? } else { None }` (http/auth/request.rs:46, http/auth/mod.rs:640), and 5.1, 5.2 and section 11 change |
| D2 | Session store | (a) `SESSION_TABLE=rs_sessions` with a Rust-only migration from docs/session.md#the-database-session-table, recommended. (b) The `redis` feature. (c) The `cookie` driver: no write for stateless API calls, but a 4 KB limit and no server-side revoke. With (a) and (b) every stateless API call writes one session |
| D3 | Cutover | Sessions and remember cookies do not carry over. Mobile tokens do |
| D4 | Soft-deleted users | (a) The hand-written `Users` provider, recommended (fw/model/users.rs:76). (b) Keep `model::Users<User>` and log trashed users out in a group middleware |
| D5 | Bare `x_admin` on a group | PHP denies a route with no tag at run time, and `ModuleCapabilityRoutesTest` reads the tags. Rust cannot see sibling middleware, and `RouteInfo.middleware` holds type names only (http/routing/table.rs:160). (a) The bare call has its own middleware type, `module_capability_guard::group`, so a test over `app.routes()` can require `..::handle` wherever `..::group` is present. Recommended, and sections 3 and 5.3 write it. (b) One type with empty `perms`: a route without a tag is open to every signed-in user and no test sees it. In both cases the tag values cannot be tested from the route table. A wrong tag becomes a compile error only if the route files pass `permission_catalogue` constants in place of string literals |
| D6 | `GOOGLE_REDIRECT_URL` | Rename it to `GOOGLE_REDIRECT_URI` in the Rust env, or leave it unset |
| D7 | New files without a PHP source in `app/` | `models/personal_access_token.rs`, `support/auth/sanctum.rs`, `support/auth/users.rs`, `http/middleware/ensure_frontend_requests_are_stateful.rs`. Each needs a unit. Their source is `vendor/laravel/sanctum/src` and this appendix. `config/sanctum.rs` has a source: `config/sanctum.php` (5.4) |

## 11. Worked example: `app/Http/Middleware/EndBannedSession.php` to `rust/src/http/middleware/end_banned_session.rs`

```rust
use laravel::auth::Auth;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use serde_json::json;

use crate::models::User;
use crate::support::auth::sanctum;

/// End the session of a user who has been banned since signing in.
///
/// Login refuses banned users, but a session (and its ~400-day remember-me
/// cookie) that was already open outlived the ban, so a ban took effect only
/// when the user next signed in. This runs wherever a session exists, web and
/// first-party API alike, and answers the request itself instead of letting it
/// continue as a guest: it can then never run after `auth` and leave a
/// handler holding a user who is no longer there.
///
/// Bearer tokens are covered separately, in `support::auth::sanctum`, where a
/// banned owner's token does not authenticate.
#[middleware]
pub async fn handle(auth: Auth<User>, request: Request, next: Next) -> laravel::Result<Response> {
  // PORT NOTE: `hasSession()`. The `Auth<User>` argument needs a session object before this line, so register this
  // only in the web and api groups. An /api request from elsewhere has an empty session that PHP did not start (D1).
  if !sanctum::has_session(&request) {
    return Ok(next.run(request).await);
  }

  // PORT NOTE: `Auth::guard('web')->user()`. In a group, before any route guard, `auth.user()` is the session user.
  let user = auth.user().await?;

  if user.is_none_or(|user| !user.is_banned) {
    return Ok(next.run(request).await);
  }

  // PORT NOTE: `logout()` also invalidates the session and makes a new CSRF token: the two session calls are gone.
  auth.logout().await?;

  if request.expects_json() || request.resembles("api/*") {
    return Ok(Json(json!({ "message": "تم حظر حسابك." })).with_status(403));
  }

  Ok(Redirect::to("/?error=banned").into_response())
}

// PORT STATUS
//   source:     app/Http/Middleware/EndBannedSession.php (47 lines)
//   confidence: medium
//   todos:      0
//   notes:      the extracted Auth<User> answers 500 on a route without a session. Redirect::to sends a relative Location.
```
