//! A public, cacheable JSON response with an ETag, answering 304 Not Modified when the client already holds the same
//! payload.
//!
//! The read-only public endpoints (directories, civic datasets) share it so every one of them caches the same way.
//! Symfony did the conditional-request work in PHP: it accepts weak validators and a list of ETags in
//! `If-None-Match`, which an exact string comparison would miss. `not_modified` ports that check.
//!
//! PORT NOTE: PHP changed the response in place and returned nothing, so the caller returned its own response. Here
//! `share` and `revalidate` take the `Envelope` and give back the response, which the caller returns. `make` has no
//! `Envelope` to pass, so it calls `respond` where PHP called `share`.
//!
//! PORT NOTE: the ETag is the SHA-1 of the bytes this app sends. PHP escaped `/` and non-ASCII letters, so the tags
//! differ from the PHP ones, and a client's first revalidation after the cutover gets a 200.

use laravel::axum::body::Body;
use laravel::axum::http;
use laravel::http::HeaderValue;
use laravel::prelude::*;
use serde::Serialize;

use crate::http::responses::envelope::Envelope;
use crate::support::php;

pub const MAX_AGE: u64 = 300;

/// PHP `make($request, $payload, $maxAge = self::MAX_AGE)`: pass `MAX_AGE` for the default.
pub fn make(request: &Request, payload: impl Serialize, max_age: u64) -> laravel::Result<Response> {
  let content = serde_json::to_vec(&payload)?;

  Ok(respond(request, StatusCode::OK, content, &public(max_age)))
}

/// The same caching on a response that is already built (an Envelope). Only for an answer that is the same for every
/// caller: a public response loses its cookies on the way out (`no_cookies_on_public_cache`).
pub fn share(request: &Request, response: Envelope, max_age: u64) -> laravel::Result<Response> {
  let (status, content) = response.into_parts()?;

  Ok(respond(request, status, content, &public(max_age)))
}

/// For an answer that depends on who asks: never stored by a shared cache and checked with the server every time, but
/// an unchanged payload still costs a 304 instead of the body.
pub fn revalidate(request: &Request, response: Envelope) -> laravel::Result<Response> {
  let (status, content) = response.into_parts()?;

  // Symfony sorts the directives: PHP's 'private, no-cache' went out as `no-cache, private`.
  Ok(respond(request, status, content, "no-cache, private"))
}

/// `$response->setEtag(sha1($response->getContent()))` and `$response->isNotModified($request)` on a response that a
/// controller built itself (`HotelController::mapData`, `PlaceController`, `PollController`). `cache_control` is the
/// value PHP built, with its directives sorted (`max-age=60, public`).
///
/// PORT NOTE: no PHP source in `CachedJson.php`. It is the shared helper of `core.md` section 2 and D10.
pub async fn etag(request: &Request, response: Response, cache_control: &str) -> laravel::Result<Response> {
  // A body is a stream: read it, then build the response again.
  let (parts, body) = response.into_http().into_parts();
  let content = laravel::axum::body::to_bytes(body, usize::MAX).await?;
  let tag = format!("\"{}\"", php::sha1_hex(&content));
  let response = Response::from_http(http::Response::from_parts(parts, Body::from(content)))
    .with_headers([("etag", tag.as_str()), ("cache-control", cache_control)]);

  Ok(not_modified(request, response, &tag))
}

/// The `Cache-Control` of `setPublic()`, `setMaxAge($maxAge)` and `setSharedMaxAge($maxAge)`, sorted as Symfony
/// sends it.
fn public(max_age: u64) -> String {
  format!("max-age={max_age}, public, s-maxage={max_age}")
}

/// The JSON response of `response()->json()` from its bytes, with `setEtag(sha1($response->getContent()))`, the
/// `Cache-Control` header, then `isNotModified($request)`.
fn respond(request: &Request, status: StatusCode, content: Vec<u8>, cache_control: &str) -> Response {
  let etag = format!("\"{}\"", php::sha1_hex(&content));
  let response = content.with_status(status).with_headers([
    ("content-type", "application/json"),
    ("etag", etag.as_str()),
    ("cache-control", cache_control),
  ]);

  not_modified(request, response, &etag)
}

/// Symfony `isNotModified()`: a request whose method `isMethodCacheable()` (GET, HEAD, QUERY) and whose
/// `If-None-Match` lists the ETag, weak or strong, or `*`. When it does, `setNotModified()`: a 304 without the body
/// and without the headers that a 304 must not carry.
///
/// The header is read as bytes, as PHP read it: `request.header(..)` gives `None` for a value with a byte outside
/// visible ASCII, and a tag that matches next to such a value still counts.
///
/// PORT NOTE: the `If-Modified-Since` branch is left out. It runs only when `If-None-Match` is missing, against a
/// `Last-Modified` header, and no response of the app sets one.
fn not_modified(request: &Request, mut response: Response, etag: &str) -> Response {
  if !["GET", "HEAD", "QUERY"].contains(&request.method().as_str()) {
    return response;
  }

  // `getETags()`: `preg_split('/\s*,\s*/', ..)` without the empty pieces.
  let if_none_match = request.headers().get("if-none-match").map(HeaderValue::as_bytes).unwrap_or_default();
  let matched = if_none_match
    .split(|byte| *byte == b',')
    .map(<[u8]>::trim_ascii)
    .filter(|tag| !tag.is_empty())
    .any(|tag| {
      let tag = tag.strip_prefix(b"W/").unwrap_or(tag);
      tag == etag.as_bytes() || tag == b"*"
    });
  if !matched {
    return response;
  }

  *response.status_mut() = StatusCode::NOT_MODIFIED;
  *response.body_mut() = Body::empty();
  for name in [
    "allow",
    "content-encoding",
    "content-language",
    "content-length",
    "content-md5",
    "content-type",
    "last-modified",
  ] {
    response.headers_mut().remove(name);
  }

  response
}

// PORT STATUS
//   source:     app/Http/Responses/CachedJson.php (60 lines)
//   confidence: high
//   todos:      0
//   notes:      sync make/share/revalidate per core.md section 2; etag body read is not in verified.md, its calls are in framework source (Response::into_http, from_http at http/response.rs:38, 44; axum 0.8.9 body::to_bytes, called the same way at http/request.rs:353); request.headers() is http/request.rs:535
//   review:     3 fixed, 1 rejected
