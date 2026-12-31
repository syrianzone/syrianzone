//! The shared HTTP middleware: `src/http/middleware/throttle.rs`, `constrain.rs` and `default_cache_control.rs`. The
//! routes are test-only: `http_app` adds them to the application of the tests, so nothing here depends on `src/routes`
//! or on `src/probe`. The bodies are read by key, not as the whole text: `api_error_shape` adds `code` once `app.rs`
//! runs it.

use app::http::middleware::{constrain, default_cache_control, throttle};
use app::models::user::User;
use app::support::agents::token_abilities;
use app::support::auth::sanctum::{self, SanctumGuard};
use laravel::auth::Authenticate;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;

/// 2026-12-01T12:00:00Z, where every test of the limits stops the clock, so `Retry-After` and `X-RateLimit-Reset` are
/// exact.
const NOW: u64 = 1_796_126_400;

const VOTING: &str = "لقد وصلت إلى حد التصويت المسموح. يرجى المحاولة بعد قليل.";
const PROMISE_VOTING: &str = "صوّتَ كثيراً في وقت قصير، انتظر دقيقة ثم حاول مجدداً";
const PUBLIC_API: &str = "تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد قليل.";
const COMPASS_STATS: &str = "يمكنك إرسال نتيجة مجهولة واحدة كل عشر دقائق.";
const STUDIO_SUBMIT: &str = "تم تجاوز حد المحاولات المسموح، يرجى الانتظار قليلاً قبل إعادة المحاولة.";
const PLACES_GEOCODE: &str = "تم تجاوز حد طلبات البحث. يرجى المحاولة بعد قليل.";
const PLACES_SUBMIT: &str = "أرسلت أماكن كثيرة في وقت قصير، يرجى المحاولة لاحقاً.";
const MCP: &str = "تم تجاوز حد طلبات الوكيل. يرجى الانتظار قليلاً ثم إعادة المحاولة.";

async fn ok() -> Json<Value> {
  Json(json!({ "ok": true }))
}

async fn parameter(Params(value): Params<String>) -> Json<Value> {
  Json(json!({ "value": value }))
}

async fn own_cache_control() -> Response {
  Json(json!({ "ok": true }))
    .with_status(200)
    .with_header("cache-control", "max-age=300, public")
}

fn api_routes(route: &mut Router) {
  route.prefix("/foundation-http").group(|route| {
    // PHP `throttle:2,1` and `throttle:1,60`.
    route.get("/throttle/numeric", ok).middleware(throttle::handle(2, 1));
    route.get("/throttle/hourly", ok).middleware(throttle::handle(1, 60));
    // The named limiters, each on its own route: PHP `throttle:voting` and so on.
    route.get("/throttle/voting", ok).middleware(throttle::voting);
    route.get("/throttle/promise-voting", ok).middleware(throttle::promise_voting);
    route.get("/throttle/public-api", ok).middleware(throttle::public_api);
    route.get("/throttle/compass-stats", ok).middleware(throttle::compass_stats);
    route.get("/throttle/studio-submit", ok).middleware(throttle::studio_submit);
    route.get("/throttle/places-geocode", ok).middleware(throttle::places_geocode);
    route.get("/throttle/places-submit", ok).middleware(throttle::places_submit);
    route.get("/throttle/mcp", ok).middleware(throttle::mcp);
    // routes/ai.php: `auth:sanctum` before `throttle:mcp`, so the limiter sees the token.
    route
      .get("/throttle/mcp-token", ok)
      .middleware((Authenticate::via::<SanctumGuard>(), throttle::mcp));

    // PHP `->where('number', '[0-9]{1,9}')` on a route, and `->where(['id' => '[^/]{1,255}'])` on a group.
    route
      .get("/promises/{number}", parameter)
      .middleware(constrain::handle("number", "[0-9]{1,9}"));
    route
      .prefix("/entities")
      .middleware(constrain::handle("id", "[^/]{1,255}"))
      .group(|route| {
        route.get("/list", ok);
        route.get("/{id}", parameter);
      });

    route.get("/cache/default", ok).middleware(default_cache_control::handle);
    route.get("/cache/own", own_cache_control).middleware(default_cache_control::handle);
    route
      .get("/cache/limited", ok)
      .middleware((default_cache_control::handle, throttle::handle(1, 1).bucket("foundation-http-cache")));
  });
}

fn http_app() -> Application {
  app::testing::configure()
    .with_routing(|routing, _| {
      routing.api(api_routes);
    })
    .create()
}

fn stop_the_clock(app: &Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T12:00:00Z".parse::<Timestamp>()?);

  Ok(())
}

