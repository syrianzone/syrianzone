//! PORT NOTE: `PlaceGovernorates`, `PlaceHubService`, `PlaceGeocoder` and `PlaceModerationService` are `#[singleton]`
//! structs, taken as `Inject<T>` arguments. `GovernorateGeometry`, `GuideLevelService`, `PlaceDirectory`,
//! `PlacePresenter` and `PlaceRules` have no state, so they are the modules `governorate_geometry`,
//! `guide_level_service`, `place_directory`, `place_presenter` and `place_rules` (DECISIONS.md, Structure).
//!
//! PORT NOTE: `render_show` is not a routed handler. The `mishwar` dispatcher of web.rs calls it with the segment of
//! `/mishwar/{segment}` (core.md 4.3), so it takes `PlaceGovernorates` with `laravel::resolve`.
//!
//! PORT NOTE: `$request->user()` is `sanctum::optional_user` on the pages and on the `api_user` routes, where a guest
//! may ask. The handlers of the `auth:sanctum` group take `Authenticated<User>` (auth.md section 5.1).
//!
//! PORT NOTE: the presenter functions are async (a photo URL reads the disk configuration), and `Paginator::map` takes
//! a sync closure. So a PHP `->through(fn ($p) => $presenter->x($p))` presents the rows of the page in a loop first,
//! and `map` then puts each presented row in the place of its model.

use std::cmp::Ordering;

use indexmap::IndexMap;
use laravel::http::NoContent;
use laravel::inertia;
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::validation::Sometimes;
use percent_encoding::percent_decode_str;
use serde_json::{Map, Value, json};

use crate::http::responses::cached_json;
use crate::http::responses::envelope::Envelope;
use crate::models::place_save::PlaceSave;
use crate::models::user::User;
use crate::services::governorates::governorate_geometry;
use crate::services::guide_level_service;
use crate::services::places::place_directory::{self, SearchFilters};
use crate::services::places::place_geocoder::PlaceGeocoder;
use crate::services::places::place_governorates::PlaceGovernorates;
use crate::services::places::place_hub_service::PlaceHubService;
use crate::services::places::place_moderation_service::{PlaceAttributes, PlaceModerationService, SubmitAttributes};
use crate::services::places::place_rules::{DetailsInput, GeocodeInput, ListFiltersInput, LocationInput, NearbyInput, PhotoInput, StoreInput};
use crate::services::places::{place_indexability, place_presenter, place_urls};
use crate::support::auth::actor::Actor;
use crate::support::auth::sanctum;
use crate::support::permissions::permission_catalogue;
use crate::support::seo::seo_meta;
use crate::support::validation::strict_query::{self, strict_query};
use crate::support::{facts, php};

pub async fn render_index(governorates: Inject<PlaceGovernorates>, hubs: Inject<PlaceHubService>, request: Request) -> laravel::Result<Response> {
  let input = query_input(&request);

  let place_param = input.get("place").and_then(Value::as_str).map(str::to_owned);
  if let Some(place_param) = place_param
    && !place_param.is_empty()
    && place_param.bytes().all(|byte| byte.is_ascii_digit())
  {
    let shared = place_directory::find(php::to_int(&place_param)).await?;
    if let Some(shared) = shared
      && shared.merged_into_id.is_some()
    {
      let target = shared.resolve_canonical_target(10).await?;
      if let Some(target) = target {
        // A map deep link stays a map deep link: open the surviving place.
        let mut query = Map::new();
        query.insert("place".to_owned(), json!(target.id));
        for (key, value) in input {
          if key != "place" {
            query.insert(key, value);
          }
        }

        // PORT NOTE: `Redirect::to` sends a relative `Location`, where PHP sent an absolute URL (DECISIONS.md,
        // accepted differences). The same holds for the two redirects of `render_show`.
        return Ok(
          Redirect::to(format!(
            "/mishwar?{}",
            php::http_build_query(&Value::Object(query), php::QueryEncoding::Rfc1738)
          ))
          .permanent()
          .into_response(),
        );
      }
    }
  }

  let gov_id = input.get("gov").and_then(Value::as_str);
  let mut initial_bounds = None;
  if let Some(gov_id) = gov_id
    && !gov_id.is_empty()
    && facts::governorate(gov_id)?.is_some()
  {
    initial_bounds = governorate_geometry::lat_lng_bounds(gov_id)?;
  }

  let paginator = place_directory::latest_approved().await?;
  let mut data = Vec::new();
  for p in paginator.items() {
    data.push(place_presenter::public_list_item(p).await?);
  }

  // PORT NOTE: a JSON map in place of `props!`, because `initialBounds` is a key that PHP leaves out.
  let mut props = Map::new();
  props.insert(
    "initialPlaces".to_owned(),
    json!({
      "data": data,
      "current_page": paginator.current_page(),
      "last_page": paginator.last_page(),
      "total": paginator.total(),
    }),
  );
  props.insert(
    "governorateHubs".to_owned(),
    Value::Array(indexable_governorate_hubs(&governorates, &hubs).await?),
  );

  if let Some(initial_bounds) = initial_bounds {
    props.insert("initialBounds".to_owned(), serde_json::to_value(initial_bounds)?);
  }

  Ok(inertia::render("Places/Index", Value::Object(props)).into_response())
}

