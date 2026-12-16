use laravel::auth::Auth;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use serde_json::json;

use crate::models::user::User;
use crate::support::auth::sanctum;

/// The admin JSON API is for the browser admin pages: a signed-in session only.
///
/// Every Bearer token is refused. A mobile token would carry its owner's full
/// admin rights, without CSRF, for as long as it keeps being refreshed, and no
/// app screen uses these routes; agent tokens never authenticate here at all
/// (TokenAbilities) and keep their own authorizer on /mcp.
#[middleware]
pub async fn handle(auth: Auth<User>, request: Request, next: Next) -> laravel::Result<Response> {
  // PORT NOTE: `$request->user()` is `Auth<User>`. The admin group runs `auth:sanctum`
  // (`Authenticate::via::<SanctumGuard>()`) before this middleware, which puts the user where `Auth<User>` reads it.
  // Without that guard first the argument is a 500 on a stateless call (verified.md 12.5).
  let user = auth.user().await?;
  if user.as_ref().is_some_and(|user| user.is_banned) {
    return Ok(Json(json!({ "message": "هذا الحساب محظور." })).with_status(403));
  }

  // `$user?->currentAccessToken()`: no user, no token. A session user has none either (auth.md 5.1).
  // PERF(port): PHP read the token that the guard had loaded. `current_access_token` runs one `find` for a token
  // request (`once_for`, so one a request).
  let token = if user.is_some() { sanctum::current_access_token().await? } else { None };
  if token.is_some() {
    return Ok(Json(json!({ "message": "لوحة الإدارة متاحة من المتصفح فقط، ولا تقبل رموز التطبيق." })).with_status(403));
  }

  // PORT NOTE: an error from inside comes back as a placeholder response, and the error boundary renders it after
  // every middleware. The boundary adds each header of the placeholder that the rendered error lacks
  // (laravel-rust-http-0.1.3/src/errors/boundary.rs, keep_headers), so a 403 or a 422 gets this header too, as in PHP.
  // `with_header` replaces the header (response_headers.rs:174). `default_cache_control::handle` is the outermost
  // global middleware (app.rs), so it sees this value and keeps it, whatever the order in routes/admin.rs.
  let response = next.run(request).await;

  Ok(response.with_header("cache-control", "no-store, private"))
}

// PORT STATUS
//   source:     app/Http/Middleware/FirstPartyAdminTransport.php (37 lines)
//   confidence: high
//   todos:      0
//   notes:      admin group middleware (first_party_admin_transport::handle), after Authenticate::via::<SanctumGuard>() in the tuple of routes/admin.rs; sanctum::current_access_token after the guard is asserted by tests/foundation/auth.rs (the token id for a bearer, None for acting_as), green in CI; the port of AdminApiRoutesTest checks the token 403 and the cache-control of a 201; a handler error keeps the header through the boundary's keep_headers (framework source, not verified.md).
//   review:     1 fixed, 0 rejected
