//! PHP `->where($name, $pattern)` on a route or a group: `.middleware(constrain::handle("slug", "[a-z0-9-]+"))`, one for
//! each parameter. Laravel Rust has no pattern constraint on a route parameter (core.md section 4.2, D4).
//!
//! PORT NOTE: PHP tried the next route when a pattern failed, and answered 404 when none matched. Here the route has
//! matched already, so the 404 comes after the middleware of the groups: a guest on a guarded route gets the 401 first.
//! The routes that relied on the fall-through are in core.md section 4.3.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex, PoisonError};

use laravel::http::{Next, middleware};
use laravel::prelude::*;
use regex::Regex;

/// The compiled patterns, one for each pattern text of the route files.
static PATTERNS: LazyLock<Mutex<HashMap<&'static str, Regex>>> = LazyLock::new(Mutex::default);

/// PHP `->where($name, $pattern)`: a route parameter that does not match the whole pattern answers 404.
#[middleware]
pub async fn handle(request: Request, next: Next, name: &'static str, pattern: &'static str) -> laravel::Result<Response> {
  // A route without the parameter passes, as in PHP: a group `where` also covers routes that do not have it.
  let matches = request.route(name).is_none_or(|value| {
    let mut patterns = PATTERNS.lock().unwrap_or_else(PoisonError::into_inner);
    // Laravel compiles a route to `{^..$}sDu` (vendor/symfony/routing/RouteCompiler.php:224, the `utf8` option of
    // Illuminate/Routing/Route.php:1484) and matches the decoded path: the whole value, `.` also matches a line break,
    // and a repetition counts characters, not bytes. `request.route` is the decoded value.
    let regex = patterns
      .entry(pattern)
      .or_insert_with(|| Regex::new(&format!(r"(?s)\A(?:{pattern})\z")).expect("valid route pattern"));

    regex.is_match(value)
  });
  laravel::abort_if(!matches, 404)?;

  Ok(next.run(request).await)
}

// PORT STATUS
//   source:     none, a shared file (DECISIONS.md); the PHP side is Route::where in vendor/laravel/framework/src/Illuminate/Routing/Route.php (1573 lines) and vendor/symfony/routing/RouteCompiler.php (339 lines)
//   confidence: medium
//   todos:      0
//   notes:      the form of core.md section 4.2 plus the (?s) flag of Symfony's `s`; laravel::abort_if is verified.md 6.1 and the #[middleware] parameters &'static str are verified.md 7; request.route inside a route or group middleware is from the framework source only (laravel-rust-http routing/request.rs:66, and table.rs:738 sets the current route outside the route's and the group's middleware), verified.md 4 reads it in a handler, so tests/foundation/http.rs is its first check; a misspelled parameter name checks nothing, so copy the name from the URI.
//   review:     2 fixed, 0 rejected
