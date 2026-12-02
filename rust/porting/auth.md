# Appendix: auth

Sessions, API tokens, Google login, roles and permissions. Read `PORTING.md`, `DECISIONS.md` (section Auth) and `verified.md` section 12 first. Section 3 fixes the names that other units call. Use them exactly.

Citations: `docs/` is the docs folder of the `laravel-rust-0.1.3` crate. `fw/` is `laravel-rust-0.1.3/src/`. `http/` is `laravel-rust-http-0.1.3/src/`. `core/` is `laravel-rust-core-0.1.3/src/`. `macros/` is `laravel-rust-http-macros-0.1.3/src/`. `V n` is section n of `verified.md` (compiled and run in CI). Sanctum facts are from `vendor/laravel/sanctum` 4.3.3 (`Guard.php`, `PersonalAccessToken.php`, `HasApiTokens.php`, `Http/Middleware/EnsureFrontendRequestsAreStateful.php`). In a table cell, `\|` stands for `|`.

## 1. What the app uses (measured in `app/` and `routes/`)

| PHP idiom | Count | Note |
|---|---|---|
| `Actor::fromRequest($request)`, then `$policy->authorize($actor, CAP)` and its variants | 141, 153 | The main authorization path. `app/Services/GovApps/GovAppPolicy.php:30` |
| `$request->user()` | 98 (75 in controllers) | `app/Http/Controllers/AuthController.php:206` |
| Module guard tags `'x_admin:cap'`, bare `'x_admin'` | 171, 27 | `routes/web.php:438` to `441`. 156 of them are in `routes/admin.php`, which runs in the api group behind `auth:sanctum` |
| `is_banned` | 57 | `app/Http/Middleware/EndBannedSession.php:33` |
| `isSuperAdmin(`, `hasPermission(`, `allowedTransitCities(` | 35, 20, 21 | `app/Models/User.php:79` to `167`, `app/Support/Auth/Actor.php:100` |
| `'auth:sanctum'`, `'auth:web,sanctum'`, `'auth'`, `'api_user'` | 9, 2, 3, 6 | `routes/api.php:92`, `routes/web.php:382`, `routes/admin-console.php:6`, `routes/api.php:147` |
| `abort(403`, `abort(401` | 9, 2 | `app/Http/Controllers/TransitStudioController.php:30` |
| `currentAccessToken()`, `createToken(` | 8, 2 | `app/Support/Auth/Actor.php:43`, `app/Services/Auth/MobileTokenIssuer.php:24` |
| `Auth::login`, `logout()`, `Socialite::` | 3, 5, 2 | `app/Http/Controllers/AuthController.php:34` to `67`, `DevController.php:23` |
| `Hash::make`, `bcrypt(` | 5 | `app/Services/Account/GoogleAccounts.php:102` |
| `Gate::define` | 1 | `app/Providers/ApiDocumentationServiceProvider.php:123` |
| `ActionNotAllowed` (the 403 of a policy) | 226 | `app/Exceptions/ActionNotAllowed.php`. A `DomainActionException` (`core.md` section 2) |
| Laravel policies, `can:`, `$this->authorize()` of the base controller, `guest`, `verified`, password login, password reset | 0 | Do not port what the app does not use |

The 15 `*Policy` classes in `app/Services` are plain classes without a constructor that take an `Actor`. They are not Laravel policies. Each is a module of free functions (`DECISIONS.md`, Structure). Do not use `#[policy]` (V 12.3) for them.

## 2. What Laravel Rust 0.1.3 has and lacks

| Need | Framework | Source |
|---|---|---|
| Session guard, remember cookie, login, logout | Yes | V 12.1, http/auth/guard.rs |
| Google OAuth redirect and callback | Yes, `laravel::auth::social`. Not probed (V 18) | docs/social-login.md, fw/auth/social/mod.rs |
| bcrypt | Yes. `check` accepts `$2y$`, `$2b$`, `$2a$`, so the stored hashes verify as they are | core/hash/mod.rs:90 |
| Sanctum personal access tokens | NO EQUIVALENT. Only the `RequestGuard` trait. Hand-written, section 6 | V 12.4, V 16 |
| Sanctum stateful API (session and CSRF on `/api` for our own pages only) | NO EQUIVALENT. The `api` group is empty. Hand-written `WhenStateful`, section 7 | http/defaults.rs:26, V 12.6 |
| Optional token auth (`api_user`) | NO EQUIVALENT. `Authenticate::via` only rejects. Hand-written, section 7 | V 12.5 |
| `Option<Authenticated<User>>` | Does NOT compile (E0277). Use `Auth<User>` | V 0 trap 3, V 16 |
| `Auth<User>`, `Authenticated<User>`, `Session` on a route without a session and without a guard user | A 500, also for a guest | V 12.5, http/auth/guard.rs:353 |
| Soft-deleted users are guests | NO EQUIVALENT. `model::Users` finds trashed rows. Hand-written `Users`, section 3 | fw/model/users.rs:75 to 91 |
| `Gate::define`, ambient `auth()` or `request()->user()` in a service | NO EQUIVALENT. See 5.1 and 5.5 | V 12.3, V 16 |
| Route middleware list at run time (`gatherMiddleware`) | NO EQUIVALENT | http/routing/table.rs |

## 3. Shared contract (hand-written, same names everywhere)

The coordinator's foundation units write these files first (`DECISIONS.md`, shared files). Every other unit calls them.

