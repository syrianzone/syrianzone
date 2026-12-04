//! PORT NOTE: the constructor property `$this->network` is an `Inject<TransitNetwork>` argument of each handler that
//! used it (core.md section 5), and the private `city_ids_for` takes `&TransitNetwork`.

use laravel::prelude::*;

use crate::http::responses::envelope::Envelope;
use crate::models::city::City;
use crate::services::transit::published_routes::PublishedRoutes;
use crate::services::transit::transit_cities::TransitCities;
use crate::services::transit::transit_network::TransitNetwork;
use crate::services::transit::transit_rules::{NearbyStopsInput, SearchInput};
use crate::support::facts;
use crate::support::php;
use crate::support::validation::strict_query::strict_query;

pub async fn get_cities(cities: Inject<TransitCities>) -> laravel::Result<Envelope> {
  Ok(Envelope::make(cities.for_api().await?))
}

/// City ids a public endpoint serves for the given city (see
/// TransitNetwork::city_ids). Unknown ids 404: a cached empty 200 would hide
/// typos and renamed cities.
async fn city_ids_for(network: &TransitNetwork, id: &str) -> laravel::Result<Vec<String>> {
  let Some(city_ids) = network.city_ids(id).await? else {
    laravel::abort!(404, "City not found.");
  };

  Ok(city_ids)
}

pub async fn get_routes(Params(id): Params<String>, network: Inject<TransitNetwork>, routes: Inject<PublishedRoutes>) -> laravel::Result<Envelope> {
  city_ids_for(&network, &id).await?;

  Ok(Envelope::make(routes.for_city(&id).await?))
}

pub async fn get_map_data(Params(id): Params<String>, network: Inject<TransitNetwork>) -> laravel::Result<Response> {
  let data = network.map_data(&id, &city_ids_for(&network, &id).await?).await?;

  // Two GeoJSON FeatureCollections, routes and stops, as `data`.
  // Symfony sorts the directives: PHP sent `max-age=600, public` (DECISIONS.md, wire format).
  Ok(Envelope::make(data).into_response().with_header("cache-control", "max-age=600, public"))
}

pub async fn get_nearby_stops(network: Inject<TransitNetwork>, request: Request) -> laravel::Result<Envelope> {
  // PORT NOTE: PHP read `Facts::transit()` while it built the rules, so a broken transit.json was a 500 before the
  // 422. The rule of `NearbyStopsInput` cannot return that error (transit_rules.rs, `or_report`), so the read is
  // first here.
  let transit = facts::transit()?;
  // TODO(port): `strict_query` decodes the struct with the framework's parse, not from the map that passed the
  // rules. A `lat` or a `lng` that is a number only after `Str::trim` (a U+200B or a U+FEFF around it), or whose key
  // only PHP renames (` lat`), passes the rules and then fails the decode of the required field: a 400 where PHP
  // answered 200. Such a `radius` decodes to `None` and the search uses `nearby_stops_radius_m` where PHP used the
  // value. The other way, PHP stopped at 1000 pairs (`max_input_vars`) and the framework does not, so a `lat`, `lng`
  // or `radius` after the 1000th pair is a 422 or ignored in PHP and is decoded and used here. The fix is in
  // `strict_query`: decode from the normalized map.
  let validated: NearbyStopsInput = strict_query(&request).await?;

  // PORT NOTE: PHP gave `min()` the raw value of `nearby_stops_radius_max_m`. Here it is cast with `(float)` first, so
  // a value that is not a number in transit.json (it is 500 and 5000 today) compares as PHP's cast and not as PHP's
  // mixed comparison. A missing key is the 500 of PHP's "Undefined array key".
  let radius = match validated.radius {
    Some(radius) => radius,
    None => php::value_to_float(
      transit
        .get("nearby_stops_radius_m")
        .ok_or_else(|| laravel::Error::msg("Undefined array key \"nearby_stops_radius_m\""))?,
    ),
  }
  .min(php::value_to_float(
    transit
      .get("nearby_stops_radius_max_m")
      .ok_or_else(|| laravel::Error::msg("Undefined array key \"nearby_stops_radius_max_m\""))?,
  ));

  Ok(Envelope::make(network.nearby_stops(validated.lat, validated.lng, radius).await?))
}

pub async fn search(network: Inject<TransitNetwork>, request: Request) -> laravel::Result<Envelope> {
  let validated: SearchInput = strict_query(&request).await?;

  // An empty query answers both lists empty (TransitNetwork::search).
  // PORT NOTE: PHP validated the input after `TrimStrings`. The struct that `strict_query` returns has only the
  // framework's trim (foundation.md section 7), so both values get `php::str_trim`.
  // TODO(port): `strict_query` decodes the struct with the framework's parse, not from the map that passed the
  // rules, so a `q` or a `city_id` that fits its `max_length` only after `Str::trim`, or whose key only PHP renames
  // (`city.id`), arrives here as `None` (the gap that phonebook_api.rs describes). The other way, PHP stopped at 1000 pairs
  // (`max_input_vars`) and the framework does not, so a `q` or a `city_id` after the 1000th pair is ignored by PHP
  // and is decoded and used here. The fix is in `strict_query`.
  let query = validated.q.as_deref().map(php::str_trim);

  let city_id = validated.city_id.as_deref().map(php::str_trim);
  let city_ids = match city_id {
    Some(city_id) if !city_id.is_empty() => Some(City::map_group(city_id)),
    _ => None,
  };

  Ok(Envelope::make(network.search(query.unwrap_or(""), city_ids.as_deref()).await?))
}

// PORT STATUS
//   source:     app/Http/Controllers/Api/V1/TransitController.php (75 lines)
//   confidence: medium
//   todos:      2
//   notes:      five GET handlers; TransitNetwork, TransitCities and PublishedRoutes are #[singleton] structs taken as Inject<T> (verified.md 4), and &network to a fn that takes &TransitNetwork rests on Deref of Inject, as does network.city_ids(..); get_map_data returns Response from Envelope.into_response().with_header(..) (verified.md 6 and 7: into_response of the prelude, then with_header on a Response), the others return laravel::Result<Envelope>; get_nearby_stops and search read the #[laravel::query] structs of transit_rules.rs with strict_query, so `lat`, `lng` and `radius` are the decoded f64 values (PHP cast the raw strings with (float)); both strict_query calls carry the TODO for the decode of the raw query (trim, key renaming, the 1000-pair cap); facts::transit()? runs before the validation to keep the 500 of a broken transit.json, and a missing radius key is a 500 through Value::get(..).ok_or_else(laravel::Error::msg) (the form of prayer.rs and pages.rs), read in PHP's order (the default key only when `radius` is absent); laravel::abort!(404, "City not found.") in a let-else of a private async fn (the macro is `return Err(..)`, core error.rs:659); the routes are under /api/v1/transit with throttle::handle(60, 1) and `{id}` is a String with no constraint; map_data, nearby_stops and for_api are MySQL only, as in PHP
//   review:     6 fixed, 1 rejected