/// `$request->query()` as the controller saw it: the query string after the global `TrimStrings` and
/// `ConvertEmptyStringsToNull` middleware of the PHP app.
///
/// PORT NOTE: no PHP source. `strict_query::parse_query` is PHP's `parse_str`, and the match below repeats the private
/// `normalize` of support/validation/strict_query.rs. `$request->except('place')` reads the same input on a GET.
fn query_input(request: &Request) -> Map<String, Value> {
  fn normalize(value: Value) -> Value {
    match value {
      Value::String(text) => match php::str_trim(&text) {
        "" => Value::Null,
        trimmed => Value::String(trimmed.to_owned()),
      },
      Value::Array(items) => Value::Array(items.into_iter().map(normalize).collect()),
      Value::Object(map) => Value::Object(map.into_iter().map(|(key, item)| (key, normalize(item))).collect()),
      other => other,
    }
  }

  strict_query::parse_query(request.uri().query().unwrap_or_default())
    .into_iter()
    .map(|(key, value)| (key, normalize(value)))
    .collect()
}

/// Indexable Mishwar governorate hubs ordered by governorate sort_order.
///
/// PHP `list<array{id: string, name_ar: string, count: int, url: string}>`.
async fn indexable_governorate_hubs(governorates: &PlaceGovernorates, hubs: &PlaceHubService) -> laravel::Result<Vec<Value>> {
  let mut counts: IndexMap<String, i64> = IndexMap::new();
  for (_, governorate) in governorates.map().await? {
    *counts.entry(governorate).or_insert(0) += 1;
  }
  if counts.is_empty() {
    return Ok(Vec::new());
  }

  let min_gov = hubs.min_governorate_places();
  let mut ordered = facts::governorates()?;
  ordered.sort_by_key(|gov| php::value_to_int(&gov["sort_order"]));

  let mut result = Vec::new();
  for gov in ordered {
    let id = php::value_to_string(&gov["id"]);
    let count = counts.get(&id).copied().unwrap_or(0);
    if count < min_gov {
      continue;
    }

    result.push(json!({
      "id": id,
      "name_ar": php::value_to_string(&gov["name_ar"]),
      "count": count,
      "url": format!("/mishwar/{id}"),
    }));
  }

  Ok(result)
}

