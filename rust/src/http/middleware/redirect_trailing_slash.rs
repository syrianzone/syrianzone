use laravel::http::{Next, middleware};
use laravel::prelude::*;
use percent_encoding::percent_decode_str;

/// Permanently redirects GET/HEAD requests with a trailing slash (other than `/`)
/// to the slash-less path, preserving the query string.
///
/// Production serves behind Caddy → Nginx (`serversideup/php:8.4-fpm-nginx`),
/// where `try_files $uri $uri/ /index.php?$query_string` redirects bare real
/// directory paths like `/syid-assets` to `/syid-assets/` (and 403s them).
/// Skipping real `public/` directories that have no matching route
/// prevents a redirect loop, while directories that do have a route (like
/// `/tierlist`, which Nginx explicitly passes to PHP) still canonicalize.
///
/// PORT NOTE: global and prepended, so it runs before routing, which ignores a trailing slash (core.md D7).
#[middleware]
pub async fn handle(request: Request, next: Next) -> Response {
  if !["GET", "HEAD"].contains(&request.method().as_str()) {
    return next.run(request).await;
  }

  // PORT NOTE: `getPathInfo()` is the raw path, as `request.path()` is: the path of the URI as the client sent it, not
  // decoded (http/http/request.rs:421 to 431). Owned, because `next.run` takes the request. The test unit checks the
  // cases of TrailingSlashAndLegacyRedirectTest.php: `//evil.com/` goes to `/evil.com`, and the query stays as sent.
  let path = request.path().to_owned();
  if path == "/" || !path.ends_with('/') {
    return next.run(request).await;
  }

  // Strip all trailing slashes and any leading slashes/backslashes so
  // protocol-relative paths like `//evil.com/` collapse to `/evil.com`
  // rather than `//evil.com` (an open redirect).
  let trimmed = path.trim_end_matches('/').trim_start_matches(['/', '\\']);
  let mut target = format!("/{trimmed}");

  let method = request.method().as_str().to_owned();
  if !trimmed.is_empty() && is_static_public_directory(trimmed, &target, &method).await {
    return next.run(request).await;
  }

  // PORT NOTE: the server's `QUERY_STRING` is the query as the client sent it, and the URI keeps it. Its fallback,
  // `getQueryString()`, reads the same variable and is empty when it is, so one read is left.
  let query = request.uri().query();

  if let Some(query) = query.filter(|query| !query.is_empty()) {
    target.push('?');
    target.push_str(query);
  }

  Redirect::to(target).permanent().into_response()
}

async fn is_static_public_directory(trimmed: &str, target: &str, method: &str) -> bool {
  // PORT NOTE: `rawurldecode`. A byte that is not UTF-8 becomes U+FFFD here, where PHP kept the byte: no directory
  // under `public/` has such a name.
  let decoded = percent_decode_str(trimmed).decode_utf8_lossy();
  if decoded.contains("..") || decoded.contains('\0') {
    return false;
  }

  // PORT NOTE: Laravel's `public_path` trims the leading slashes of its argument (a decoded `%2F`). `Path::join`
  // with an absolute path would replace the base, so they are trimmed here too.
  let config = laravel::config();
  let directory = config.app.public_path(decoded.trim_start_matches('/'));
  if !tokio::fs::metadata(&directory).await.is_ok_and(|metadata| metadata.is_dir()) {
    return false;
  }

  // TODO(port): `Route::getRoutes()->match(Request::create($target, $method))` is not ported. Until it is, every
  // directory under public/ counts as one without a route, so `/tierlist/` is not redirected, where
  // tests/Feature/Seo/TrailingSlashAndLegacyRedirectTest.php expects a 301. `/syid-assets/` stays unredirected.
  // Two sources exist, and neither is enough here yet:
  // - `RouteTable::iter()` gives the method and uri pattern of every route (http/routing/table.rs:173), but only
  //   `Application::routes()` reaches the table (laravel-rust-0.1.3/src/foundation/mod.rs:276). A middleware has no
  //   `Application`, `.booted(..)` gets a `Container`, and `Context::part` is on a trait the crate does not export.
  // - `crate::routes::names::name_of(method, uri)` matches route patterns of named routes only, and the PHP route
  //   `tierlist` has no name (porting/golden/routes.json).
  // A fix: a generated table of every PHP route (method, uri) from routes.json next to ROUTE_NAMES, and a match of
  // `target` against its patterns here. Under public/ only `tierlist`, `tierlist/leaderboard` and
  // `og/r/{type}/{key}.{format}` have a route.
  let _ = (target, method);
  true
}

// PORT STATUS
//   source:     app/Http/Middleware/RedirectTrailingSlash.php (77 lines)
//   confidence: medium
//   todos:      1
//   notes:      global, prepended (core.md section 3); the route match of is_static_public_directory is the TODO (the 'tierlist' case of the trailing slash test fails until it is done; it needs a table of all PHP routes, named and unnamed); tokio::fs::metadata, percent_decode_str and request.uri().query() are not from verified.md.
//   review:     3 fixed, 0 rejected