| Item | Signature | Replaces |
|---|---|---|
| `crate::models::PersonalAccessToken` (`models/personal_access_token.rs`) | The `#[model]` struct of V 12.4, field for field: `abilities: Option<db::Json<Vec<String>>>`, `#[serde(skip)] token: String`, the four timestamps `Option<Timestamp>`. Plus `abilities_list(&self) -> Vec<String>`: `self.abilities.as_ref().map(\|abilities\| abilities.0.clone()).unwrap_or_default()` | Sanctum's model. PORT NOTE: a row with invalid JSON in `abilities` fails the read. PHP gave `null`. Sanctum only writes valid JSON |
| `crate::support::auth::sanctum::SanctumGuard` (`support/auth/sanctum.rs`) | `#[singleton] pub struct SanctumGuard;` with `impl RequestGuard` (V 12.4 `TokenGuard` shape) | The `sanctum` guard |
| `sanctum::resolve` | `async fn resolve(request: &Request) -> laravel::Result<Option<(PersonalAccessToken, User)>>` | Token branch of `Auth::guard('sanctum')->user()` |
| `sanctum::optional_user` | `async fn optional_user(request: &Request) -> laravel::Result<Option<User>>`. Body: `if !request.authenticated().await? { return Ok(None); } request.user::<User>().await`. `authenticated()` answers `false` without a session and without a guard user, so this never hits the 500 (http/auth/request.rs:46, http/auth/mod.rs:640 to 655). UNVERIFIED by a compiler | `$request->user()` on an `/api` route that may be stateless |
| `sanctum::current_access_token` | `async fn current_access_token() -> laravel::Result<Option<PersonalAccessToken>>`. `None` for a session user and for `acting_as` | `$user->currentAccessToken()` when it is a `PersonalAccessToken` |
| `sanctum::create_token` | `async fn create_token(user: &User, name: &str, abilities: &[String], expires_at: Option<Timestamp>) -> laravel::Result<NewAccessToken>` | `$user->createToken($name, $abilities, $expiresAt)` |
| `sanctum::NewAccessToken` | `pub struct NewAccessToken { pub access_token: PersonalAccessToken, pub plain_text_token: String }` | `->accessToken`, `->plainTextToken` |
| `sanctum::TOKENABLE_TYPE` | `pub const TOKENABLE_TYPE: &str = "App\\Models\\User";` (V 12.4) | `User::class` in `tokenable_type`. The app has no morph map |
| `sanctum::from_frontend` | `fn from_frontend(request: &Request) -> bool`. The rule is in section 6 | `EnsureFrontendRequestsAreStateful::fromFrontend` |
| `crate::http::middleware::when_stateful::WhenStateful` | `pub struct WhenStateful<M>(pub M);` with `impl<M: Middleware> Middleware`. Section 7 | Sanctum `statefulApi()` |
| `crate::support::auth::users::Users` (`support/auth/users.rs`) | `#[singleton] pub struct Users;` with `impl UserProvider`. The container resolves the provider, so `#[singleton]` is required (http/auth/mod.rs:438) | Eloquent provider plus the SoftDeletes scope |
| `crate::support::auth::actor::Actor` | Fields `pub user: Option<User>`, `pub channel: &'static str`, `pub token_id: Option<i64>`. Constants `Actor::CHANNEL_SESSION` (`"session"`), `CHANNEL_BEARER`, `CHANNEL_AGENT`, `CHANNEL_SYSTEM`. `async fn from_request(request: &Request) -> laravel::Result<Actor>`: `sanctum::optional_user(request).await?`, then `sanctum::current_access_token().await?`, where a token gives `CHANNEL_BEARER` and `token_id: Some(token.id)`. `fn system(on_behalf_of: Option<User>) -> Actor`, `fn id(&self) -> Option<i64>`, `fn can(&self, capability: &str) -> bool`, `fn can_in_city(&self, capability: &str, city_id: Option<&str>) -> bool`, `fn is_super_admin(&self, agent_capability: &str) -> bool`. `from_agent`: see `mcp.md` | `Actor`. Async and fallible (`DECISIONS.md`, Auth) |
| `User` methods (`models/user.rs`) | `to_auth_payload(&self) -> AuthPayload`, `is_super_admin(&self) -> bool`, `has_permission(&self, permission: &str) -> bool`, `has_any_permission(&self, permissions: &[impl AsRef<str>]) -> bool`, `effective_permissions(&self) -> Vec<String>`, `allowed_transit_cities(&self) -> Option<Vec<String>>`, `is_transit_scope_restricted(&self) -> bool`, `has_permission_in_city(&self, permission: &str, city_id: Option<&str>) -> bool`, `has_any_permission_in_city(&self, permissions: &[impl AsRef<str>], city_id: Option<&str>) -> bool`. Soft deletes: `User::not_trashed() -> Condition`, `trashed(&self) -> bool` (`models.md` section 7) | The same methods. All sync, no query |
| `crate::http::middleware::module_capability_guard` | Two `#[middleware]` functions that return `laravel::Result<Response>`. `handle(auth: Auth<User>, request: Request, next: Next, alias: &'static str, perms: &'static [&'static str])` is the tagged guard of a route. `group(auth: Auth<User>, request: Request, next: Next, alias: &'static str)` is the bare alias of a group, its own type (`DECISIONS.md`, Auth). Also `pub const ANY: &str = "any";` and `pub const ALIASES: [(&str, &str); 16]` | `ModuleCapabilityGuard`. PHP read the alias from the route. Rust gets it as a parameter |
| `crate::support::permissions::permission_catalogue` | A module. `pub const TRANSIT_APPROVE: &str = "transit.approve";` for each constant, `all() -> Vec<&'static str>`, `for_module(module: &str) -> Vec<&'static str>`, `is_known(permission: &str) -> bool`, `label(permission: &str) -> String`, `groups()`, `group_meta()` | `PermissionCatalogue::X` becomes `permission_catalogue::X` |

`AuthPayload` is a `#[derive(Serialize)]` struct. Field order: `id`, `name`, `email`, `role`, `is_banned`, `avatar_url`, `permissions`, `effective_permissions`, `permission_scopes`, `transit_scope`, `settings`. `permission_scopes` is a `serde_json::Map`, so an empty value prints `{}`. `transit_scope` and `settings` are `Option` and print `null`. The user leaves the server only in this shape (`DECISIONS.md`, Wire format): Inertia `auth.user`, `GET /api/v1/user`, the token responses, the account update. Other user shapes (the admin users list) are built by hand. Never return `Json(user)`: V 12.4 shows it prints every field.

How `effective_permissions()` works (`app/Models/User.php:111`): take `permission_catalogue::all()`. A `superadmin`, or a user whose stored `permissions` contain `*`, gets the whole list. Every other user gets the catalogue entries that are in the stored list, in catalogue order. Unknown stored ids drop out. `has_permission` is `true` for a superadmin. For other users it is `true` when the stored list contains the id or `*`.