// PORT NOTE: `place` is the route segment after one percent-decode, as `$place` was in PHP: the dispatcher takes it
// from `Params<String>`, and axum decodes a path parameter once (axum extract/path/mod.rs, `PercentDecodedStr`). So
// `place_urls::parse` and the comparison with `expected_segment` below decode it a second time, as PHP did.
pub async fn render_show(place: String, request: Request) -> laravel::Result<Response> {
  let governorates = laravel::resolve::<PlaceGovernorates>().await?;

  let parsed = place_urls::parse(&place);
  let Some(parsed) = parsed else {
    laravel::abort!(404);
  };

  let (id, _) = parsed;
  let record = place_directory::find_for_detail(id).await?;
  let Some(record) = record else {
    laravel::abort!(404);
  };

  if record.merged_into_id.is_some() {
    let target = record.resolve_canonical_target(10).await?;
    let Some(target) = target else {
      laravel::abort!(404);
    };

    let mut url = target.public_path();
    let qs = get_query_string(&request);
    if let Some(qs) = qs
      && !qs.is_empty()
    {
      url.push('?');
      url.push_str(&qs);
    }

    return Ok(Redirect::to(url).permanent().into_response());
  }

  if record.status != "approved" {
    laravel::abort!(404);
  }

  let canonical_slug = place_urls::slug(&record.name);
  let expected_segment = format!(
    "{}{}",
    record.id,
    if canonical_slug.is_empty() {
      String::new()
    } else {
      format!("-{canonical_slug}")
    }
  );
  // `place_urls::parse` already answered 404 for a segment whose bytes are not UTF-8, so the lossy decode loses nothing.
  if percent_decode_str(&place).decode_utf8_lossy() != expected_segment.as_str() {
    let mut target = record.public_path();
    let qs = get_query_string(&request);
    if let Some(qs) = qs
      && !qs.is_empty()
    {
      target.push('?');
      target.push_str(&qs);
    }

    return Ok(Redirect::to(target).permanent().into_response());
  }

  seo_meta::remember(&request, "place", Some(&record));

  let gov_id = governorates.for_place(&record).await?;
  let gov_row = match gov_id.as_deref() {
    Some(gov_id) => facts::governorate(gov_id)?,
    None => None,
  };
  let governorate = gov_row.map(|gov_row| {
    json!({
      "id": php::value_to_string(&gov_row["id"]),
      "name_ar": php::value_to_string(&gov_row["name_ar"]),
    })
  });

  let (lat, lng) = (record.lat.to_f64().unwrap_or_default(), record.lng.to_f64().unwrap_or_default());
  let locator = governorate_geometry::locator_for_place(lat, lng, gov_id.as_deref())?;

  let user = sanctum::optional_user(&request).await?;
  let guide = guide_level_service::for_user(record.user_id).await?;
  let saved_by_me = match &user {
    Some(user) => record.saves().filter(PlaceSave::user_id.eq(user.id)).exists().await?,
    None => false,
  };

  let detail = place_presenter::public_detail(&record, &guide, saved_by_me).await?;
  let is_thin = place_indexability::is_thin(&record, None).await?;
  let is_owner = user.as_ref().is_some_and(|user| user.id == record.user_id);

  let mut nearby = Vec::new();
  for p in place_directory::nearby(lat, lng, 15.0, 6, Some(record.id), None).await? {
    let mut item = serde_json::to_value(place_presenter::public_list_item(&p.place).await?)?;
    item["distance_m"] = json!(p.distance_m);
    nearby.push(item);
  }

  Ok(
    inertia::render(
      "Places/Show",
      json!({
        "place": detail,
        "governorate": governorate,
        "isThin": is_thin,
        "isOwner": is_owner,
        "locator": locator,
        "nearby": nearby,
      }),
    )
    .into_response(),
  )
}

