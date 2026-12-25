use laravel::auth::Auth;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use serde_json::json;

use crate::models::user::User;
use crate::support::auth::sanctum;

/// Who may open the agent tokens page and mint, list or revoke tokens.
///
/// Any account that holds at least one capability may manage tokens for itself.
/// That is safe because a token is a ceiling, never a grant: TokenIssuer clamps
/// its abilities to the owner's live permissions, and every agent call checks
/// the owner's permissions again. Superadmins additionally manage everyone's
/// tokens; ApiTokenAdminController narrows everything else to the caller.
///
/// The request must come from a browser session, not a bearer token. Otherwise
/// an agent holding a narrow token could call these endpoints to mint itself a
/// fresh token with everything its owner holds, escaping its own ceiling.
#[middleware]
pub async fn handle(auth: Auth<User>, request: Request, next: Next) -> laravel::Result<Response> {
  // PORT NOTE: `$request->user()` is `Auth<User>`. Both `agent_tokens` mounts are behind `auth:web,sanctum` or
  // `auth:sanctum` (`Authenticate::via::<SanctumGuard>()`), which puts the user where `Auth<User>` reads it. On an
  // api route without that guard the argument is a 500 (verified.md 12.5).
  let user = auth.user().await?;

  let Some(user) = user.filter(|user| !user.is_banned) else {
    return Ok(Json(json!({ "message": "Unauthorized" })).with_status(403));
  };

  // `$user->currentAccessToken() instanceof PersonalAccessToken`: `None` for a session user (auth.md 5.1).
  // PERF(port): PHP read the token that the guard had loaded. `current_access_token` runs one `find` for a token
  // request (`once_for`, so one a request).
  if sanctum::current_access_token().await?.is_some() {
    return Ok(
      Json(json!({
        "message": "Agent tokens are managed from a signed-in browser session, not with an API token.",
      }))
      .with_status(403),
    );
  }

  if !user.is_super_admin() && user.effective_permissions().is_empty() {
    return Ok(Json(json!({ "message": "Unauthorized" })).with_status(403));
  }

  Ok(next.run(request).await)
}

// PORT STATUS
//   source:     app/Http/Middleware/AgentTokensAccess.php (45 lines)
//   confidence: high
//   todos:      0
//   notes:      route middleware for the PHP alias agent_tokens (agent_tokens_access::handle); it must run after Authenticate::via::<SanctumGuard>() (web.php:410, admin.php:721 and :734); sanctum::current_access_token after the guard is asserted by tests/foundation/auth.rs (a_valid_token_authenticates and optional_user_is_none_for_a_guest_and_some_for_a_token_request: the token id for a bearer, None for acting_as), green in CI; no PHP test pins the bearer 403 of this middleware.
//   review:     0 fixed, 1 rejected
