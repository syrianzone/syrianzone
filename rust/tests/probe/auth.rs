use app::probe::auth::{PersonalAccessToken, issue_token};
use laravel::model::create;
use laravel::testing::prelude::*;

use app::models::user::User;

use crate::support::{self, wire};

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
