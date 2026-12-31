//! The rate limits of the routes: PHP `throttle:N,M` and the eight limiters of `AppServiceProvider::boot`
//! (`RateLimiter::for`). A route attaches `throttle::handle(60, 1)` for `throttle:60,1`, and `throttle::public_api` for
//! `throttle:public-api`.
//!
//! PORT NOTE: Laravel Rust counts with a token bucket, PHP with a fixed window (DECISIONS.md, core.md D5). 60 a minute
//! is a burst of 60 and then one request a second, and `Retry-After` is the wait for the next request, not for the end
//! of the window. PHP kept one counter for each client over every `throttle:N,M` route without a prefix. Here each
//! distinct limit, and each bucket, has its own counter. A named limiter sets `.bucket("<the PHP name>")`, so it never
//! shares a counter with a plain limit, as the PHP key `md5($name.$key)` did not.

// TODO(port): verified.md 18 lists a rate limit by user or by a named limiter as not probed, and verified.md 8 has only
// `Throttle::per_minute(..).bucket(..)`. The other forms here come from the framework source alone: `Throttle::per`,
// `.and` and `.by` (laravel-rust-http http/middleware/throttle.rs:117, 124, 168), `request.authenticated()` in a
// middleware, `error.is` and `downcast_ref::<TooManyAttempts>`. tests/foundation/http.rs checks each limiter for a
// guest, a user and a token: drop this line when it passes in CI on SQLite and MySQL.

use laravel::http::middleware::Throttle;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use laravel::rate_limit::{Limit, TooManyAttempts};
use serde_json::json;

use crate::support::auth::sanctum;

/// PHP `throttle:{max_attempts},{decay_minutes}`. The third PHP argument, a prefix, is `.bucket("..")` on the result.
pub fn handle(max_attempts: u32, decay_minutes: u32) -> Throttle {
  // A framework `Throttle`, so `.without_middleware::<Throttle>()` takes it off a route. Over the limit it answers the
  // framework's 429 `{"message":"Too Many Attempts."}` with the four headers, as PHP's `ThrottleRequestsException` did.
  // `handle(60, 1)` and `Throttle::per_minute(60)` are one counter: the key is the limit in milliseconds.
  Throttle::per(max_attempts, i64::from(decay_minutes).minutes())
}

/// PHP limiter `voting`: 10 a minute for each IP address, signed in or not.
#[middleware]
pub async fn voting(request: Request, next: Next) -> laravel::Result<Response> {
  let throttle = Throttle::per_minute(10).bucket("voting").by(request.ip().to_string());

  throttled(
    throttle.handle(request, next).await,
    "لقد وصلت إلى حد التصويت المسموح. يرجى المحاولة بعد قليل.",
  )
}

/// PHP limiter `promise-voting`: 60 a minute for a signed-in voter, 30 a minute for each IP address of a guest.
#[middleware]
pub async fn promise_voting(request: Request, next: Next) -> laravel::Result<Response> {
  // "Will it be kept?" votes can be cast straight from the /promises
  // cards, so one visitor may answer many in a row; the tier-list limit
  // (10/min per IP) would cut off honest voters behind a shared address.
  // Signed-in voters are counted per account, guests per IP.
  //
  // PORT NOTE: `->by('user:'.$id)` and `->by('ip:'.$ip)` are the throttle's own key, which counts a user by id and a
  // guest by IP. `request.authenticated()` is `$request->user()` without the 500 of `Auth<User>` on a stateless route.
  let limit = if request.authenticated().await? {
    Throttle::per_minute(60)
  } else {
    Throttle::per_minute(30)
  };

  throttled(
    limit.bucket("promise-voting").handle(request, next).await,
    "صوّتَ كثيراً في وقت قصير، انتظر دقيقة ثم حاول مجدداً",
  )
}

/// PHP limiter `public-api`: 60 a minute for each IP address, signed in or not.
#[middleware]
pub async fn public_api(request: Request, next: Next) -> laravel::Result<Response> {
  let throttle = Throttle::per_minute(60).bucket("public-api").by(request.ip().to_string());

  throttled(
    throttle.handle(request, next).await,
    "تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد قليل.",
  )
}

/// PHP limiter `compass-stats`: 5 in 10 minutes for a signed-in user, 1 in 10 minutes for each IP address of a guest.
#[middleware]
pub async fn compass_stats(request: Request, next: Next) -> laravel::Result<Response> {
  // PORT NOTE: PHP's `$response` was the callback of `throttled()`. Here it is the message that `throttled()` takes.
  let response = "يمكنك إرسال نتيجة مجهولة واحدة كل عشر دقائق.";

  // Anonymous (guest) submissions: one per 10 minutes per IP.
  // Logged-in users: a bit more headroom, still capped.
  if request.authenticated().await? {
    return throttled(
      Throttle::per(5, 10.minutes()).bucket("compass-stats").handle(request, next).await,
      response,
    );
  }

  throttled(
    Throttle::per(1, 10.minutes()).bucket("compass-stats").handle(request, next).await,
    response,
  )
}

/// PHP limiter `studio-submit`: 30 a minute for a signed-in user, 5 a minute and 100 a day for each IP address of a guest.
#[middleware]
pub async fn studio_submit(request: Request, next: Next) -> laravel::Result<Response> {
  let response = "تم تجاوز حد المحاولات المسموح، يرجى الانتظار قليلاً قبل إعادة المحاولة.";

  if request.authenticated().await? {
    return throttled(Throttle::per_minute(30).bucket("studio-submit").handle(request, next).await, response);
  }

  // Anonymous drafts are stored and reviewed by people: a day's
  // ceiling per address, roomy enough for a shared NAT, keeps one
  // address from filling the review queue.
  //
  // PORT NOTE: PHP keyed the day limit `studio-day:ip:<ip>`. Here both limits count the IP address in one bucket, each
  // limit with its own counter. As in PHP, a request that one limit refuses counts toward neither.
  let throttle = Throttle::per_minute(5).and(Limit::per_day(100)).bucket("studio-submit");

  throttled(throttle.handle(request, next).await, response)
}

