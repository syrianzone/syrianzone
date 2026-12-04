//! PORT NOTE: the pilot part of routes/api.php is wired: the ten JSON routes behind rust/bench/endpoints.json, and
//! `/abroad/countries`, the list that gives the benchmark its country slugs. The full port of this file comes later,
//! so it has no PORT STATUS trailer. A route keeps its PHP place, group and middleware, and its PHP `name` as a
//! comment at the end of the line (rust/src/routes/names.rs has the table).
//!
//! PORT NOTE: the skeleton's `/version` route and the `/probe` group are in `app.rs`, which registers them in the
//! test environment only. PHP has neither.
//!
//! PORT NOTE: routes/api-public-civic.php and routes/api-civic-crud.php have no Rust file yet. Their three pilot
//! routes are here, at the place of the PHP `require`, each in the group of its PHP file. They move to
//! `api_public_civic::routes` and `api_civic_crud::routes` when those files are ported.

use laravel::prelude::*;

use crate::http::handlers::api::v1::{global_search, transit};
use crate::http::handlers::api::{abroad_api, crossing_api, phonebook_api};
use crate::http::handlers::{contributor, place, poll};
use crate::http::middleware::{constrain, resolve_api_user, throttle};

pub fn routes(route: &mut Router) {
  // TODO(port): every route of routes/api.php that is not behind a pilot endpoint is still to register, in the
  // groups below and in the `v1/guesswho` group before them.
  route.prefix("/v1").group(|route| {
    // 1. Cross-module global search.
    route.get("/search/global", global_search::search).middleware(throttle::handle(60, 1)); // name: api.v1.search.global

    // 2. Transit API: the public network reads and Transit Studio.
    route.prefix("/transit").group(|route| {
      route.middleware(throttle::handle(60, 1)).group(|route| {
        route.get("/cities", transit::get_cities); // name: api.v1.transit.cities.index
        route.get("/cities/{id}/routes", transit::get_routes); // name: api.v1.transit.cities.routes.index
      });
    });

    // Static /places/* paths must register before /places/{id}.
    // `api_user` because reads are public but a Bearer token still decides what
    // the caller may see (own pending places, own saves).
    route.middleware((resolve_api_user::handle, throttle::handle(60, 1))).group(|route| {
      route.get("/places", place::index); // name: api.v1.places.index
      // PORT NOTE: `->whereNumber('id')` is the `Params<u64>` of the handler (core.md section 4.1).
      route.get("/places/{id}", place::show); // name: api.v1.places.show
    });

    // Never exposes voter identifiers (voter_key, ip_hash, user_agent) or polls.user_id.
    // api_user: a poll that is not running is readable by a polls editor only,
    // whether signed in by session or by Bearer token.
    route.middleware((resolve_api_user::handle, throttle::public_api)).group(|route| {
      // TODO(port): `GET /polls` (VotingDataController::index, routes/api.php:363, name api.v1.polls.index) has no
      // Rust handler. rust/bench/endpoints.json takes the slug of `api_poll_leaderboard` and `inertia_poll_show`
      // from that list, so prepare.py drops both endpoints (13 of 100 by weight) until it is ported and here.
      route.get("/polls/{idOrSlug}/leaderboard", poll::leaderboard); // name: api.v1.polls.leaderboard
    });

    // Public read-only widgets.
    route.middleware(throttle::handle(60, 1)).group(|route| {
      route.get("/contributors", contributor::index); // name: api.v1.contributors.index
    });

    // routes/api-public-civic.php: strictly read-only public civic datasets with ETag + Cache-Control support
    // and `throttle:public-api` rate limiting. Zero PII.
    route.middleware(throttle::public_api).group(|route| {
      route.get("/phonebook", phonebook_api::index); // name: api.v1.phonebook.index

      // Syrians abroad: a directory of sources per host country (/abroad).
      route.get("/abroad/countries", abroad_api::countries); // name: api.v1.abroad.countries.index
      route
        .get("/abroad/countries/{slug}", abroad_api::country)
        .middleware(constrain::handle("slug", "[a-z0-9-]+")); // name: api.v1.abroad.countries.show
    });
  });

  // routes/api-civic-crud.php: public read-only API for Crossings, Syrian Sites, and House Members 2026.
  route.prefix("/v1").middleware(throttle::public_api).group(|route| {
    route.get("/crossings", crossing_api::index); // name: api.v1.crossings.index
  });

  // PORT NOTE: no PHP line. An unknown /api path is a JSON 404 of the api group (core.md section 4.1).
  route.fallback(async || laravel::abort(404));
}
