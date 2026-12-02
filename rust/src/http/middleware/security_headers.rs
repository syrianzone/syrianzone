//! Sends the Content-Security-Policy in report-only mode plus Permissions-Policy.
//!
//! Report-only is deliberate: the policy collects violations without blocking
//! anything, so it can be tightened and only then promoted to an enforcing
//! `Content-Security-Policy` header.
//!
//! HSTS, X-Content-Type-Options, Referrer-Policy and X-Frame-Options are not set
//! here: the production edge already sends them.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use laravel::view;

use crate::config::app::AppSettings;
use crate::config::security::Security;

/// Browser features this app actually uses are allowed for `self`; features
/// nothing calls are switched off. Unlisted features stay at the browser
/// default rather than being guessed at (see the audit in the PR that added
/// this middleware): geolocation drives the transit/board maps and the
/// prayer-time location, clipboard-write copies colour values.
///
/// `web-share` and `bluetooth` are deliberately absent: Chrome does not
/// recognise either token and logs "Unrecognized feature" on every page.
const PERMISSIONS_POLICY: &str = concat!(
  "geolocation=(self), clipboard-write=(self), ",
  "camera=(), microphone=(), payment=(), usb=(), serial=(), midi=(), ",
  "display-capture=(), magnetometer=(), gyroscope=(), accelerometer=()",
);

#[middleware]
pub async fn handle(request: Request, next: Next) -> laravel::Result<Response> {
  // Generated before rendering so `vite(..)` and `csp_nonce()` stamp it onto
  // the tags they emit; the same value goes into the CSP header below.
  // Every page load gets a fresh one.
  begin_response()?;

  apply_headers(next.run(request).await)
}

/// Start a response's nonce.
///
/// The one place a nonce is created: `handle()` calls it before the response
/// renders. Then `apply_headers()` adds the headers.
///
/// PORT NOTE: fallible, because `random_bytes` can fail. It must run inside a request: `view::use_csp_nonce` panics
/// outside the application, and the root view's `vite(..)` and `csp_nonce()` read the same request-local nonce
/// (http/view/mod.rs:544, 670, http/view/jinja.rs:151).
///
/// TODO(port): PHP's 404 renderer called this and `applyHeaders()` too, because that page was built after the
/// middleware stack had unwound. inertia.md section 10 drops that replay: an unknown path reaches the web fallback
/// route (core.md 4.1), so its 404 page leaves through `handle`. Neither the fallback nor a responder that returns a
/// page is wired or verified yet, and without the fallback an unknown path never runs the web group (core.md gotcha
/// 3). Until NotFoundPageTest passes in CI (a `Content-Security-Policy-Report-Only` header on `GET
/// /some-non-existent-page`, and its nonce on the inline scripts), `not_found_page::render` may have to call
/// `begin_response()` and `apply_headers()` as PHP did. Both stay `pub` for that.
pub fn begin_response() -> laravel::Result<()> {
  view::use_csp_nonce(random_nonce()?);

  Ok(())
}

/// Adds the security headers to a rendered HTML response.
///
/// PORT NOTE: the framework's global `SecurityHeaders` runs outside the web group, so after this on the way out, and
/// only fills a missing `X-Frame-Options` (`SAMEORIGIN`) and `X-Content-Type-Options` (`nosniff`), the values set here
/// (http/http/middleware/security.rs:41 to 53).
pub fn apply_headers(mut response: Response) -> laravel::Result<Response> {
  if !response.headers().contains_key("x-content-type-options") {
    response = response.with_header("x-content-type-options", "nosniff");
  }
  if !response.headers().contains_key("referrer-policy") {
    response = response.with_header("referrer-policy", "strict-origin-when-cross-origin");
  }
  if !response.headers().contains_key("x-frame-options") {
    response = response.with_header("x-frame-options", "SAMEORIGIN");
  }

  // Only HTML documents: Inertia XHR payloads are JSON, and streamed or
  // binary responses (downloads, share cards, sitemap) must be left alone.
  if !is_html_document(&response) {
    return Ok(response);
  }

  let config = laravel::config();

  // PORT NOTE: `app()->getLocale()` is `config('app.locale')`: nothing in the app changes the locale at run time.
  if !response.headers().contains_key("content-language") {
    response = response.with_header("content-language", config.section::<AppSettings>().locale.replace('_', "-"));
  }

  // Someone else already owns the policy on this response; do not fight it.
  if response.headers().contains_key("content-security-policy") || response.headers().contains_key("content-security-policy-report-only") {
    return Ok(response);
  }

  let security = config.section::<Security>();
  if security.csp_enforce {
    response = response.with_header("content-security-policy", policy(&register_nonce()?));
  } else if security.csp_report_only {
    response = response.with_header("content-security-policy-report-only", policy(&register_nonce()?));
  }

  response = response.with_header("permissions-policy", PERMISSIONS_POLICY);

  Ok(response)
}

/// The nonce for this request, registering one only if nothing has yet.
///
/// `apply_headers()` uses it so the header and the tags agree even on a path
/// that rendered without `begin_response()` first.
fn register_nonce() -> laravel::Result<String> {
  let nonce = match view::csp_nonce() {
    Some(nonce) if !nonce.is_empty() => nonce,
    _ => {
      let nonce = random_nonce()?;

      view::use_csp_nonce(&nonce);

      nonce
    }
  };

  Ok(nonce)
}

/// `https:` and `'unsafe-inline'` are the guide's backwards-compatibility
/// ladder: browsers that understand the nonce and `'strict-dynamic'` ignore
/// them, old ones fall back to scheme, ancient ones to inline.
fn policy(nonce: &str) -> String {
  let mut directives = vec![
    format!("script-src 'nonce-{nonce}' 'strict-dynamic' 'report-sample' https: 'unsafe-inline'"),
    "object-src 'none'".to_owned(),
    "base-uri 'none'".to_owned(),
    "frame-ancestors 'self'".to_owned(),
  ];

  let config = laravel::config();
  let report_uri = &config.section::<Security>().csp_report_uri;

  if let Some(report_uri) = report_uri.as_deref().filter(|uri| !uri.is_empty()) {
    directives.push(format!("report-uri {report_uri}"));
  }

  format!("{};", directives.join("; "))
}

fn is_html_document(response: &Response) -> bool {
  let content_type = response
    .headers()
    .get("content-type")
    .and_then(|value| value.to_str().ok())
    .unwrap_or_default();

  content_type.to_ascii_lowercase().contains("text/html")
}

/// PHP `base64_encode(random_bytes(16))`, written once for its two sites.
fn random_nonce() -> laravel::Result<String> {
  let mut bytes = [0u8; 16];
  getrandom::fill(&mut bytes)?;

  Ok(STANDARD.encode(bytes))
}

// PORT STATUS
//   source:     app/Http/Middleware/SecurityHeaders.php (149 lines)
//   confidence: medium
//   todos:      1
//   notes:      web group, before the Inertia adapter (core.md section 3); laravel::view::{use_csp_nonce, csp_nonce} (http/view/mod.rs:544, 559), getrandom::fill and base64 STANDARD are not from verified.md; begin_response and apply_headers return laravel::Result; the TODO is whether the unknown-path 404 page passes handle (NotFoundPageTest decides).
//   review:     2 fixed, 1 rejected
