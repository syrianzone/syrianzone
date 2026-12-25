//! Sanctum's `statefulApi()`. Shared file with no PHP source of ours (DECISIONS.md, shared files): a port of
//! `vendor/laravel/sanctum/src/Http/Middleware/EnsureFrontendRequestsAreStateful.php`.
//!
//! The api group has no session. `/api` gets cookie decryption, the browser session and the CSRF check only for a
//! request from our own pages, so a token call writes no session row.

use laravel::http::{Middleware, Next};
use laravel::prelude::*;

use crate::support::auth::sanctum;

/// `EnsureFrontendRequestsAreStateful::handle`: runs the wrapped middleware only when `Referer` or `Origin` names a
/// stateful host of `config/sanctum.rs`, and calls `next` when not.
///
/// PORT NOTE: PHP ran one pipeline of `EncryptCookies`, `AddQueuedCookiesToResponse`, `StartSession`,
/// `ValidateCsrfToken` and `AuthenticateSession` inside one middleware. Here each member is wrapped by itself:
/// `WhenStateful(EncryptCookies::except([..]))`, `WhenStateful(StartSession)`, `WhenStateful(csrf)`, in that order
/// (auth.md section 4). The framework's `EncryptCookies` also adds the queued cookies. `configureSecureCookieSessions`
/// (`http_only`, `same_site: lax`) is the framework's default, and the request attribute `sanctum` has no reader.
///
/// PORT NOTE: `AuthenticateSession` has no member here, and the answer after a password change differs. PHP logged
/// the device out, flushed the session and threw `AuthenticationException`: a 401 `Unauthenticated.` on every
/// stateful `/api` request, also on a route that allows a guest. The framework's session guard invalidates the
/// session and logs nobody in (http/auth/guard.rs:647 to 656), so the request goes on as a guest: a 401 behind a
/// guard, a guest answer on an `api_user` route. The guard also does this on web routes, where PHP ran no such test.
/// `UserAdminService::update` and the account purge write `users.password`, so a user can see this (auth.md gotcha 4).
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

// PORT STATUS
//   source:     vendor/laravel/sanctum/src/Http/Middleware/EnsureFrontendRequestsAreStateful.php (93 lines; shared file, no PHP source in app/)
//   confidence: medium
//   todos:      0
//   notes:      a generic middleware type over `M: Middleware` is not in verified.md (the shape is verified.md 7 StampVersion); app.rs wraps EncryptCookies, StartSession, PreventRequestForgery, auto_login_dev_user::handle and end_banned_session::handle with it in the api group (auth.md section 4); `from_frontend` is in support/auth/sanctum.rs; AuthenticateSession is not ported: after a password change the request goes on as a guest where PHP answered 401 (PORT NOTE).
//   review:     1 fixed, 0 rejected
