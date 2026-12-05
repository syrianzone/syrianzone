use laravel::http::{Next, header, middleware};
use laravel::prelude::*;

/// Removes `Set-Cookie` from an /api response that says it is publicly
/// cacheable.
///
/// A first-party request to the API is stateful (`WhenStateful`, Sanctum
/// `statefulApi()` in PHP), so the session and XSRF cookies are attached after
/// the handler returns. On a `Cache-Control: public` response a shared cache
/// would either replay one visitor's cookies to another or refuse to store the
/// response at all. A public response is the same for everyone, so it never
/// needs to set one.
///
/// Global, not in the `api` group: the cookies are added inside that group, and
/// only a middleware outside it sees them on the way out.
#[middleware]
pub async fn handle(request: Request, next: Next) -> Response {
  // PORT NOTE: `next.run` takes the request, so the path is tested before it runs.
  let is_api = request.resembles("api") || request.resembles("api/*");
  let mut response = next.run(request).await;

  if is_api
    && has_cache_control_directive(&response, "public")
    && !has_cache_control_directive(&response, "private")
    && !has_cache_control_directive(&response, "no-store")
  {
    // PORT NOTE: `removeCookie` for each cookie, then `remove('Set-Cookie')`: one removal of every `Set-Cookie` here.
    // The group's cookie middleware write their headers on the way out, before this global one sees the response:
    // StartSession (http/session/middleware.rs:109), PreventRequestForgery (http/session/forgery.rs:165) and the queued
    // cookies of EncryptCookies (http/cookie/mod.rs:186).
    response.headers_mut().remove(header::SET_COOKIE);
  }

  response
}

/// Symfony `ResponseHeaderBag::hasCacheControlDirective`: a directive name of `Cache-Control`, in any case.
///
/// PORT NOTE: Symfony reads a computed header that adds `private` when the response has neither `public` nor
/// `private`. `handle` asks for `private` only when `public` is there, so the header as sent gives the same answers.
/// Symfony does not split a quoted value (`no-cache="a, b"`) and this does: no header of the app quotes one.
fn has_cache_control_directive(response: &Response, key: &str) -> bool {
  response
    .headers()
    .get_all(header::CACHE_CONTROL)
    .iter()
    .filter_map(|value| value.to_str().ok())
    .flat_map(|value| value.split(','))
    .any(|directive| directive.split('=').next().unwrap_or_default().trim().eq_ignore_ascii_case(key))
}

// PORT STATUS
//   source:     app/Http/Middleware/NoCookiesOnPublicCache.php (42 lines)
//   confidence: high
//   todos:      0
//   notes:      global, appended (core.md section 3); headers_mut and get_all come from the http crate through Response's Deref, not from verified.md; test unit: a public /api response to a stateful request (Referer of our pages) has no Set-Cookie.
//   review:     0 fixed, 1 rejected