`Users` implements the four required methods of `UserProvider` (http/auth/mod.rs:336 to 377) with `type User = User;`. `find(&self, id: &i64)` is `User::query().filter(User::id.eq(*id) & User::not_trashed()).first().await`. `find_for_login` returns `Ok(None)`: the app has no password login. `update_remember_token(&self, user: &User, token: &str)` is `let id = user.id; db::query!("update users set remember_token = {token} where id = {id}").update().await?; Ok(())` with `use laravel::db;`. `update_password(&self, user: &User, password: &PasswordHash)` is the same statement with `password = {password}`. Both are the framework's own example (http/auth/mod.rs:322 to 332). Raw SQL leaves `updated_at` alone, as PHP did for the remember token.

## 4. Wiring in `rust/src/app.rs` (coordinator file, auth lines only)

```rust
.with_auth(|auth, _| {
  auth.session::<Users>(); // replaces the skeleton's model::Users<User>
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
    web.append((auto_login_dev_user::handle, end_banned_session::handle)); // core.md section 3 appends three more
  });
  // PHP statefulApi(): session, cookies and CSRF only for a request from our own pages.
  middleware.api(|api| {
    api.prepend((
      WhenStateful(EncryptCookies::except(["sz_theme", "sz_font"])),
      WhenStateful(StartSession),
      WhenStateful(csrf),
      WhenStateful(auto_login_dev_user::handle),
    ));
    api.append(WhenStateful(end_banned_session::handle));
  });
})
```

Imports: `laravel::cookie::EncryptCookies`, `laravel::session::StartSession` (V 2), `laravel::http::middleware::PreventRequestForgery` (fw/http/middleware.rs:26, docs/csrf.md), `crate::http::middleware::when_stateful::WhenStateful`, `crate::support::auth::users::Users`. `replace` changes only entries of the same type (http/http/middleware/pipeline.rs:377, 758), so `WhenStateful<EncryptCookies>` in the api group is untouched. A `#[middleware]` function is a unit struct that implements `Middleware` (macros/middleware.rs:72 to 92), so `WhenStateful(end_banned_session::handle)` is a value. MCP routes go through `routing.routes(..)`: no group, no session (`core.md` section 3).

PORT NOTE for `auto_login_dev_user`: PHP logged a stateless `/api` request in for that one request. Rust cannot: without a session `Auth<User>` is a 500. Dev only, no test covers it.

## 5. Idiom tables

### 5.1 The user in a handler or a middleware

| PHP | Rust | Source |
|---|---|---|
| `$request->user()` without a null check, on a route with `auth`, `auth:sanctum` or `auth:web,sanctum` | Argument `user: Authenticated<User>`. It derefs to `&User`. `Authenticated(user): Authenticated<User>` owns it, `Authenticated(mut user)` before `update!` | V 12.2, V 12.4 |
| `$request->user()` with a null check, `?->` or `instanceof User`, on a web route | Argument `auth: Auth<User>`, then `let user = auth.user().await?;` gives `Option<User>` | V 12.1 `whoami`, V 12.2 |
| The same on an `/api` route with `api_user` or without a guard | `let user = sanctum::optional_user(&request).await?;` Never `Auth<User>` there: a stateless guest gets a 500 | V 12.5, section 3 |
| `$request->user()` where only a `&Request` exists (Inertia `share`, a helper) | Web group: `let user: Option<User> = request.user().await?;` (http/auth/request.rs:27). Code that also runs on `/api`: `sanctum::optional_user(request).await?` | |
| `Auth::check()`, `Auth::id()`, `$user->getAuthIdentifier()` | `auth.check().await?`, `auth.id().await?`, `user.id` | V 12.1, http/auth/guard.rs:397, 406 |
| `$user->currentAccessToken() instanceof PersonalAccessToken` | `sanctum::current_access_token().await?.is_some()` | section 6 |
| `Actor::fromRequest($request)` | `Actor::from_request(&request).await?`. With `ValidRequest<T>`: `Actor::from_request(input.request()).await?` | section 3, V 10.4 |
| `auth()->id()`, `request()->user()` inside a service (`app/Services/Transit/StudioDrafts.php:199`, `app/Services/Users/UserRules.php:59`) | NO EQUIVALENT. Add a parameter and pass the user from the handler. Write a `PORT NOTE` | |
| `$request->bearerToken()` (`DashboardController::updateAccount:80`, `MetricsController:21`) | `request.bearer_token()` gives `Option<&str>`. `!== null` becomes `.is_some()`. An empty token is `None` in Rust and `""` in PHP | V 12.4, http/http/request.rs:546 |

Rules. `Request`, `Valid<T>`, `ValidRequest<T>` and `Json<T>` read the body: a handler has one of them, as the last argument (V 0 trap 2). `Auth<User>`, `Authenticated<User>` and `Session` come before it. In a `#[middleware]` function the extracted arguments come first, then `request: Request, next: Next` spelled so, then parameters (V 7). If PHP uses `$request->user()` without a null check on a route that has no guard, take `Auth<User>` and write `// TODO(port): PHP is a 500 for a guest here`. Imports: `Authenticated`, `Session`, `Request`, `Json`, `Redirect` and `IntoResponse` come from `laravel::prelude::*`. `Auth` needs `use laravel::auth::Auth;`. `ValidRequest` needs `use laravel::validation::ValidRequest;`.

### 5.2 Login, logout, session