/// Symfony `Request::getQueryString()`: the query string with its keys sorted and its escapes written again, or
/// `None` when nothing is left.
///
/// PORT NOTE: no PHP source in the app. This is `Request::normalizeQueryString` and `HeaderUtils::parseQuery` of
/// vendor/symfony/http-foundation, for the two redirects of `render_show`. A byte that is not UTF-8 becomes U+FFFD,
/// where PHP kept the byte.
fn get_query_string(request: &Request) -> Option<String> {
  let qs = request.uri().query().unwrap_or_default();
  if qs.is_empty() {
    return None;
  }

  // `HeaderUtils::parseQuery`: the name before its first `[` goes through `parse_str` as hex, so a dot or a space in
  // it stays.
  let mut q = Vec::new();
  for v in qs.split('&') {
    let v = v.split('\0').next().unwrap_or_default();
    let (k, v) = match v.find('=') {
      Some(i) => (&v[..i], &v[i..]),
      None => (v, ""),
    };
    let k = k.replace('+', " ");
    let k = percent_decode_str(&k).decode_utf8_lossy();
    let k = k.split('\0').next().unwrap_or_default().trim_start_matches(' ');

    match k.find('[') {
      Some(i) => q.push(format!("{}{}{v}", hex::encode(&k[..i]), php::rawurlencode(&k[i..]))),
      None => q.push(format!("{}{v}", hex::encode(k))),
    }
  }

  let unhex = |text: &str| String::from_utf8_lossy(&hex::decode(text).unwrap_or_default()).into_owned();
  let mut query: IndexMap<String, Value> = IndexMap::new();
  for (k, v) in strict_query::parse_query(&q.join("&")) {
    match k.split_once('_') {
      Some((head, rest)) => query.insert(format!("{}[{rest}", unhex(head)), v),
      None => query.insert(unhex(&k), v),
    };
  }

  // PHP `ksort`. Two keys that are both numeric compare as numbers, any other two as bytes. That is no total order
  // (`1e3` < `2a` < `3` < `1e3`), and `sort_by` may panic on one, so each key goes after the last key that is not
  // greater. PORT NOTE: for keys in such a cycle the order can differ from PHP's sort.
  let compare = |a: &str, b: &str| {
    if php::is_numeric(a) && php::is_numeric(b) {
      php::to_float(a).partial_cmp(&php::to_float(b)).unwrap_or(Ordering::Equal)
    } else {
      a.as_bytes().cmp(b.as_bytes())
    }
  };
  let mut sorted: Vec<(String, Value)> = Vec::new();
  for (k, v) in query {
    let at = sorted.iter().rposition(|(other, _)| compare(other, &k) != Ordering::Greater);
    sorted.insert(at.map_or(0, |at| at + 1), (k, v));
  }

  // `http_build_query` one key at a time, so the sorted order does not depend on the map type of `Value`.
  let qs = sorted
    .into_iter()
    .map(|(k, v)| php::http_build_query(&Value::Object(Map::from_iter([(k, v)])), php::QueryEncoding::Rfc3986))
    .filter(|pair| !pair.is_empty())
    .collect::<Vec<_>>()
    .join("&");

  if qs.is_empty() { None } else { Some(qs) }
}

/// Every approved place as map pins: a GeoJSON FeatureCollection.
///
/// The body is the GeoJSON document itself (`{type, features}`, RFC 7946),
/// not the `{data}` envelope: map libraries read it as it is.
pub async fn map_data(request: Request) -> laravel::Result<Response> {
  // 60s of client-side staleness is accepted: moved or moderated pins may linger
  // one minute in browsers, same as approvals appearing; server cache busts instantly
  let response = Json(place_directory::map_geo_json().await?).into_response();

  // every caller gets the same pins, so one validator serves all: after the
  // minute a client revalidates and gets a 304 instead of the whole set again
  cached_json::etag(&request, response, "max-age=60, public").await
}

pub async fn index(request: Request) -> laravel::Result<Envelope> {
  let validated: ListFiltersInput = strict_query(&request).await?;

  // PORT NOTE: the validated array is the `SearchFilters` struct. A `sometimes` text that the query left out decodes
  // to `""`, which is the missing key here, and a missing `user_id` is `Sometimes::Missing` (place_rules.rs).
  let filters = SearchFilters {
    user_id: validated.user_id.present().copied(),
    category: Some(validated.category).filter(|category| !category.is_empty()),
    governorate: Some(validated.governorate).filter(|governorate| !governorate.is_empty()),
    q: Some(validated.q).filter(|q| !q.is_empty()),
    sort: Some(validated.sort).filter(|sort| !sort.is_empty()),
  };

  let places = place_directory::search(&filters).await?;
  let mut items = Vec::new();
  for p in places.items() {
    items.push(place_presenter::public_list_item(p).await?);
  }
  let mut items = items.into_iter();

  Ok(Envelope::paginated(
    &places.map(|_| items.next().expect("one presented row for each place")),
  ))
}

