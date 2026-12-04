//! Server-rendered Mishwar governorate and category hub pages.
//!
//! PORT NOTE: the constructor property `$this->hubs` is an `Inject<PlaceHubService>` argument of each handler.

use laravel::inertia::{self, Page, Props, props};
use laravel::prelude::*;

use crate::services::places::place_hub_service::{CategoryHub, Hub, PlaceHubService};

pub async fn governorate(Params(governorate): Params<String>, hubs: Inject<PlaceHubService>) -> laravel::Result<Page> {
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
//   confidence: high
//   todos:      0
//   notes:      two GET handlers; PlaceHubService is a #[singleton] struct taken as Inject<PlaceHubService> after Params (the form of api/v1/transit.rs), for_governorate -> Result<Option<Hub>> with .or_abort(404)? (verified.md 6.1), for_category -> Result<CategoryHub> matched by variant; governorate returns laravel::Result<Page>, category returns laravel::Result<Response> with .into_response() on each branch (inertia.md section 3, verified.md 5); the private fn props has the name of the props! macro (a fn and a macro are in different namespaces) and returns laravel::inertia::Props, which moves the Hub fields in the PHP key order; if CI rejects the name clash or a moved field as a props! value, rename nothing: call laravel::inertia::props! by path or pass serde_json::to_value of the field; the routes are /mishwar/{governorate} with constrain::handle("governorate", "[a-z-]+") and /mishwar/{governorate}/{category} with that and ("category", "[a-z]+"), registered after /mishwar/{place}
