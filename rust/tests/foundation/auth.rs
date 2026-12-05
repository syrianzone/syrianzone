//! The shared auth files: `src/support/auth/sanctum.rs`, `src/support/auth/users.rs` and
//! `src/http/middleware/when_stateful.rs`. The routes are test-only: `auth_app` adds them to the application of the
//! tests, so nothing here depends on `src/routes` or on `src/probe`.

use app::http::middleware::resolve_api_user;
use app::http::middleware::when_stateful::WhenStateful;
use app::models::personal_access_token::PersonalAccessToken;
use app::models::user::User;
use app::support::agents::token_abilities;
use app::support::auth::sanctum::{self, NewAccessToken, SanctumGuard};
use app::support::auth::users::Users;
use app::support::php;
use laravel::auth::{Auth, Authenticate, UserProvider};
use laravel::cookie::EncryptCookies;
use laravel::http::middleware::PreventRequestForgery;
use laravel::model::{create, update};
use laravel::session::StartSession;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;

// The 401 of the guard on an /api path, in the shape of `api_error_shape::handle` (ApiErrorShape.php:36 to 80,
// tests/Feature/ApiErrorShapeTest.php): `message`, then `code`.
const UNAUTHENTICATED: &str = r#"401 {"message":"Unauthenticated.","code":"unauthenticated"}"#;

fn wire(response: &TestResponse) -> String {
  format!("{} {}", response.status().as_u16(), response.text())
}

/// A route behind the guard, as PHP `auth:sanctum`.
async fn me(user: Authenticated<User>) -> laravel::Result<Json<Value>> {
  let token = sanctum::current_access_token().await?;

  Ok(Json(json!({ "id": user.id, "token": token.map(|token| token.id) })))
}

/// A route where the token is optional, as PHP `api_user`.
async fn optional(request: Request) -> laravel::Result<Json<Value>> {
  let user = sanctum::optional_user(&request).await?;
  let token = sanctum::current_access_token().await?;

  Ok(Json(json!({
    "guest": user.is_none(),
    "id": user.map(|user| user.id),
    "token": token.map(|token| token.id),
  })))
}

async fn session(request: Request) -> Json<Value> {
  Json(json!({ "session": request.session().is_ok() }))
}

/// PHP `Auth::login($user)` on a web route, to get the cookies of a browser session.
async fn login_as(auth: Auth<User>, user: User) -> laravel::Result<Json<Value>> {
  auth.login(&user).await?;

  Ok(Json(json!({ "id": user.id })))
}

/// The api group as `app.rs` will have it (auth.md section 4): the three stateful middleware, each in `WhenStateful`.
// TODO(port): when app.rs puts the three `WhenStateful` middleware on the api group, delete the `.middleware((..))`
// call below. With both, the session starts twice and the cookie assertions pass or fail for the wrong reason.
fn api_routes(route: &mut Router) {
  route
    .prefix("/foundation-auth")
    .middleware((
      WhenStateful(EncryptCookies::default()),
      WhenStateful(StartSession),
      WhenStateful(PreventRequestForgery::new()),
    ))
    .group(|route| {
      route.get("/me", me).middleware(Authenticate::via::<SanctumGuard>());
      route.get("/optional", optional).middleware(resolve_api_user::handle);
      route.get("/session", session);
    });
}

fn web_routes(route: &mut Router) {
  route.post("/foundation-auth/login-as/{user}", login_as);
}

/// An MCP path has no group, so no session: only the token authenticates there.
fn mcp_routes(route: &mut Router) {
  route.get("/mcp/foundation-auth", me).middleware(Authenticate::via::<SanctumGuard>());
}

fn auth_app() -> Application {
  auth_app_with(&[])
}

fn auth_app_with(envs: &[(&str, &str)]) -> Application {
  app::testing::configure()
    .with_envs(envs.iter().copied())
    .with_routing(|routing, _| {
      routing.api(api_routes).web(web_routes).routes(mcp_routes);
    })
    .create()
}

/// `config('sanctum.expiration')` of 60 minutes.
fn expiration_app() -> Application {
  auth_app_with(&[("SANCTUM_EXPIRATION", "60")])
}

/// A set `SANCTUM_STATEFUL_DOMAINS`, with Sanctum's placeholder for the request host.
fn stateful_domains_app() -> Application {
  auth_app_with(&[("SANCTUM_STATEFUL_DOMAINS", "example.test,__SANCTUM_CURRENT_REQUEST_HOST__")])
}

