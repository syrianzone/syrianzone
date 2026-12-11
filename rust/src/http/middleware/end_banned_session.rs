use laravel::auth::Auth;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use serde_json::json;

use crate::models::user::User;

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
///
/// PORT NOTE: PHP ran `Authenticate` and `ThrottleRequests` before this middleware on a guarded route: its
/// `prependToPriorityList` named a class outside the priority list. Here it runs with its group, before every route
/// guard, so a banned session ends before the guard sees it. The answers are the same (auth.md gotcha 5).
#[middleware]
pub async fn handle(auth: Auth<User>, request: Request, next: Next) -> laravel::Result<Response> {
  // PORT NOTE: `hasSession()`. The `Auth<User>` argument is extracted before this line, and it is a 500 on a request
  // with no session and no guard user (http/auth/guard.rs:339 to 358). So the check passes on only a request whose
  // user was put there without a session (`acting_as`), and this must run in the web group and, in the api group,
  // inside `WhenStateful` (auth.md section 4). Registered bare on the api group, it turns every stateless call into a
  // 500. The check stays as the PHP guard.
  if request.session().is_err() {
    return Ok(next.run(request).await);
  }

  // PORT NOTE: `Auth::guard('web')->user()`. Without a request guard's user, `Auth<User>` is the session guard, which
  // is PHP's `web` guard (http/auth/guard.rs:339). Group middleware run before the route's own, so no route guard has
  // put another user here (verified.md section 7, the order from the docs).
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
//   notes:      register as end_banned_session::handle in web and WhenStateful(end_banned_session::handle) in api, never bare on api (the Auth<User> argument is a 500 without a session); the body is the worked example of auth.md section 11, with the User path of src/models/user.rs.
//   review:     2 fixed, 0 rejected