| PHP | Rust | Source |
|---|---|---|
| `Auth::login($user, true)` | `auth.login(&user).remember(true).await?;` New session id and CSRF token | V 12.1, http/auth/guard.rs:484, 782 |
| `Auth::guard('web')->logout(); $request->session()->invalidate(); $request->session()->regenerateToken();` | `auth.logout().await?;` One call does all three and cycles the remember token | V 12.1, http/auth/guard.rs:528 |
| The same three lines on a route that also accepts tokens (`apiLogout`, `deleteAccount`) | `if let Some(access_token) = sanctum::current_access_token().await? { access_token.delete().await?; } else { auth.logout().await?; }`. `deleteAccount` has no token branch: `if sanctum::current_access_token().await?.is_none() { auth.logout().await?; }`. A token call has no session, and `logout()` without one is a 500 | http/auth/guard.rs:528 to 539 |
| `Auth::logout()` alone (`DevController::impersonate`) | `auth.logout().await?;` Rust also clears the other session data. Write a `PORT NOTE` | http/auth/guard.rs:539 |
| `$request->hasSession()` | `request.session().is_ok()`. Drop `&& $request->session()->isStarted()`: a Rust session is always started | http/session/request.rs:25 |
| `session(['k' => $v])`, `$request->session()->get('k')` | Argument `session: Session`. `session.put("k", v);` and `session.get::<String>("k")`. From a `&Request`: `request.session().ok().and_then(\|session\| session.get::<String>("k"))` | V 9 |
| `session(['url.intended' => $redirect])` | `session.put("url.intended", redirect);` The framework reads the same key. UNVERIFIED | http/auth/mod.rs:159 |
| `redirect()->intended('/dashboard')` | `Redirect::intended(dashboard::index, ())`. The fallback is a handler that serves one URI | V 12.1, V 0 trap 1 |
| `redirect('/')->withCookie(cookie('dev_role', $role, 60 * 24 * 30))` | `Redirect::to("/").with_cookie(Cookie::new("dev_role", role).max_age(30.days()))` with `use laravel::cookie::Cookie;`. It returns `Response`. Cookie API not probed (V 18) | http/http/into_response.rs:89, core/cookie/builder.rs:31, 39 |
| `$request->cookie('dev_role')` | `request.cookie("dev_role")` gives `Option<String>`, decrypted only where `EncryptCookies` ran | http/http/request.rs:573 |
| `$request->route()?->named('dev.impersonate')` | `request.route_is(dev::impersonate)` | http/routing/request.rs:49 |
| `config('app.env')` in `['local', 'staging']` and `env('AUTO_LOGIN_DEV', false) === true` | `let config = laravel::config();` then `matches!(config.app.env, Environment::Local \| Environment::Staging) && config.section::<AppSettings>().auto_login_dev` with `use laravel::config::app::Environment;`. The field is `#[env("AUTO_LOGIN_DEV", default = false)] pub auto_login_dev: bool` of `crate::config::app::AppSettings` (`core.md` section 11) | V 14.1, core/config/app.rs:97 |
| `$target->setRememberToken(Str::random(60)); $target->save();` (`UserModerationService::endAccess`) | `update!(target { remember_token: laravel::str::random(60) }).await?;` A `String` fills a `RememberToken` column | laravel-rust-database-0.1.3/src/model/write.rs:84 |
| `config('session.driver') === 'database'`, `config('session.table')`, `config('session.connection')` | With `let config = laravel::config();`: `config.session.driver == Driver::Database` with `use laravel::config::session::Driver;`, `config.session.table` (`String`), `config.session.connection` (`Option<String>`). The table is the skeleton's `sessions` (`DECISIONS.md`, Database) | core/config/session.rs:20, 38, 43 |

The remember cookie is `remember_web`, encrypted, 400 days (http/auth/guard.rs:30, 780). Mark `handlers::auth::redirect_to_provider` with `#[laravel::auth::page(login)]` (V 12.1). It replaces the route name `login`: a guest browser on `Authenticate` goes to `/auth/google`. Mark no other handler: what two marks do is UNVERIFIED (V 12.2). Do not derive `MustVerifyEmail`. Port `AutoLoginDevUser` line by line with these rows. Its other methods are plain `pub` functions of the same module, because `handlers::dev`, `HandleInertiaRequests` (`inertia.md` section 15) and the tests call them: `fn is_dev_mode() -> bool`, `fn presets() -> Vec<Preset>` with `#[derive(Serialize)] pub struct Preset { pub id: &'static str, pub label: &'static str, pub icon: &'static str }`, `fn names() -> Vec<&'static str>`, `fn resolve_role(request: &Request) -> &'static str` (always one of `names()`), `async fn ensure_dev_user(preset: &str) -> laravel::Result<User>`. `DEV_USERS` and `ENVIRONMENTS` stay `pub const`.

### 5.3 Route middleware

By the `PORTING.md` name rule a middleware class is a module and its method keeps its name: `SuperAdmin::handle` is `#[middleware] pub async fn handle` in `http/middleware/super_admin.rs`.

| PHP | Rust | Source |
|---|---|---|
| `'auth'` (session only) | `Authenticate` from `laravel::auth` | V 12.2 |
| `'auth:sanctum'`, `'auth:web,sanctum'` (session, then token) | `Authenticate::via::<SanctumGuard>()` | V 12.4 |
| `'api_user'` (token if present, guest allowed) | `resolve_api_user::handle`. Handlers read the user with `sanctum::optional_user` | V 12.5, section 7 |
| `'superadmin'`, `'agent_tokens'`, `FirstPartyAdminTransport::class`, `RequireApiToken::class` | `super_admin::handle`, `agent_tokens_access::handle`, `first_party_admin_transport::handle`, `require_api_token::handle` | V 7 |
| `'transit_admin:transit.approve'` | `module_capability_guard::handle("transit_admin", &["transit.approve"])`. `'x_admin:any'` is `&["any"]` | V 7 (`require_header("x-probe-key", "secret")`) |
| `'transit_admin'` (bare, on the group) | `module_capability_guard::group("transit_admin")`. It sends a guest away as `handle` does and lets a signed-in user pass. A test over the route table requires `..::handle` wherever `..::group` is present | `DECISIONS.md`, Auth |
| `'throttle:20,1'`, `'throttle:10,60'`, `'throttle:20,1,account-update'` | `Throttle::per_minute(20)`, `Throttle::per(10, 60.minutes())`, `Throttle::per_minute(20).bucket("account-update")` with `use laravel::http::middleware::Throttle;`. Named limiters: `core.md` section 9 | V 8, http/http/middleware/throttle.rs:117 |
| `['auth:sanctum', 'throttle:60,1']` | `.middleware((Authenticate::via::<SanctumGuard>(), Throttle::per_minute(60)))`. The guard first, so the limit counts by user | V 8 |