/// Sends `limit` requests to the limiter's route that pass, each with the limit headers, then one that it refuses with
/// its 429.
async fn use_up(app: &Application, name: &str, user: Option<&User>, limit: u32, retry_after: u64, message: &str) {
  let uri = format!("/api/foundation-http/throttle/{name}");
  let send = || {
    let request = app.get(uri.as_str());
    match user {
      Some(user) => request.acting_as(user),
      None => request,
    }
  };

  for sent in 1..=limit {
    send()
      .await
      .assert_ok()
      .assert_header("x-ratelimit-limit", &limit.to_string())
      .assert_header("x-ratelimit-remaining", &(limit - sent).to_string());
  }
  send()
    .await
    .assert_status(429)
    .assert_json_path("message", message)
    .assert_header("retry-after", &retry_after.to_string())
    .assert_header("x-ratelimit-limit", &limit.to_string())
    .assert_header("x-ratelimit-remaining", "0")
    .assert_header("x-ratelimit-reset", &(NOW + retry_after).to_string());
}

#[laravel::test(app = http_app)]
async fn a_numeric_throttle_sends_the_limit_headers_then_a_429(app: Application) -> laravel::Result<()> {
  stop_the_clock(&app)?;
  let numeric = "/api/foundation-http/throttle/numeric";

  app
    .get(numeric)
    .await
    .assert_ok()
    .assert_header("x-ratelimit-limit", "2")
    .assert_header("x-ratelimit-remaining", "1");
  app.get(numeric).await.assert_ok().assert_header("x-ratelimit-remaining", "0");
  app
    .get(numeric)
    .await
    .assert_status(429)
    .assert_json_path("message", "Too Many Attempts.")
    .assert_header("retry-after", "30")
    .assert_header("x-ratelimit-limit", "2")
    .assert_header("x-ratelimit-remaining", "0")
    .assert_header("x-ratelimit-reset", &(NOW + 30).to_string());

  // Another address has its own count.
  app.get(numeric).with_ip([203, 0, 113, 9]).await.assert_ok();

  // PORT NOTE: a token bucket (core.md D5). PHP waited for the end of the minute. Here one request comes back every
  // 30 seconds.
  app.travel(30.seconds());
  app.get(numeric).await.assert_ok().assert_header("x-ratelimit-remaining", "0");

  // The second PHP argument is minutes: `throttle:1,60` is one request an hour.
  let hourly = "/api/foundation-http/throttle/hourly";
  app
    .get(hourly)
    .await
    .assert_ok()
    .assert_header("x-ratelimit-limit", "1")
    .assert_header("x-ratelimit-remaining", "0");
  app.get(hourly).await.assert_status(429).assert_header("retry-after", "3600");

  Ok(())
}

#[laravel::test(app = http_app)]
async fn each_named_limiter_gives_a_guest_its_php_limit_and_message(app: Application) -> laravel::Result<()> {
  stop_the_clock(&app)?;

  // The limit for a guest, and the wait for the next request once it is used up: the span of one request.
  for (name, limit, retry_after, message) in [
    ("voting", 10, 6, VOTING),
    ("promise-voting", 30, 2, PROMISE_VOTING),
    ("public-api", 60, 1, PUBLIC_API),
    ("compass-stats", 1, 600, COMPASS_STATS),
    // 5 a minute and 100 a day: the headers report the limit with the fewest requests left.
    ("studio-submit", 5, 12, STUDIO_SUBMIT),
    ("places-geocode", 12, 5, PLACES_GEOCODE),
    // 10 a minute and 60 an hour.
    ("places-submit", 10, 6, PLACES_SUBMIT),
    // Without a token, a guest is counted by address.
    ("mcp", 120, 1, MCP),
  ] {
    use_up(&app, name, None, limit, retry_after, message).await;
  }

  // Each limiter counts each address.
  app
    .get("/api/foundation-http/throttle/voting")
    .with_ip([203, 0, 113, 9])
    .await
    .assert_ok();

  Ok(())
}

#[laravel::test(app = http_app)]
async fn a_named_limiter_counts_a_signed_in_user_as_php_did(app: Application) -> laravel::Result<()> {
  stop_the_clock(&app)?;
  let user = User::factory().create().await?;

  for (name, limit, retry_after, message) in [
    ("voting", 10, 6, VOTING),
    ("promise-voting", 60, 1, PROMISE_VOTING),
    ("public-api", 60, 1, PUBLIC_API),
    ("compass-stats", 5, 120, COMPASS_STATS),
    ("studio-submit", 30, 2, STUDIO_SUBMIT),
    ("places-geocode", 30, 2, PLACES_GEOCODE),
    ("places-submit", 10, 6, PLACES_SUBMIT),
    // `acting_as` has no token, so the user is counted, as with PHP `actingAs`.
    ("mcp", 120, 1, MCP),
  ] {
    use_up(&app, name, Some(&user), limit, retry_after, message).await;
  }

  // `voting` and `public-api` count the address, signed in or not: a guest at the same address has nothing left.
  app.get("/api/foundation-http/throttle/voting").await.assert_status(429);
  app.get("/api/foundation-http/throttle/public-api").await.assert_status(429);

  // The others count the user, so a guest at the same address still has the guest's whole limit.
  app
    .get("/api/foundation-http/throttle/promise-voting")
    .await
    .assert_ok()
    .assert_header("x-ratelimit-limit", "30")
    .assert_header("x-ratelimit-remaining", "29");
  app
    .get("/api/foundation-http/throttle/places-submit")
    .await
    .assert_ok()
    .assert_header("x-ratelimit-remaining", "9");
  app
    .get("/api/foundation-http/throttle/mcp")
    .await
    .assert_ok()
    .assert_header("x-ratelimit-remaining", "119");

  Ok(())
}

