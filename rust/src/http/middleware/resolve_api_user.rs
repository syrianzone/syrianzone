use laravel::auth::{Authenticate, RequestGuard};
use laravel::http::{Next, middleware};
use laravel::prelude::*;

use crate::support::auth::sanctum::{self, SanctumGuard};

/// Resolve a Sanctum bearer token on a mount that does not require `auth:sanctum`.
///
/// Some endpoints answer both a browser session and a mobile token, and some are
/// open to guests but behave differently for a signed-in caller. Without this
/// middleware each of those handlers reached for
/// `$request->user() ?? Auth::guard('sanctum')->user()`: the same rule copied
/// per action, and only one copy also told the rest of the request about the
/// token user through `setUserResolver()`. That difference meant an action that
/// resolved a token and then called `$request->user()` (or `authorize()`) saw a
/// guest.
///
/// Applied to the guest-allowed mounts only: inside an `auth:sanctum` group the
/// framework has already resolved and installed the user, and this is a no-op.
///
/// TODO(port): calls crate::support::auth::sanctum::{optional_user, SanctumGuard}, not ported yet (auth.md section 6).
#[middleware]
pub async fn handle(request: Request, next: Next) -> laravel::Result<Response> {
  // PORT NOTE: `$request->user()` is `sanctum::optional_user`: `request.user()` on a stateless route without a guard
  // user is a 500 (auth.md 5.1). The two PHP `if`s are one, as clippy wants.
  // `setUserResolver(fn () => $user)` is `Authenticate::via`: it asks the guard again, which answers from the
  // request's `#[laravel::once]` lookup, and puts the user where `Auth<User>`, `Authenticated<User>` and
  // `request.user()` read it (verified.md 12.5).
  if sanctum::optional_user(&request).await?.is_none() && SanctumGuard.user(&request).await?.is_some() {
    return Authenticate::via::<SanctumGuard>().handle(request, next).await;
  }

  Ok(next.run(request).await)
}

// PORT STATUS
//   source:     app/Http/Middleware/ResolveApiUser.php (39 lines)
//   confidence: medium
//   todos:      1
//   notes:      route middleware for the PHP alias api_user (resolve_api_user::handle); needs src/support/auth/sanctum.rs (SanctumGuard, optional_user) from the foundation; the Authenticate::via hand-off is verified.md 12.5, request.authenticated() inside optional_user is not.