A middleware with parameters is called in the route file. One without parameters is passed by name (V 7). Parameter types are `Clone` and `'static`.

Auth route limits (`routes/api.php:72` to `109`): `auth/google/token` 20 a minute, `auth/logout` 30, `auth/logout-devices` 10, `auth/token/refresh` 10, `user` 60, `PATCH account` 20 with bucket `account-update`, `account/avatar` 10, `DELETE account` 5 with bucket `account-delete`, `v1/admin/*` 120 (`routes/admin.php:57`). `/auth/google`, the callback and `POST /logout` have none. Rust uses a token bucket, not a fixed window (V 8, an accepted difference in `DECISIONS.md`).

### 5.4 Tokens

The plain token that the client holds is `<id>|<prefix><40 letters and digits><crc32b of the 40, 8 lowercase hex>`. The prefix is `SANCTUM_TOKEN_PREFIX`, default `sz_`. The `token` column holds the lowercase hex SHA-256 of everything after the first `|` (V 12.4). The lookup is by `id`, then a constant-time compare of the hash. A token without `|` is looked up by its hash. Keep all of this and the tokens on the phones continue to work. Two kinds of token exist: `mobile` (a phone session) and agent tokens whose abilities are capability ids. An agent token authenticates only on `mcp` paths. A banned owner's token authenticates nowhere (`app/Support/Agents/TokenAbilities.php:38`).

| PHP | Rust |
|---|---|
| `$user->createToken($name, [TokenAbilities::MOBILE], $expiresAt)` | `sanctum::create_token(&user, name, &[token_abilities::MOBILE.to_owned()], Some(expires_at)).await?` |
| `$token->plainTextToken`, `$token->accessToken->expires_at` | `token.plain_text_token`, `token.access_token.expires_at` |
| `$accessToken->delete()` | `access_token.delete().await?` (V 11.4) |
| `PersonalAccessToken::whereKey($id)->delete() !== 1` | `PersonalAccessToken::query().filter(PersonalAccessToken::id.eq(id)).delete().await? != 1`. The count is a `u64` (laravel-rust-database-0.1.3/src/db/query.rs:678) |
| `$user->tokens()` | `PersonalAccessToken::query().filter(PersonalAccessToken::tokenable_type.eq(sanctum::TOKENABLE_TYPE) & PersonalAccessToken::tokenable_id.eq(user.id))`, then `.get()` or `.delete()` (V 11.5) |
| `$token->abilities ?? []`, `$token->getKey()`, `$token->tokenable` | `token.abilities_list()`, `token.id`, `User::find(token.tokenable_id).await?.filter(\|user\| !user.trashed())`. For a list (`->with('tokenable:..')`) run one query, `User::query().filter(User::id.is_in(ids) & User::not_trashed()).get().await?`, and match the owners by `id` |
| `'abilities' => $token->abilities` without `?? []` (`ApiTokenAdminController.php:185`) | `token.abilities.as_ref().map(\|abilities\| &abilities.0)`. It prints `null` for a NULL column |
| `Sanctum::authenticateAccessTokensUsing(..)` in `AppServiceProvider::boot` (`:75`) | Inside `sanctum::authenticate`. Signature change: `token_abilities::authenticates(token: &PersonalAccessToken, owner: &User, on_mcp: bool) -> bool`. `is_mobile_token(token: Option<&PersonalAccessToken>) -> bool` keeps its shape |
| `config('sanctum.mobile_token_ttl_days')`, `token_prefix`, `expiration`, `stateful` | `crate::config::sanctum::Sanctum`, `#[derive(Debug, Clone, Section)]` with `use laravel::config::Section;`: `#[env("SANCTUM_MOBILE_TOKEN_TTL_DAYS", default = 90)] pub mobile_token_ttl_days: i64`, `#[env("SANCTUM_TOKEN_PREFIX", default = "sz_")] pub token_prefix: String`, `#[env("SANCTUM_EXPIRATION")] pub expiration: Option<i64>`, `#[env("SANCTUM_STATEFUL_DOMAINS", separator = ",")] pub stateful: Vec<String>`. Read it with `let config = laravel::config();` then `config.section::<Sanctum>()` (V 14.1, V 0 trap 16) |

### 5.5 Roles, permissions, authorization

| PHP | Rust |
|---|---|
| `$this->policy->authorize($actor, GovAppPolicy::EDIT)` (throws `ActionNotAllowed`, 403) | `gov_app_policy::authorize(&actor, gov_app_policy::EDIT)?;` The function returns `Result<(), DomainActionException>`. The renderer of `core.md` section 3 answers `403 {"message":"ليس لديك صلاحية لتنفيذ هذا الإجراء."}` |
| `$actor->can($cap)`, `$actor->isSuperAdmin($cap)`, `$actor->canInCity($cap, $city)` | `actor.can(cap)`, `actor.is_super_admin(cap)`, `actor.can_in_city(cap, city)` |
| `$user->isSuperAdmin()`, `$user->hasPermission(PermissionCatalogue::USERS_BAN)` | `user.is_super_admin()`, `user.has_permission(permission_catalogue::USERS_BAN)` |
| `if (! $user \|\| ! $this->overview->canAccess($user)) { abort(403); }` | `let Some(user) = user.filter(\|user\| overview.can_access(user)) else { laravel::abort!(403); };` When the test awaits, write `let Some(user) = user else { laravel::abort!(403); };` and then the `if`. The body of a bare `abort(403)` is in `core.md` section 8 |
| `abort(403, 'لا تملك صلاحية تنفيذ هذا الإجراء')`, `abort(401, 'سجل الدخول للمتابعة')` | `laravel::abort!(403, "لا تملك صلاحية تنفيذ هذا الإجراء");` The handler returns `laravel::Result<..>`. The message goes through `format!`: write `{{` for a brace (V 6.1) |
| `Gate::define('viewApiDocs', fn (User $user) => $user->isSuperAdmin())` | NO EQUIVALENT (V 16). The one caller is Scramble's `RestrictedDocsAccess`: pass in `local`, else pass a superadmin, else `abort(403)`. The docs unit (`mcp.md`) writes that test in its own middleware: `if !laravel::config().app.env.is_local() && !auth.user().await?.is_some_and(\|user\| user.is_super_admin()) { laravel::abort!(403); }` (core/config/app.rs:126). Do not use `super_admin::handle` there: it has no `local` pass and it answers JSON |
| The `superadmin` role | A string in `users.role`: `superadmin` or `user`. `SUPERADMIN_EMAIL` sets it at Google sign-in (`GoogleAccounts::resolve`). A superadmin passes every `has_permission`, has the whole catalogue, and has no transit scope |