#[laravel::test(app = http_app)]
async fn mcp_counts_each_api_token_on_its_own(app: Application) -> laravel::Result<()> {
  stop_the_clock(&app)?;
  let user = User::factory().create().await?;
  let first = sanctum::create_token(&user, "first", &[token_abilities::MOBILE.to_owned()], None).await?;
  let second = sanctum::create_token(&user, "second", &[token_abilities::MOBILE.to_owned()], None).await?;
  let mcp = "/api/foundation-http/throttle/mcp-token";

  for remaining in ["119", "118"] {
    app
      .get(mcp)
      .token(&first.plain_text_token)
      .await
      .assert_ok()
      .assert_header("x-ratelimit-limit", "120")
      .assert_header("x-ratelimit-remaining", remaining);
  }

  // PHP `'token:'.$tokenKey->getKey()`: another token of the same user, at the same address, has its own 120.
  app
    .get(mcp)
    .token(&second.plain_text_token)
    .await
    .assert_ok()
    .assert_header("x-ratelimit-remaining", "119");

  // The token requests did not count toward the user: without a token the user still has the whole limit.
  app
    .get("/api/foundation-http/throttle/mcp")
    .acting_as(&user)
    .await
    .assert_ok()
    .assert_header("x-ratelimit-remaining", "119");

  Ok(())
}

#[laravel::test(app = http_app)]
async fn a_route_pattern_answers_404_for_a_value_that_does_not_match(app: Application) {
  // PHP `->where('number', '[0-9]{1,9}')`: the whole value must match.
  app
    .get("/api/foundation-http/promises/123456789")
    .await
    .assert_ok()
    .assert_json_path("value", "123456789");
  app.get("/api/foundation-http/promises/1234567890").await.assert_not_found();
  app.get("/api/foundation-http/promises/12a").await.assert_not_found();
  // Arabic-Indic digits are not `[0-9]`.
  app.get("/api/foundation-http/promises/%D9%A1%D9%A2").await.assert_not_found();

  // A group pattern passes a route of the group that does not have the parameter.
  app.get("/api/foundation-http/entities/list").await.assert_ok();
  // A repetition counts characters, as PHP's `u` flag did: 255 Arabic letters (510 bytes) pass, 256 do not.
  app
    .get(format!("/api/foundation-http/entities/{}", "%D8%AF".repeat(255)))
    .await
    .assert_ok()
    .assert_json_path("value", "د".repeat(255));
  app
    .get(format!("/api/foundation-http/entities/{}", "%D8%AF".repeat(256)))
    .await
    .assert_not_found();
}

#[laravel::test(app = http_app)]
async fn a_response_without_cache_control_gets_the_symfony_default(app: Application) {
  app
    .get("/api/foundation-http/cache/default")
    .await
    .assert_ok()
    .assert_header("cache-control", "no-cache, private");

  // A handler that sets its own keeps it.
  app
    .get("/api/foundation-http/cache/own")
    .await
    .assert_ok()
    .assert_header("cache-control", "max-age=300, public");

  // An error that a route renders gets the default too, as every PHP response did.
  app.get("/api/foundation-http/cache/limited").await.assert_ok();
  app
    .get("/api/foundation-http/cache/limited")
    .await
    .assert_status(429)
    .assert_header("cache-control", "no-cache, private");
}

// PORT STATUS
//   source:     none (tests of the shared HTTP middleware; the PHP behavior is app/Providers/AppServiceProvider.php:104 to 208, vendor ThrottleRequests.php, Route::where and Symfony's ResponseHeaderBag)
//   confidence: medium
//   todos:      0
//   notes:      routes are test-only, added by http_app with a second with_routing as tests/foundation/auth.rs does; the clock is stopped with travel_to, so Retry-After is the span of one request (verified.md 8 saw 30 for 2 a minute) and X-RateLimit-Reset is NOW plus it, both read from the app clock (laravel-rust-core clock.rs:39); bodies are read by key so api_error_shape's code does not break them; the mcp token key (token:<id>) is tested on /throttle/mcp-token behind Authenticate::via::<SanctumGuard>() with the mobile tokens and the .token(..) request form of tests/foundation/auth.rs; the guard-then-throttle tuple order is UNVERIFIED in verified.md 8, this test is its first check.
//   review:     0 fixed, 0 rejected