/// Named positions for a typed place name (Google Places text search,
/// proxied). An empty list when nothing matches or the lookup is not
/// available.
pub async fn geocode(geocoder: Inject<PlaceGeocoder>, request: Request) -> laravel::Result<Response> {
  let validated: GeocodeInput = strict_query(&request).await?;

  let response = Envelope::make(geocoder.suggest(&validated.q).await?);

  // Only a remembered answer may sit in the browser for an hour: a
  // lookup that failed is asked again.
  if geocoder.remembers(&validated.q).await? {
    return Ok(response.with_header("cache-control", "max-age=3600, public"));
  }

  Ok(response.into_response())
}

pub async fn nearby(request: Request) -> laravel::Result<Envelope> {
  let validated: NearbyInput = strict_query(&request).await?;

  let radius_km = match validated.radius_km {
    Sometimes::Present(radius_km) => radius_km,
    Sometimes::Missing => php::value_to_float(&facts::places()?["nearby"]["radius_km_default"]),
  };
  let user = sanctum::optional_user(&request).await?;
  // Only the requester's own pending places are included, or any account could
  // enumerate other users' unmoderated submissions that show deliberately 404s.
  let pending_owner_id = match &user {
    Some(user) if php::filter_bool(&validated.include_pending).unwrap_or(false) => Some(user.id),
    _ => None,
  };

  let mut places = Vec::new();
  for p in place_directory::nearby(validated.lat, validated.lng, radius_km, 20, None, pending_owner_id).await? {
    let mut item = serde_json::to_value(place_presenter::public_list_item(&p.place).await?)?;
    item["distance_m"] = json!(p.distance_m);
    places.push(item);
  }

  Ok(Envelope::make(places))
}

pub async fn show(Params(id): Params<u64>, request: Request) -> laravel::Result<Response> {
  let place = place_directory::find_for_detail_or_fail(id as i64).await?;
  let user = sanctum::optional_user(&request).await?;

  if place.status != "approved" {
    // Owner, or staff with a places capability. User::hasAnyPermission()
    // already resolves superadmin, so no separate role check is needed.
    let can_see = user
      .as_ref()
      .is_some_and(|user| user.id == place.user_id || user.has_any_permission(permission_catalogue::for_module("places").as_slice()));
    if !can_see {
      return Ok(Json(json!({ "message": "العنصر غير موجود." })).with_status(404));
    }
  }

  let guide = guide_level_service::for_user(place.user_id).await?;
  let saved_by_me = match &user {
    Some(user) => place.saves().filter(PlaceSave::user_id.eq(user.id)).exists().await?,
    None => false,
  };

  let detail = place_presenter::public_detail(&place, &guide, saved_by_me).await?;

  Ok(Envelope::make(detail).into_response())
}

pub async fn store(user: Authenticated<User>, places: Inject<PlaceModerationService>, request: Request) -> laravel::Result<Response> {
  if user.is_banned {
    return Ok(Json(json!({ "message": "تم حظر حسابك من المساهمة" })).with_status(403));
  }

  let validated: StoreInput = request.validate().await?;

  let attributes = SubmitAttributes {
    name: validated.name,
    category: validated.category,
    description: validated.description,
    lat: decimal(validated.lat)?,
    lng: decimal(validated.lng)?,
  };
  let place = places.submit(user.id, attributes, &validated.photos).await?;

  let result = json!({ "id": place.id, "status": "pending" });

  Ok(Envelope::make(result).status(201).into_response())
}

/// The DECIMAL that PDO stored for a validated coordinate. PHP sent a JSON number as the text of the float (14
/// significant digits), and a form value as the string of the client.
///
/// PORT NOTE: no PHP source. `PlaceModerationService` takes `lat` and `lng` in the type of the column
/// (place_moderation_service.rs), and the rules of place_rules.rs give an `f64`.
fn decimal(value: f64) -> laravel::Result<Decimal> {
  // TODO(port): a form value (`store` is multipart) with more than 14 significant digits is rounded twice here, to 14
  // digits and then by the DECIMAL(10,7) column, where PHP let MySQL round the client's text once. The 7th decimal
  // can differ by one: "33.51234564999999" is stored as 33.5123457, and PHP stored 33.5123456. The fix is a text
  // field in `StoreInput` (place_rules.rs).
  Ok(php::float_str(value).parse::<Decimal>()?)
}