### 5.6 Refusals: redirect or JSON

| Case | PHP | Rust |
|---|---|---|
| Guest on `Authenticate` or `Authenticate::via`, browser | Redirect to `route('login')` | 302 to the handler marked `page(login)`. Automatic (V 12.2) |
| The same, when the request expects JSON or the route is in the api group | `401 {"message":"Unauthenticated."}` | The same body. Automatic (V 12.2, V 12.4, http/routing/request.rs:13) |
| A guest in `ModuleCapabilityGuard` | JSON: 401 as above. Transit: `redirect('/dashboard')`. Else `redirect()->guest(route('login'))` | Transit: `return Ok(Redirect::to("/dashboard").into_response());` after the JSON test. Else `return Authenticate.handle(request, next).await;`: it answers the guest as the row above (http/auth/middleware.rs:31 to 40). The framework does not export its `unauthenticated` error (fw/auth/mod.rs:57). Inside a `#[middleware]` function do not import `Middleware` (V 0 trap 17). In other functions add `use laravel::http::Middleware;` |
| A denial in `ModuleCapabilityGuard::forbid` | JSON 403. Transit: `redirect('/dashboard')`. Else `abort(403, $message)` | `Json(json!({ "message": message })).with_status(403)`, `Redirect::to("/dashboard")`, `laravel::abort!(403, "{}", message)` |
| Explicit JSON refusal (15 with 401, 17 with 403) | `response()->json(['message' => 'Unauthorized'], 403)` | `return Ok(Json(json!({ "message": "Unauthorized" })).with_status(403));` (V 3, V 5) |
| JSON or redirect test | `$request->expectsJson() \|\| $request->is('api/*')` | `request.expects_json() \|\| request.resembles("api/*")` (V 7) |

PHP answers a redirect for an Inertia visit to an `/api` path. Rust answers JSON for every route of the api group (accepted, `DECISIONS.md`, Wire format).

### 5.7 Google login (not probed, V 18)

| Socialite | Laravel Rust | Source |
|---|---|---|
| `Socialite::driver('google')->redirect()` | `social::redirect(Provider::GOOGLE)` with `use laravel::auth::social::{self, Provider};`. Sync, returns `laravel::Result<Redirect>` | fw/auth/social/mod.rs:88, 308 |
| `try { $googleUser = Socialite::driver('google')->user(); } catch (\Exception $e) { return redirect('/?error=auth_failed'); }` | `let Ok(google_user) = social::user(Provider::GOOGLE).await else { return Ok(Redirect::to("/?error=auth_failed")); };` It panics on a route without a session | fw/auth/social/mod.rs:463, 510 |
| `getId()`, `getName()`, `getAvatar()` | `google_user.id` (`String`), `.name`, `.avatar` (`Option<String>`) | fw/auth/social/mod.rs:182 to 195 |
| `getEmail()` | `google_user.email.as_ref().map(\|email\| email.address.as_str())`. PHP does not check that Google verified the address, so do not use `verified_email()` | fw/auth/social/mod.rs:193, 207, 219 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URL` | The same first two. `GOOGLE_REDIRECT_URI` stays unset: the default `/auth/google/callback` is the PHP route (`DECISIONS.md`, Auth) | core/config/social.rs:18 |

`POST /api/v1/auth/google/token` is not social login. Port `AuthController::googleToken` line by line with the HTTP client (`services.md`).

### 5.8 Hashing

| PHP | Rust | Source |
|---|---|---|
| `Hash::make($plain)`, `bcrypt($plain)` | `laravel::hash::make(plain).await?` gives a `PasswordHash`. Pass it to `create!` or `update!` | core/hash/mod.rs:58 |
| `bcrypt(str()->random(16))` | `laravel::hash::make(laravel::str::random(16)).await?` | core/str/random.rs:23 |
| `'password' => 'hashed'` cast, `$hidden`, `extends Authenticatable` | The `User` of V 12.1: `#[model] #[derive(Authenticatable)]`, `#[serde(skip)] pub password: PasswordHash`, `#[serde(skip)] pub remember_token: Option<RememberToken>`. Imports: `laravel::auth::{Authenticatable, RememberToken}`, `laravel::hash::PasswordHash`. `create!` and `update!` hash a `String` or `&str` given to `password` (V 12.1), so pass the `PasswordHash` of `hash::make` itself, never `hash.as_str()`: that stores a hash of the hash | V 12.1, laravel-rust-database-0.1.3/src/model/write.rs:82 |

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
  let Some(user) = User::find(token.tokenable_id).await?.filter(|user| !user.trashed()) else {
    return Ok(None);
  };
  if !token_abilities::authenticates(&token, &user, on_mcp) {
    return Ok(None);
  }
  update!(token {
    last_used_at: laravel::now()
  })
  .await?;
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
  laravel::once_for(id, |id| async move { PersonalAccessToken::find(id).await }).await
}