/// PHP limiter `places-geocode`: 30 a minute for a signed-in user, 12 a minute for each IP address of a guest.
#[middleware]
pub async fn places_geocode(request: Request, next: Next) -> laravel::Result<Response> {
  // Each new query can cost a paid Google call, so the geocoder gets a
  // far tighter limit than the reads around it. The search box debounces,
  // so a person typing stays well under it.
  let limit = if request.authenticated().await? {
    Throttle::per_minute(30)
  } else {
    Throttle::per_minute(12)
  };

  throttled(
    limit.bucket("places-geocode").handle(request, next).await,
    "تم تجاوز حد طلبات البحث. يرجى المحاولة بعد قليل.",
  )
}

/// PHP limiter `places-submit`: 10 a minute and 60 an hour for each user, or for each IP address of a guest.
#[middleware]
pub async fn places_submit(request: Request, next: Next) -> laravel::Result<Response> {
  // A flood backstop, not a submission cap: a contributor adding places
  // one after another never reaches it, while a script is bounded per
  // minute and per hour (each submission can carry ten large photos).
  //
  // PORT NOTE: `$key` (`user:<id>`, or `user:ip:<ip>` for a guest) with the prefixes `minute:` and `hour:` is the
  // throttle's own key, a user by id and a guest by IP, with one counter for each limit.
  let response = "أرسلت أماكن كثيرة في وقت قصير، يرجى المحاولة لاحقاً.";
  let throttle = Throttle::per_minute(10).and(Limit::per_hour(60)).bucket("places-submit");

  throttled(throttle.handle(request, next).await, response)
}

/// PHP limiter `mcp`: 120 a minute for each API token, else for each user, else for each IP address.
#[middleware]
pub async fn mcp(request: Request, next: Next) -> laravel::Result<Response> {
  // Agent/MCP traffic. Keyed by API token so one runaway agent cannot
  // exhaust the budget of another token that happens to share an egress
  // IP; falls back to the user id, then the IP for unauthenticated hits
  // that still need a throttle slot.
  //
  // PORT NOTE: PHP had this comment above `places-geocode`. `sanctum::current_access_token()` is `None` for a session
  // user, whose PHP token was a `TransientToken`, and for `acting_as`, as for PHP `actingAs`. The fallback
  // `'user:'.($id ?? 'ip:'.$ip)` is the throttle's own key, a user by id and a guest by IP.
  //
  // PERF(port): PHP `currentAccessToken()` returned the token that the guard had loaded. `current_access_token` runs
  // `PersonalAccessToken::find` once a request to read the id alone, so a failed query answers 500 here. sanctum.rs
  // has no helper that returns the id from the request context; one would drop the query.
  let token_key = sanctum::current_access_token().await?;

  let throttle = Throttle::per_minute(120).bucket("mcp");
  let throttle = match token_key {
    Some(token) => throttle.by(format!("token:{}", token.id)),
    None => throttle,
  };

  throttled(
    throttle.handle(request, next).await,
    "تم تجاوز حد طلبات الوكيل. يرجى الانتظار قليلاً ثم إعادة المحاولة.",
  )
}

/// A limiter's 429 answer, produced in one place.
///
/// The framework passes the rate-limit headers to this callback and attaches
/// only what the response carries; `Lib/api.ts` reads `Retry-After` to tell
/// the visitor how long to wait, so dropping them left the busiest limiters
/// with no wait time in the body either.
///
/// PORT NOTE: PHP built the callback once per limiter. Here the limiter's `Throttle` answers `TooManyAttempts`, and this
/// turns it into `{"message": ..}` with status 429 and the headers of the error: `Retry-After`, `X-RateLimit-Limit`,
/// `X-RateLimit-Remaining` (0) and `X-RateLimit-Reset`.
fn throttled(result: laravel::Result<Response>, message: &str) -> laravel::Result<Response> {
  match result {
    Err(error) if error.is::<TooManyAttempts>() => {
      let mut response = Json(json!({ "message": message })).with_status(429);
      // TODO(port): `TooManyAttempts::headers` is `#[doc(hidden)]` in 0.1.3 (laravel-rust-cache rate_limit.rs:155), and
      // no probe merged its `HeaderMap` into a response with `headers_mut().extend`. If CI or a framework update breaks
      // it, build the four headers from the public `limited.limit()` and `limited.retry_after()`.
      if let Some(limited) = error.downcast_ref::<TooManyAttempts>() {
        response.headers_mut().extend(limited.headers());
      }

      Ok(response)
    }
    other => other,
  }
}

// PORT STATUS
//   source:     app/Providers/AppServiceProvider.php (209 lines; the RateLimiter::for blocks and throttled(), lines 104 to 208), and the throttle:N,M forms of routes/*.php
//   confidence: medium
//   todos:      2
//   notes:      shared file (DECISIONS.md); forms of core.md section 9 from the framework source, not verified.md (the TODO(port) at the top lists them, the one in throttled() is the doc-hidden TooManyAttempts::headers); tests/foundation/http.rs checks every limiter, the token key of mcp included; mcp calls sanctum::current_access_token, one find a request (PERF(port)); a limiter that reads the user must run after the guard or resolve_api_user::handle on the route (core.md gotcha 5).
//   review:     3 fixed, 0 rejected
