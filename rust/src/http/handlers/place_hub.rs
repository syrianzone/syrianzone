//! Server-rendered Mishwar governorate and category hub pages.
//!
//! PORT NOTE: the constructor property `$this->hubs` is an `Inject<PlaceHubService>` argument of `category`.
//! `governorate` is not a routed handler: the `mishwar` dispatcher of web.rs calls it with the segment of
//! `/mishwar/{segment}` (core.md 4.3), so it takes the service with `laravel::resolve`.
//!
//! TODO(port): `PlaceHubService` is a `#[singleton]` struct with an `#[inject]` field of `Arc<T>`, a form that is not in
//! verified.md (see its own TODO). If the container cannot build it, both functions fail at request time.

use laravel::inertia::{self, Page, Props, props};
use laravel::prelude::*;

use crate::services::places::place_hub_service::{CategoryHub, Hub, PlaceHubService};

pub async fn governorate(governorate: String) -> laravel::Result<Page> {
  let hubs = laravel::resolve::<PlaceHubService>().await?;
  let data = hubs.for_governorate(&governorate).await?;
  let data = data.or_abort(404)?;

  Ok(inertia::render("Places/Hub", props(data)))
}

pub async fn category(Params((governorate, category)): Params<(String, String)>, hubs: Inject<PlaceHubService>) -> laravel::Result<Response> {
  let result = hubs.for_category(&governorate, &category).await?;

  // PORT NOTE: the PHP `status` strings are the variants of `CategoryHub`, so the two `if`s and the fall through are
  // one match, in the PHP order.
  match result {
    CategoryHub::NotFound => laravel::abort!(404),
    // PORT NOTE: `Redirect::to` sends the relative `Location` `/mishwar/{governorate}`, where PHP sent an absolute URL
    // (DECISIONS.md, accepted differences). 302 is its default status.
    CategoryHub::Redirect { to } => Ok(Redirect::to(to).into_response()),
    CategoryHub::Ok { data } => Ok(inertia::render("Places/Hub", props(*data)).into_response()),
  }
}

// TODO(port): a `props!` value that is a field moved out of a struct, and a fn with the name of the imported `props!`
// macro, are not in verified.md 13.1. If CI rejects one, call `laravel::inertia::props!` by path or bind each field to a
// local first. Do not rename the fn.
fn props(data: Hub) -> Props {
  props! {
    governorate => data.governorate,
    category => data.category,
    h1 => data.h1,
    intro => data.intro,
    total => data.total,
    mapUrl => data.map_url,
    governorateUrl => data.governorate_url,
    hubUrl => data.hub_url,
    categories => data.categories,
    places => data.places,
    otherHubs => data.other_hubs,
  }
}

// PORT STATUS
//   source:     app/Http/Controllers/PlaceHubController.php (60 lines)
//   confidence: medium
//   todos:      2
//   notes:      governorate is a plain pub async fn(String) -> laravel::Result<Page> that the mishwar dispatcher of web.rs calls on /mishwar/{segment} for a segment that matches [a-z-]+ (core.md 4.3), and it takes PlaceHubService with laravel::resolve (the form of support/seo/preview/previews.rs); the dispatcher adds .into_response() to share a return type with place::render_show; category is a routed handler with Params<(String, String)> and Inject<PlaceHubService> (the form of api/v1/transit.rs) and returns laravel::Result<Response> with .into_response() on each branch (inertia.md section 3, verified.md 5); for_governorate -> Result<Option<Hub>> with .or_abort(404)? (verified.md 6.1), for_category -> Result<CategoryHub> matched by variant; the private fn props returns laravel::inertia::Props and moves the Hub fields in the PHP key order; the category route is /mishwar/{segment}/{category}, with the name of the merged route at the first position (verified.md 3), and constrain::handle("segment", "[a-z-]+") and ("category", "[a-z]+"); /mishwar/{governorate} must not be registered next to /mishwar/{place}, two routes of one shape stop the start; the redirect of category sends a relative Location, so its test expects /mishwar/{governorate} and not an absolute URL
//   review:     4 fixed, 1 rejected