pub async fn optional_user(request: &Request) -> laravel::Result<Option<User>> {
  if !request.authenticated().await? {
    return Ok(None);
  }
  request.user::<User>().await
}
```

Imports: `laravel::auth::RequestGuard`, `laravel::container::singleton`, `laravel::context`, `laravel::db`, `laravel::model::{create, update}`, `laravel::prelude::*`, `laravel::time::Timestamp`, `crate::config::sanctum::Sanctum`, `crate::models::{PersonalAccessToken, User}`, `crate::support::agents::token_abilities`, `crate::support::php`. `php::sha256_hex`, `php::hash_equals` (constant time with `subtle`, as `DECISIONS.md` requires) and `php::crc32` are the shared helpers of `crates.md` section 4. Do not import `sha2`, `subtle` or `crc` in this file. Shapes: V 12.4 for the guard, the token model, `find`, `update!` and `create!`. `#[laravel::once]`: the arguments are owned and `Hash`, the result is `Clone` (fw/lib.rs:366 to 407). `once_for` takes `|id| async move { .. }` and its closure captures nothing (core/context/once.rs:108). `context::add_hidden`, `context::get_hidden` (core/context/values.rs:61, 92, re-exported by fw/context.rs:24). `RequestGuard::user` (http/auth/mod.rs:490). Let chains need edition 2024. `Authenticate::via` skips the guard when the request already has a user, as with `acting_as` (http/auth/middleware.rs:145). The guard tests `request.session().is_ok()` first because `request.user()` without a session is a 500 (V 12.5). UNVERIFIED in the compiler: `#[laravel::once]`, `once_for`, hidden context, `request.authenticated()`. Also in this file, each a port of `vendor/laravel/sanctum/src`:

- `fn expired(token: &PersonalAccessToken) -> bool` (`Guard.php`, `isValidAccessToken`): `token.expires_at.is_some_and(|at| at < laravel::now().timestamp())` (V 12.4) `|| config.section::<Sanctum>().expiration.is_some_and(|minutes| token.created_at.is_some_and(|at| at.plus(minutes.minutes()).is_past()))` after `let config = laravel::config();`. `plus` and `is_past` come from the prelude trait `Dates` (core/time/dates.rs:247 to 290). `SANCTUM_EXPIRATION` is unset by default. A NULL `created_at` counts as not expired. PHP fails on it.
- `from_frontend` (`EnsureFrontendRequestsAreStateful.php:73`). Take the `referer` header, or `origin` when `referer` is missing or empty. No value gives `false`. Then `value.replacen("https://", "", 1).replacen("http://", "", 1)`, and add a `/` at the end when there is none. The list is `Sanctum.stateful` without its empty entries. When that is empty, the list is `localhost`, `localhost:3000`, `127.0.0.1`, `127.0.0.1:8000`, `::1`, the host and port of `config.app.url`, and the host and port of the request (`config/sanctum.php:10`). Both are the text after `://` up to the next `/`: of `config.app.url` (a `String`, core/config/app.rs:31) and of `request.origin()` (http/http/request.rs:447). The answer is `true` when `value.resembles(&format!("{}/*", entry.trim()))` holds for one entry (core/str/mod.rs:194).
- `create_token` (`HasApiTokens.php`). `let config = laravel::config();` then `let prefix = &config.section::<Sanctum>().token_prefix;` then `let entropy = laravel::str::random(40);` then `let plain = format!("{prefix}{entropy}{:08x}", php::crc32(&entropy));` then `let access_token = create!(PersonalAccessToken { tokenable_type: TOKENABLE_TYPE, tokenable_id: user.id, name, token: php::sha256_hex(&plain), abilities: db::Json(abilities.to_vec()), expires_at }).await?;` (the `create!` of V 12.4). The plain token is `format!("{}|{plain}", access_token.id)`.

## 7. Stateful API and CSRF

| Topic | Sanctum and Laravel 13 | Laravel Rust 0.1.3 with `WhenStateful` |
|---|---|---|
| Session on `/api` | Only when `Referer` or `Origin` names a stateful host | The same. Every other call has no session, no cookie decryption, no CSRF check, and writes no session row |
| CSRF pass rule | `Sec-Fetch-Site: same-origin` passes without a token. Otherwise a token. Pinned by `tests/Feature/AdminApiRoutesTest.php:144` to `170` | The same: `GET`, `HEAD`, `OPTIONS` pass, same-origin passes, otherwise a `_token` field, `X-CSRF-TOKEN` or `X-XSRF-TOKEN` (http/session/forgery.rs:90 to 134, docs/csrf.md) |
| `XSRF-TOKEN` cookie | Encrypted, readable by scripts | The same, on every stateful response (V 9) |
| Failure | 419 `CSRF token mismatch.` | The same status and message (http/session/forgery.rs:152) |
| Cookie encryption | AES-256-CBC with `APP_KEY` | The same format (http/cookie/mod.rs:211, 276) |
| Session payload, remember cookie | PHP `serialize`, cookie `remember_web_<sha1>` | JSON, cookie `remember_web`. NOT compatible. Every browser user signs in again once at cutover (`DECISIONS.md`, Not in this port) |

```rust
// rust/src/http/middleware/when_stateful.rs
/// Sanctum's `EnsureFrontendRequestsAreStateful`: runs the wrapped middleware only for a request from our own pages.
#[derive(Debug, Clone)]
pub struct WhenStateful<M>(pub M);

impl<M: Middleware> Middleware for WhenStateful<M> {
  async fn handle(&self, request: Request, next: Next) -> laravel::Result<Response> {
    if sanctum::from_frontend(&request) {
      return self.0.handle(request, next).await;
    }
    Ok(next.run(request).await)
  }
}

// rust/src/http/middleware/resolve_api_user.rs
/// PHP `$request->user() ?? Auth::guard('sanctum')->user()`. The guard tries the session first.
#[middleware]
pub async fn handle(request: Request, next: Next) -> laravel::Result<Response> {
  if SanctumGuard.user(&request).await?.is_some() {
    return Authenticate::via::<SanctumGuard>().handle(request, next).await;
  }
  Ok(next.run(request).await)
}
```

Imports of `when_stateful.rs`: `laravel::http::{Middleware, Next}`, `laravel::prelude::*`, `crate::support::auth::sanctum`. It is a type, not a `#[middleware]` function, so it imports `Middleware` (V 7 `StampVersion`, http/http/middleware/pipeline.rs:48). Imports of `resolve_api_user.rs`: `laravel::auth::{Authenticate, RequestGuard}`, `laravel::http::{Next, middleware}`, `laravel::prelude::*`, `crate::support::auth::sanctum::SanctumGuard`. No `Middleware` import there (V 0 trap 17). Both follow V 12.5 `resolve_api_user`. `EncryptCookies`, `StartSession` and `PreventRequestForgery` implement `Middleware` (http/cookie/mod.rs:175, http/session/middleware.rs:59, http/session/forgery.rs:137). UNVERIFIED: a generic middleware type, and a group that takes a token or a session (V 12.6, V 18). The tests at `tests/Feature/AdminApiRoutesTest.php:144` to `170` are the acceptance contract of this section.