pub async fn mine(user: Authenticated<User>) -> laravel::Result<Envelope> {
  let places = place_directory::owned_by(user.id).await?;
  let mut items = Vec::new();
  for p in places.items() {
    items.push(place_presenter::owner_list_item(p).await?);
  }
  let mut items = items.into_iter();
  let places = places.map(|_| items.next().expect("one presented row for each place"));

  Ok(Envelope::paginated(&places))
}

pub async fn update_location(
  Params(id): Params<u64>,
  user: Authenticated<User>,
  places: Inject<PlaceModerationService>,
  request: Request,
) -> laravel::Result<Envelope> {
  // Ownership scoping: strangers and unknown ids both get 404, no existence leak.
  let mut place = place_directory::find_owned_or_fail(user.id, id as i64).await?;

  let validated: LocationInput = request.validate().await?;

  // Any moved pin re-enters the moderation queue, whatever its prior status.
  let attributes = PlaceAttributes {
    lat: Sometimes::Present(decimal(validated.lat)?),
    lng: Sometimes::Present(decimal(validated.lng)?),
    ..PlaceAttributes::default()
  };
  places
    .return_to_moderation(&Actor::from_request(&request).await?, &mut place, attributes)
    .await?;

  // PORT NOTE: `$place->lat` was the validated value under the `float` cast, not the stored DECIMAL: `update` does not
  // read the row again. So the answer takes the validated floats.
  let result = json!({
    "id": place.id,
    "lat": php::num(validated.lat),
    "lng": php::num(validated.lng),
    "status": "pending",
  });

  Ok(Envelope::make(result))
}

pub async fn update_details(
  Params(id): Params<u64>,
  user: Authenticated<User>,
  places: Inject<PlaceModerationService>,
  request: Request,
) -> laravel::Result<Response> {
  let mut place = place_directory::find_owned_or_fail(user.id, id as i64).await?;

  let validated: DetailsInput = request.validate().await?;

  // `$validated === []`: the request sent none of the three keys.
  if validated.name.is_missing() && validated.category.is_missing() && validated.description.is_missing() {
    return Ok(Json(json!({ "message": "لا توجد تعديلات" })).with_status(422));
  }

  // Edited content re-enters the moderation queue with any prior verdict cleared.
  let attributes = PlaceAttributes {
    name: validated.name,
    category: validated.category,
    description: validated.description,
    ..PlaceAttributes::default()
  };
  places
    .return_to_moderation(&Actor::from_request(&request).await?, &mut place, attributes)
    .await?;

  let result = json!({
    "id": place.id,
    "name": place.name,
    "category": place.category,
    "description": place.description,
    "status": "pending",
  });

  Ok(Envelope::make(result).into_response())
}

pub async fn add_photo(
  Params(id): Params<u64>,
  user: Authenticated<User>,
  places: Inject<PlaceModerationService>,
  request: Request,
) -> laravel::Result<Envelope> {
  let place = place_directory::find_owned_or_fail(user.id, id as i64).await?;

  let validated: PhotoInput = request.validate().await?;

  // The owner surface is the one that sends the place back to review.
  let photo = places
    .add_photo(&Actor::from_request(&request).await?, place.id, &validated.photo, true)
    .await?;

  let mut result = serde_json::to_value(place_presenter::photo(&photo).await?)?;
  result["place_status"] = json!("pending");

  Ok(Envelope::make(result).status(201))
}

pub async fn delete_photo(
  Params(id): Params<u64>,
  user: Authenticated<User>,
  places: Inject<PlaceModerationService>,
  request: Request,
) -> laravel::Result<Envelope> {
  let photo = place_directory::find_owned_photo_or_fail(user.id, id as i64).await?;

  places.delete_photo(&Actor::from_request(&request).await?, photo.id, true).await?;

  let result = json!({ "id": photo.id, "place_status": "pending" });

  Ok(Envelope::make(result))
}

pub async fn rotate_photo(
  Params(id): Params<u64>,
  user: Authenticated<User>,
  places: Inject<PlaceModerationService>,
  request: Request,
) -> laravel::Result<Envelope> {
  let photo = place_directory::find_owned_photo_or_fail(user.id, id as i64).await?;

  // pixels only: approval status is deliberately KEPT
  let rotated = places.rotate_photo(&Actor::from_request(&request).await?, photo.id, false).await?;
  let result = place_presenter::photo_urls(&rotated).await?;

  Ok(Envelope::make(result))
}

