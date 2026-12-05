//! Symfony's default `Cache-Control` (core.md D6). Every PHP response was a Symfony `Response`, and its
//! `ResponseHeaderBag` sent `Cache-Control: no-cache, private` when the code set none. Laravel Rust sends none, so this
//! middleware adds it. `src/app.rs` prepends it to the global middleware, so it sees the final headers.

use laravel::http::{Next, header, middleware};
use laravel::prelude::*;

/// Sets `Cache-Control: no-cache, private` on a response that has no `Cache-Control`, as Symfony did.
#[middleware]
pub async fn handle(request: Request, next: Next) -> Response {
  let response = next.run(request).await;

  // PORT NOTE: Symfony sent `private, must-revalidate` instead when the response had `Last-Modified` or `Expires`
  // (ResponseHeaderBag::computeCacheControlValue). No PHP response took that branch: the two `response()->file` calls
  // of OgCardController set their own `Cache-Control`. A response that set one without `public` or `private` got
  // `, private` from Symfony: the handler writes the directives that PHP sent (DECISIONS.md, Wire format).
  //
  // TODO(port): as a global middleware this also stamps the files that the framework serves from `public/` (ServeDir
  // runs inside the global middleware, laravel-rust-http-0.1.3/src/routing/table.rs:683). PHP never saw those
  // requests: nginx served them, and `/build/assets` with `public, max-age=31536000, immutable`
  // (docker/server-opts.d/assets-compression.conf). Decide where asset caching lives before cutover.
  if response.headers().contains_key(header::CACHE_CONTROL) {
    return response;
  }

  response.with_header("cache-control", "no-cache, private")
}

// PORT STATUS
//   source:     none, a shared file (DECISIONS.md); the PHP side is vendor/symfony/http-foundation/ResponseHeaderBag.php (267 lines), computeCacheControlValue
//   confidence: high
//   todos:      1
//   notes:      the contract of core.md section 2; next.run(..).with_header is verified.md 7, headers().contains_key goes through Response's Deref to http::Response as no_cookies_on_public_cache.rs does; an error that no route renders (405, an unknown path without a fallback) is rendered after the global middleware and gets no header (core.md gotcha 7).
//   review:     0 fixed, 0 rejected