## 8. Gotchas that break silently

1. `Auth<User>`, `Authenticated<User>`, `Session` and `request.user()` answer 500 on a route with no session and no guard user (V 12.5, http/auth/guard.rs:353). That is every stateless `/api` call on a route without `Authenticate::via`, every route outside the web and api groups, and every route that PHP declares `withoutMiddleware('web')`. Use `sanctum::optional_user` there.
2. The Rust session table is the skeleton's `sessions` with a timestamp `last_activity` (`rust/database/migrations/0001_01_01_000000_create_users_table.rs:23`). The PHP table has `integer('last_activity')`. The table changes shape at cutover (`DECISIONS.md`).
3. Both apps name the session cookie `syrian_zone_session` (`APP_NAME`, core/config/session.rs:70 to 76) and both can decrypt it. On one host they overwrite each other's session. Set `SESSION_COOKIE` for the Rust app while both run.
4. The session stores a fingerprint of the password hash (http/auth/guard.rs:836). Every write to `users.password` logs that user out everywhere. `UserAdminService::update` and the account purge write it.
5. Middleware run in written order: global, group, route groups, route (V 7). PHP sorted by a priority list. Where a group `throttle` wraps a route-level `api_user`, the Rust throttle counts by IP. Move the guard to the group or flag it. PHP ran `Authenticate` and `ThrottleRequests` before `AutoLoginDevUser` and `EndBannedSession` on every guarded route: the two `prependToPriorityList(Authenticate::class, ..)` calls (`bootstrap/app.php:57`, `61`) name a class that is not in the priority list (`vendor/laravel/framework/src/Illuminate/Foundation/Http/Kernel.php:487`). Section 4 runs both before the route guards. The answers are the same, except that dev auto-login now also works on the first request to a guarded route. Write a `PORT NOTE` in both files.
6. `acting_as` does not log in to the session and does not run the guard (fw/testing/request.rs:384, V 12.7). So `current_access_token()` is `None` and the `Actor` channel is `session`, as with Pest `actingAs`.
7. `auth.user()` returns the guard user after `Authenticate::via` ran. Only in a group middleware, before any route guard, is it the session user.
8. `Redirect::to("/path")` sends a relative `Location`. PHP sent an absolute URL. Accepted (V 0 trap 15, `DECISIONS.md`).
9. `session.put("a.b", v)` nests the value under `a` (V 9). `request.cookie(..)` returns the decrypted value only where `EncryptCookies` ran.
10. `User` derives `Serialize` through `#[model]`. Put `#[serde(skip)]` on `password` and `remember_token` (V 12.1).
11. `#[middleware]` finds its arguments by type name: spell them `Request` and `Next` (V 7, macros/middleware.rs:28).
12. `#[model]` makes an associated constant for each field (`User::email`), so a method of a model cannot have the name of a field. That is why the token has `abilities_list()` (laravel-rust-model-macros-0.1.3/src/model.rs:508 to 523).

## 9. Tests

See `testing.md`. Facts from this topic: `$this->actingAs($user)` becomes `.acting_as(&user)` on each request. It is not sticky. It passes on a route without a guard, so each API route test also sends one guest request (401) and one `.token(&plain)` request (`DECISIONS.md`, Tests, V 12.7). `withToken($plain)` becomes `.token(plain)` and runs the real guard (fw/testing/request.rs:218). The test client sends `Sec-Fetch-Site: same-origin`, so CSRF passes (fw/testing/request.rs:169). A request to `/api` without `Referer` is stateless: use `.from("/")` (it sets `referer: http://localhost/`, fw/testing/request.rs:411) when a test carries session cookies to `/api`. With `acting_as` alone the request has no session, as `hasSession()` was false in Pest. Four assertions depend on that: a banned `actingAs` user on `/api` gets the 403 message of the handler, not the one of `EndBannedSession` (`tests/Feature/PlacesTest.php:369`, `UnifiedDashboardTest.php:32`, `Transit/TransitHardeningTest.php:251`, `255`). `assert_authenticated()` and `assert_guest()` read the session only (fw/testing/response.rs:1741, 1758).

## 10. Decisions applied (from `DECISIONS.md`)

| Topic | Decision | Code shape |
|---|---|---|
| `/api` and the browser session | Only for a request from our own pages | `WhenStateful<M>` around `EncryptCookies`, `StartSession`, `PreventRequestForgery` (sections 4, 7) |
| Session store | The skeleton's `sessions` table | No `SESSION_TABLE` override (gotcha 2) |
| Soft-deleted users | A hand-written provider | `Users` (section 3), registered with `auth.session::<Users>()` |
| Bare `x_admin` on a group | Its own middleware type | `module_capability_guard::group(alias)` |
| Token hash compare | Constant time with `subtle` | `php::hash_equals` |
| `GOOGLE_REDIRECT_URL` | `GOOGLE_REDIRECT_URI` stays unset | Nothing to write |
| Files without a PHP source | Written by the foundation units | `models/personal_access_token.rs`, `support/auth/sanctum.rs`, `support/auth/users.rs`, `http/middleware/when_stateful.rs`. `config/sanctum.rs` has a source: `config/sanctum.php` |

## 11. Worked example: `app/Http/Middleware/EndBannedSession.php` to `rust/src/http/middleware/end_banned_session.rs`

```rust
use laravel::auth::Auth;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use serde_json::json;

use crate::models::User;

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
  // PORT NOTE: `hasSession()`. The `Auth<User>` argument needs a session, so this runs only in the web group and, in
  // the api group, inside `WhenStateful`. The check stays as the PHP guard.
  if request.session().is_err() {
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
//   confidence: high
//   todos:      0
//   notes:      register as end_banned_session::handle in web and WhenStateful(end_banned_session::handle) in api.
```