pub async fn destroy(
  Params(id): Params<u64>,
  user: Authenticated<User>,
  places: Inject<PlaceModerationService>,
  request: Request,
) -> laravel::Result<NoContent> {
  let place = place_directory::find_owned_or_fail(user.id, id as i64).await?;

  places.delete(&Actor::from_request(&request).await?, place.id).await?;

  Ok(NoContent)
}

pub async fn resubmit(
  Params(id): Params<u64>,
  user: Authenticated<User>,
  places: Inject<PlaceModerationService>,
  request: Request,
) -> laravel::Result<Response> {
  let mut place = place_directory::find_owned_or_fail(user.id, id as i64).await?;

  if place.status != "rejected" || place.merged_into_id.is_some() {
    return Ok(Json(json!({ "message": "لا يمكن إعادة إرسال هذا المكان" })).with_status(400));
  }

  // nothing but the moderation state changes; photos and fields stay as-is
  places
    .return_to_moderation(&Actor::from_request(&request).await?, &mut place, PlaceAttributes::default())
    .await?;

  let result = json!({ "id": place.id, "status": "pending" });

  Ok(Envelope::make(result).into_response())
}

// PORT STATUS
//   source:     app/Http/Controllers/PlaceController.php (395 lines)
//   confidence: medium
//   todos:      1
//   notes:      render_show is a plain pub async fn(String, Request) -> laravel::Result<Response> for the mishwar dispatcher of web.rs (core.md 4.3) and resolves PlaceGovernorates itself; render_index is routed (Inject<PlaceGovernorates>, Inject<PlaceHubService>, Request) and returns Response (page or 301); both pages render from a serde_json::Value object (the form of poll.rs), and query_input repeats the private normalize of strict_query.rs; the id handlers take Params<u64> (whereNumber) and cast to i64; the auth:sanctum handlers take Authenticated<User> and need Authenticate::via::<SanctumGuard>() on the group, the api_user handlers call sanctum::optional_user; index, geocode and nearby read ListFiltersInput, GeocodeInput and NearbyInput with strict_query (an empty text is the missing key, and user_id and radius_km are Sometimes<T>, read with present() and a match); store, update_location, update_details and add_photo call request.validate() (verified.md 10.4) after the PHP checks that came first; decimal turns the validated f64 into the Decimal of SubmitAttributes and PlaceAttributes through php::float_str (TODO: a form coordinate with more than 14 digits is rounded twice), and update_location answers the validated floats with php::num; get_query_string ports Symfony's normalizeQueryString and HeaderUtils::parseQuery for the two redirects of render_show (hex names through strict_query::parse_query, a ksort by insertion that cannot panic, php::http_build_query with Rfc3986 one key at a time), with no test yet; place is decoded once by axum before the dispatcher, so parse and the slug comparison decode a second time as PHP did; a paginator is presented in a loop and then mapped with a draining iterator, because the presenter is async; map_data is cached_json::etag(.., "max-age=60, public"); destroy answers NoContent; not from verified.md: laravel::resolve::<PlaceGovernorates>().await? giving Inject<T> (core container/mod.rs:234, core.md 4.3), &Inject<T> passed as &T by deref coercion in the calls of indexable_governorate_hubs (container/mod.rs:273), percent_decode_str(..).decode_utf8_lossy() compared with a &str (Cow<str> != &str, the decode as in redirect_trailing_slash.rs), hex::encode and hex::decode on a str (hex 0.4, encode as in support/php/hash.rs), IndexMap::insert in a match arm, Map::from_iter on an array of one pair, let chains, Paginator::map with an FnMut that ignores its row, place.saves().filter(..).exists() on a relation builder, serde_json index assignment on a presented struct, Decimal::to_f64 and str::parse::<Decimal> (core numeric.rs:234, 268), Envelope::with_header through IntoResponse (core.md section 7), Sometimes::Present and is_missing() outside an input struct (the form of poll.rs), Redirect::to(String).permanent()
//   review:     5 fixed, 0 rejected
