use laravel::auth::Auth;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use serde_json::json;

use crate::models::user::User;

#[middleware]
pub async fn handle(auth: Auth<User>, request: Request, next: Next) -> laravel::Result<Response> {
  // PORT NOTE: `$request->user()` is `Auth<User>`. Every `superadmin` route is behind `auth` (web) or `auth:sanctum`
  // (`Authenticate::via::<SanctumGuard>()`, api), which puts the user where `Auth<User>` reads it. On an api route
  // without a guard the argument is a 500 (verified.md 12.5).
  if !auth.user().await?.is_some_and(|user| user.is_super_admin()) {
    return Ok(Json(json!({ "message": "Unauthorized" })).with_status(403));
  }
  Ok(next.run(request).await)
}

// PORT STATUS
//   source:     app/Http/Middleware/SuperAdmin.php (17 lines)
//   confidence: high
//   todos:      0
//   notes:      route middleware for the PHP alias superadmin (super_admin::handle); it must run after the route's auth guard (Authenticate or Authenticate::via::<SanctumGuard>()), never bare on a stateless api route.
//   review:     0 fixed, 0 rejected