/// An `APP_URL` with a port, for `Sanctum::currentApplicationUrlWithPort()`.
fn app_url_with_port_app() -> Application {
  auth_app_with(&[("APP_URL", "http://example.test:8080")])
}

/// A phone session token, the kind that authenticates on every route.
async fn mobile_token(user: &User, expires_at: Option<Timestamp>) -> laravel::Result<NewAccessToken> {
  sanctum::create_token(user, "phone", &[token_abilities::MOBILE.to_owned()], expires_at).await
}

#[laravel::test(app = auth_app)]
async fn a_new_token_has_the_sanctum_format(app: Application) -> laravel::Result<()> {
  let user = User::factory().create().await?;
  let token = mobile_token(&user, None).await?;

  // `<id>|<prefix><40 letters and digits><crc32b of the 40>`, with the prefix of config/sanctum.rs.
  let (id, secret) = token.plain_text_token.split_once('|').expect("an id and a secret");
  assert_eq!(id, token.access_token.id.to_string());
  assert_eq!(secret.len(), 51);
  assert!(secret.starts_with("sz_"));
  let (entropy, checksum) = secret[3..].split_at(40);
  assert!(entropy.bytes().all(|byte| byte.is_ascii_alphanumeric()));
  assert_eq!(checksum, format!("{:08x}", php::crc32(entropy)));

  // The row holds the SHA-256 of the secret, the owner as Sanctum writes it, and the abilities as a JSON list.
  let stored = PersonalAccessToken::find_or_fail(token.access_token.id).await?;
  assert_eq!(stored.token, php::sha256_hex(secret));
  assert_eq!(stored.tokenable_type, "App\\Models\\User");
  assert_eq!(stored.tokenable_type, sanctum::TOKENABLE_TYPE);
  assert_eq!(stored.tokenable_id, user.id);
  assert_eq!(stored.name, "phone");
  assert_eq!(stored.abilities_list(), vec!["mobile".to_owned()]);
  assert_eq!(stored.last_used_at, None);
  assert_eq!(stored.expires_at, None);
  app
    .assert_database_has(
      "personal_access_tokens",
      json!({ "id": token.access_token.id, "abilities": "[\"mobile\"]" }),
    )
    .await;

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn a_valid_token_authenticates(app: Application) -> laravel::Result<()> {
  app.freeze_second();
  let user = User::factory().create().await?;
  let token = mobile_token(&user, None).await?;
  let id = token.access_token.id;

  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(&token.plain_text_token).await),
    format!(r#"200 {{"id":{},"token":{id}}}"#, user.id)
  );

  // The guard wrote `last_used_at`.
  let used = PersonalAccessToken::find_or_fail(id).await?;
  assert_eq!(used.last_used_at, Some(laravel::now().timestamp()));

  // Sanctum also finds a token without its id, by the hash of the whole text.
  let (_, secret) = token.plain_text_token.split_once('|').expect("an id and a secret");
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(secret).await),
    format!(r#"200 {{"id":{},"token":{id}}}"#, user.id)
  );

  // PHP `bearerToken()` reads the text after the last `Bearer `, in any letter case, up to the first comma.
  for header in [
    format!("bearer {}", token.plain_text_token),
    format!("Bearer {},x", token.plain_text_token),
    format!("Basic zz, Bearer {}", token.plain_text_token),
  ] {
    app.get("/api/foundation-auth/me").header("authorization", header).await.assert_ok();
  }

  // A token whose `expires_at` is still ahead.
  let later = mobile_token(&user, Some(laravel::now().timestamp().plus(1.hour()))).await?;
  app.get("/api/foundation-auth/me").token(&later.plain_text_token).await.assert_ok();

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn a_bad_token_does_not_authenticate(app: Application) -> laravel::Result<()> {
  let user = User::factory().create().await?;
  let token = mobile_token(&user, None).await?;
  let id = token.access_token.id;

  // No token, text that is no token, a wrong secret, an unknown id, an id that is no number, an empty secret.
  assert_eq!(wire(&app.get("/api/foundation-auth/me").await), UNAUTHENTICATED);
  assert_eq!(wire(&app.get("/api/foundation-auth/me").token("garbage").await), UNAUTHENTICATED);
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(format!("{id}|wrong")).await),
    UNAUTHENTICATED
  );
  let (_, secret) = token.plain_text_token.split_once('|').expect("an id and a secret");
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(format!("999999|{secret}")).await),
    UNAUTHENTICATED
  );
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(format!("x{id}|{secret}")).await),
    UNAUTHENTICATED
  );
  assert_eq!(wire(&app.get("/api/foundation-auth/me").token(format!("{id}|")).await), UNAUTHENTICATED);

  // PHP `bearerToken()` does not trim: after a second space the id is ` <id>`, which is no number.
  assert_eq!(
    wire(
      &app
        .get("/api/foundation-auth/me")
        .header("authorization", format!("Bearer  {}", token.plain_text_token))
        .await
    ),
    UNAUTHENTICATED
  );

  // A refused token leaves `last_used_at` alone.
  assert_eq!(PersonalAccessToken::find_or_fail(id).await?.last_used_at, None);

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn an_expired_token_does_not_authenticate(app: Application) -> laravel::Result<()> {
  app.freeze_second();
  let user = User::factory().create().await?;
  let token = mobile_token(&user, Some(laravel::now().timestamp())).await?;

  // The clock stands still, so `expires_at` equals now. `isPast()` is a strict compare: not past yet.
  app.get("/api/foundation-auth/me").token(&token.plain_text_token).await.assert_ok();

  app.travel(1.minute());
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(&token.plain_text_token).await),
    UNAUTHENTICATED
  );

  Ok(())
}

