//! PORT NOTE: the pilot part of routes/web.php is wired: the four pages behind rust/bench/endpoints.json (`/`,
//! `/polls/{slug}`, `/mishwar` and the place page). The full port of this file comes later, so it has no PORT STATUS
//! trailer. A route keeps its PHP place in the file, and its PHP `name` as a comment at the end of the line. None of
//! the four has a name (porting/golden/routes.json).
//!
//! PORT NOTE: the `/probe` group is in `app.rs`, which registers it in the test environment only. PHP has none.

use std::sync::LazyLock;

use laravel::http::middleware::PreventRequestForgery;
use laravel::prelude::*;
use regex::Regex;

use crate::http::handlers::{home, place, place_hub, poll};

pub fn routes(route: &mut Router) {
  route.get("/", home::index);

  // TODO(port): routes/web.php:54 to 91 (healthcheck, sitemap, the IndexNow key file, the OG cards) are not in the
  // pilot.
  // TODO(port): four handlers of poll.rs are ported and have no route yet, because they are not behind a pilot
  // endpoint: `/polls` (poll::render_index), `/polls/{slug}/leaderboard` (poll::render_leaderboard), `/tierlist`
  // (poll::render_tier_list) and `/tierlist/leaderboard` (poll::render_tier_list_leaderboard).
  route.get("/polls/{slug}", poll::render_show);

  // TODO(port): the other routes of routes/web.php are not in the pilot. Of the mishwar block,
  // `/mishwar/{governorate}/{category}` is ported and has no route yet (place_hub::category, as
  // `/mishwar/{segment}/{category}` with constrain::handle("segment", "[a-z-]+") and ("category", "[a-z]+")), and
  // the `/places` redirect is still to register.
  route.get("/mishwar", place::render_index);
  route.get("/mishwar/{segment}", mishwar);

  // PORT NOTE: no PHP line. An unmatched URL runs the web group, so its 404 can be the Inertia page of
  // support/errors/not_found_page.rs (inertia.md section 2). PHP answered such a URL before any group ran: its page
  // had no session, so `auth.user` was null and no cookie went out. Here the page shares the signed-in user and the
  // response sets the session and XSRF cookies.
  // TODO(port): the fallback also serves `GET /{key}.txt` (routes/web.php:79, core.md section 4.3) when the handler
  // of IndexNowController is ported.
  route.fallback(async || laravel::abort(404)).without_middleware::<PreventRequestForgery>();
}

/// `GET /mishwar/{place}` and `GET /mishwar/{governorate}` (routes/web.php:365 and 366).
///
/// PORT NOTE: no PHP function. Two routes of one method that differ only in the pattern of a parameter stop the
/// start (laravel-rust-http-0.1.3/src/routing/table.rs:584), so one route takes the segment and this function tries
/// the two PHP `where` patterns in the PHP order (core.md section 4.3). The patterns are compiled as
/// http/middleware/constrain.rs compiles a `where`: the whole decoded value, `.` also matches a line break.
async fn mishwar(Params(segment): Params<String>, request: Request) -> laravel::Result<Response> {
  static PLACE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?s)\A(?:[0-9]+(?:-[^/]*)?)\z").expect("valid route pattern"));
  static GOVERNORATE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?s)\A(?:[a-z-]+)\z").expect("valid route pattern"));

  if PLACE.is_match(&segment) {
    return place::render_show(segment, request).await;
  }
  if GOVERNORATE.is_match(&segment) {
    return place_hub::governorate(segment).await.map(IntoResponse::into_response);
  }

  laravel::abort!(404);
}