#[laravel::test(app = expiration_app)]
async fn a_token_older_than_the_global_expiration_does_not_authenticate(app: Application) -> laravel::Result<()> {
  app.freeze_second();
  let user = User::factory().create().await?;
  let token = mobile_token(&user, None).await?;
  let other = mobile_token(&user, None).await?;

  // `created_at->gt(now()->subMinutes(60))`: 59 minutes old passes, exactly 60 minutes old does not.
  app.travel(59.minutes());
  app.get("/api/foundation-auth/me").token(&token.plain_text_token).await.assert_ok();
  app.travel(1.minute());
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(&token.plain_text_token).await),
    UNAUTHENTICATED
  );

  // The PORT NOTE of `expired`: a NULL `created_at` counts as not expired. PHP failed on it.
  let mut access_token = other.access_token.clone();
  update!(access_token {
    created_at: None::<Timestamp>
  })
  .await?;
  app.get("/api/foundation-auth/me").token(&other.plain_text_token).await.assert_ok();

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn a_token_of_a_soft_deleted_or_banned_owner_does_not_authenticate(app: Application) -> laravel::Result<()> {
  let mut deleted = User::factory().create().await?;
  let deleted_token = mobile_token(&deleted, None).await?;
  app
    .get("/api/foundation-auth/me")
    .token(&deleted_token.plain_text_token)
    .await
    .assert_ok();
  update!(deleted { deleted_at: laravel::now() }).await?;
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(&deleted_token.plain_text_token).await),
    UNAUTHENTICATED
  );

  let banned = create!(User::factory() { is_banned: true }).await?;
  let banned_token = mobile_token(&banned, None).await?;
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(&banned_token.plain_text_token).await),
    UNAUTHENTICATED
  );
  // A banned owner's token authenticates nowhere, also not on the MCP endpoint.
  app
    .get("/mcp/foundation-auth")
    .header("accept", "application/json")
    .token(&banned_token.plain_text_token)
    .await
    .assert_status(401);

  // A token whose owner row is gone.
  let orphan = User::factory().create().await?;
  let orphan_token = mobile_token(&orphan, None).await?;
  orphan.delete().await?;
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(&orphan_token.plain_text_token).await),
    UNAUTHENTICATED
  );

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn an_agent_token_authenticates_only_on_mcp_paths(app: Application) -> laravel::Result<()> {
  let user = User::factory().create().await?;
  let token = sanctum::create_token(&user, "agent", &["transit.approve".to_owned()], None).await?;

  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").token(&token.plain_text_token).await),
    UNAUTHENTICATED
  );
  assert_eq!(
    wire(&app.get("/mcp/foundation-auth").token(&token.plain_text_token).await),
    format!(r#"200 {{"id":{},"token":{}}}"#, user.id, token.access_token.id)
  );

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn optional_user_is_none_for_a_guest_and_some_for_a_token_request(app: Application) -> laravel::Result<()> {
  let user = User::factory().create().await?;
  let token = mobile_token(&user, None).await?;

  // A stateless guest is a guest, not the 500 of `Auth<User>`.
  assert_eq!(
    wire(&app.get("/api/foundation-auth/optional").await),
    r#"200 {"guest":true,"id":null,"token":null}"#
  );
  // A bad token on an optional route is a guest too.
  assert_eq!(
    wire(&app.get("/api/foundation-auth/optional").token("garbage").await),
    r#"200 {"guest":true,"id":null,"token":null}"#
  );
  assert_eq!(
    wire(&app.get("/api/foundation-auth/optional").token(&token.plain_text_token).await),
    format!(r#"200 {{"guest":false,"id":{},"token":{}}}"#, user.id, token.access_token.id)
  );
  // `acting_as` runs no guard: a user without a current access token, as Pest `actingAs`.
  assert_eq!(
    wire(&app.get("/api/foundation-auth/optional").acting_as(&user).await),
    format!(r#"200 {{"guest":false,"id":{},"token":null}}"#, user.id)
  );

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn when_stateful_starts_a_session_only_for_a_stateful_referer(app: Application) -> laravel::Result<()> {
  // No `Referer` and no `Origin`: a token call or a foreign client. No session, no cookie.
  let stateless = app.get("/api/foundation-auth/session").await;
  assert_eq!(wire(&stateless), r#"200 {"session":false}"#);
  stateless.assert_header_missing("set-cookie");

  // `from("/")` sends `Referer: http://localhost/`, the host of the request and of APP_URL.
  let stateful = app.get("/api/foundation-auth/session").from("/").await;
  assert_eq!(wire(&stateful), r#"200 {"session":true}"#);
  stateful.assert_cookie_present("XSRF-TOKEN");

  // `Origin` counts when `Referer` is missing, and a port that is not in the list does not.
  assert_eq!(
    wire(&app.get("/api/foundation-auth/session").header("origin", "http://localhost").await),
    r#"200 {"session":true}"#
  );
  assert_eq!(
    wire(&app.get("/api/foundation-auth/session").header("origin", "http://localhost:3000").await),
    r#"200 {"session":true}"#
  );
  assert_eq!(
    wire(&app.get("/api/foundation-auth/session").header("origin", "http://localhost:9999").await),
    r#"200 {"session":false}"#
  );

  // A foreign page, and a host that only starts like ours.
  for referer in ["https://evil.example/", "http://localhost.evil.example/page"] {
    let foreign = app.get("/api/foundation-auth/session").header("referer", referer).await;
    assert_eq!(wire(&foreign), r#"200 {"session":false}"#);
    foreign.assert_header_missing("set-cookie");
  }

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn the_request_host_is_stateful(app: Application) -> laravel::Result<()> {
  // `api.localhost` is in no list. It is stateful only when the request itself is for that host.
  assert_eq!(
    wire(&app.get("/api/foundation-auth/session").header("origin", "http://api.localhost").await),
    r#"200 {"session":false}"#
  );
  assert_eq!(
    wire(
      &app
        .get("/api/foundation-auth/session")
        .header("host", "api.localhost")
        .header("origin", "http://api.localhost")
        .await
    ),
    r#"200 {"session":true}"#
  );

  Ok(())
}

#[laravel::test(app = stateful_domains_app)]
async fn a_set_stateful_domains_variable_replaces_the_default_list(app: Application) -> laravel::Result<()> {
  assert_eq!(
    wire(&app.get("/api/foundation-auth/session").header("origin", "https://example.test").await),
    r#"200 {"session":true}"#
  );
  // The placeholder is the host of the request.
  assert_eq!(
    wire(&app.get("/api/foundation-auth/session").header("origin", "http://localhost").await),
    r#"200 {"session":true}"#
  );
  // The hosts of the default list are gone.
  for origin in ["http://localhost:3000", "http://127.0.0.1"] {
    assert_eq!(
      wire(&app.get("/api/foundation-auth/session").header("origin", origin).await),
      r#"200 {"session":false}"#
    );
  }

  Ok(())
}

#[laravel::test(app = app_url_with_port_app)]
async fn the_host_and_port_of_app_url_are_stateful(app: Application) -> laravel::Result<()> {
  // The request is for another host, so only the `APP_URL` entry of the list can match.
  assert_eq!(
    wire(
      &app
        .get("/api/foundation-auth/session")
        .header("host", "other.test")
        .header("origin", "http://example.test:8080")
        .await
    ),
    r#"200 {"session":true}"#
  );
  assert_eq!(
    wire(
      &app
        .get("/api/foundation-auth/session")
        .header("host", "other.test")
        .header("origin", "http://example.test")
        .await
    ),
    r#"200 {"session":false}"#
  );

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn the_session_user_wins_on_a_stateful_request(app: Application) -> laravel::Result<()> {
  let user = User::factory().create().await?;
  let other = User::factory().create().await?;
  let token = mobile_token(&other, None).await?;
  let login = app.post(format!("/foundation-auth/login-as/{}", user.id)).await;
  login.assert_ok();

  // From our own page the session cookie logs the user in on the API route, with no current access token.
  assert_eq!(
    wire(&app.get("/api/foundation-auth/me").from("/").with_cookies_from(&login).await),
    format!(r#"200 {{"id":{},"token":null}}"#, user.id)
  );
  assert_eq!(
    wire(&app.get("/api/foundation-auth/optional").from("/").with_cookies_from(&login).await),
    format!(r#"200 {{"guest":false,"id":{},"token":null}}"#, user.id)
  );
  // config('sanctum.guard') is ['web']: the session user wins over a bearer token of somebody else.
  assert_eq!(
    wire(
      &app
        .get("/api/foundation-auth/me")
        .from("/")
        .with_cookies_from(&login)
        .token(&token.plain_text_token)
        .await
    ),
    format!(r#"200 {{"id":{},"token":null}}"#, user.id)
  );

  // The same cookies without a stateful `Referer`: the request has no session, so the user is a guest.
  assert_eq!(wire(&app.get("/api/foundation-auth/me").with_cookies_from(&login).await), UNAUTHENTICATED);
  // A guest from our own page gets the 401, not a 500.
  assert_eq!(wire(&app.get("/api/foundation-auth/me").from("/").await), UNAUTHENTICATED);
  assert_eq!(
    wire(&app.get("/api/foundation-auth/optional").from("/").await),
    r#"200 {"guest":true,"id":null,"token":null}"#
  );

  Ok(())
}

#[laravel::test(app = auth_app)]
async fn the_user_provider_does_not_find_a_soft_deleted_user(app: Application) -> laravel::Result<()> {
  let mut user = User::factory().create().await?;

  assert_eq!(Users.find(&user.id).await?.map(|found| found.id), Some(user.id));
  assert!(Users.find(&(user.id + 1000)).await?.is_none());
  // `retrieveByCredentials`: the user of an email. The app has no password login, `auth.attempt` of tests/probe calls it.
  assert_eq!(Users.find_for_login(&user.email).await?.map(|found| found.id), Some(user.id));
  assert!(Users.find_for_login("nobody@example.com").await?.is_none());

  // `update_password` also writes `updated_at`, as PHP `forceFill(..)->save()`.
  app.freeze_second();
  app.travel(1.hour());
  Users.update_password(&user, &user.password).await?;
  let saved = User::find_or_fail(user.id).await?;
  assert_eq!(saved.updated_at, Some(laravel::now().timestamp()));

  Users.update_remember_token(&user, "a-new-remember-token").await?;
  assert_eq!(User::find_or_fail(user.id).await?.updated_at, saved.updated_at);
  app
    .assert_database_has("users", json!({ "id": user.id, "remember_token": "a-new-remember-token" }))
    .await;

  update!(user { deleted_at: laravel::now() }).await?;
  assert!(Users.find(&user.id).await?.is_none());
  assert!(Users.find_for_login(&user.email).await?.is_none());
  assert!(User::find(user.id).await?.is_some());

  Ok(())
}

// PORT STATUS
//   source:     none (tests of the shared auth files; the PHP behavior is vendor/laravel/sanctum and tests/Feature/AdminApiRoutesTest.php:144 to 170)
//   confidence: medium
//   todos:      1
//   notes:      the routes are test-only, added by auth_app_with with a second with_routing (routing.api/web/routes push a file each, http/routing/files.rs:26 to 42) and #[laravel::test(app = auth_app)] (verified.md 15.2); api_routes carries the three WhenStateful middleware itself until app.rs has them (the TODO); the Users provider is called on the unit struct because app.rs still registers model::Users<User> and a second auth.session panics; not from verified.md: with_envs over a slice of (&str, &str) with an override of APP_URL, `.header("host", ..)` and `.header("authorization", String)` on a test request (framework tests/defaults.rs:67), Timestamp.plus(1.hour()), update! of created_at to None::<Timestamp>, `&user.password` as &PasswordHash.
//   review:     4 fixed, 0 rejected
