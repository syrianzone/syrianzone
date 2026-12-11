//! The shape transit records are presented in, for the admin UI, the public map
//! and agents.
//!
//! The spatial columns are only readable through MySQL's ST_AsGeoJSON(), which
//! does not exist on the SQLite test database. Nothing here queries them: a
//! caller that already selected the geometry passes the decoded value in, and a
//! caller that cannot (a listing) simply omits it. That keeps every listing
//! testable, and the geometry tool the one place that pays the MySQL dependency
//! explicitly.
//!
//! PORT NOTE: a module of free functions. The PHP class has no constructor parameter and no property
//! (DECISIONS.md, Structure), so a class that took `TransitPresenter $presenter` calls these functions by path.
//! PORT NOTE: each PHP array is a `serde_json::Value` built with `json!`, which keeps the key order. `TransitCities`
//! caches the rows of `city`. `TransitNetwork` (the map-data API) and the admin and studio controllers print the
//! feature payloads (`route_feature`, `stop_feature`, `editable_features`). The MCP tools print the record payloads
//! (`route`, `routes`, `drafts`, `logs`).
//! PORT NOTE: a geometry goes through `php::whole_floats_as_integers` where it enters a payload. PHP decoded the
//! GeoJSON text to floats and `json_encode` printed 36.0 as `36`. The decoded `Value` keeps the text of MySQL.

use laravel::db::{self, col};
use serde_json::{Value, json};

use crate::models::city::City;
use crate::models::route::Route;
use crate::models::route_draft::RouteDraft;
use crate::models::transit_route_log::TransitRouteLog;
use crate::support::php;

/// The city that `city` presents.
// PORT NOTE: PHP took a `City` model that carried three more attributes from the caller's select
// (`center_geojson`, `bounds_geojson`, and the count `routeCount`). A model has no extra attributes and a model query
// has no select, so the caller (`TransitCities::rows`) reads a `db::table` row into this struct. The fields are in
// the order of that select list. `route_count` is the PHP alias `routeCount`.
// PORT NOTE: MySQL types `ST_AsGeoJSON(..)` as JSON, so the two values come decoded and `city` drops its
// `json_decode` (queries.md section 7).
// TODO(port): `ST_AsGeoJSON(..)` into `Option<serde_json::Value>` through `db::FromRow` on MySQL is UNVERIFIED
// (queries.md section 7, row "Spatial reads"). verified.md has `db::FromRow` for plain column types only.
#[derive(Clone, Debug, db::FromRow)]
pub struct CityRow {
  pub id: String,
  pub name_ar: String,
  pub name_en: String,
  pub zoom: i64,
  pub status: String,
  pub center_geojson: Option<Value>,
  pub bounds_geojson: Option<Value>,
  pub route_count: i64,
}

/// The route that `route_feature` presents: a `Route` model or the row a DB query selected those columns into.
// PORT NOTE: PHP took `object`. `RouteFeatureRow::from(&route)` is the model form.
#[derive(Clone, Copy, Debug)]
pub struct RouteFeatureRow<'a> {
  pub id: &'a str,
  pub name_ar: &'a str,
  pub name_en: Option<&'a str>,
  pub color_index: Option<i64>,
  pub price_old: Option<i64>,
  pub price_new: Option<i64>,
}

impl<'a> From<&'a Route> for RouteFeatureRow<'a> {
  fn from(route: &'a Route) -> Self {
    Self {
      id: &route.id,
      name_ar: &route.name_ar,
      name_en: route.name_en.as_deref(),
      color_index: Some(route.color_index),
      price_old: route.price_old,
      price_new: route.price_new,
    }
  }
}

/// PHP `is_array` on a decoded JSON value: true for a list and for a map.
fn is_array(value: &&Value) -> bool {
  value.is_array() || value.is_object()
}

/// PHP `$corner[$index]` on a decoded JSON list or map. A missing key raised "Undefined array key", which Laravel
/// turns into an ErrorException, so the request failed.
fn corner_item(corner: &Value, index: usize) -> laravel::Result<Value> {
  let item = match corner {
    Value::Object(map) => map.get(&index.to_string()),
    _ => corner.get(index),
  };

  item.cloned().ok_or_else(|| laravel::Error::msg(format!("Undefined array key {index}")))
}

/// A published route as studio features, for opening it in the editor:
/// its line (when it has geometry) then its stops in route order.
/// Geometries are GeoJSON positions, `[longitude, latitude]`.
pub async fn editable_features(route: &Route) -> laravel::Result<Vec<Value>> {
  let mut features = Vec::new();

  // PORT NOTE: MySQL only, as in PHP. The value comes decoded, so the `json_decode` goes (queries.md section 7).
  // TODO(port): `db::raw!(..).alias(..)` in a select list and `.value::<Value>(..)` of `ST_AsGeoJSON` are the row
  // "Spatial reads" of queries.md section 7 (execute.rs:225), not verified.md. MySQL: UNVERIFIED.
  let line = db::table("route_geometries")
    .select([db::raw!("ST_AsGeoJSON(geometry)").alias("geojson")])
    .filter(col("route_id").eq(route.id.as_str()))
    .value::<Value>("geojson")
    .await?;
  let geometry = line;
  if let Some(geometry) = geometry.as_ref().filter(is_array) {
    features.push(json!({
      "type": "Feature",
      "properties": { "type": "route" },
      "geometry": php::whole_floats_as_integers(geometry.clone()),
    }));
  }

  for stop in route.stop_points().await? {
    let geometry = stop.geojson;
    if let Some(geometry) = geometry.as_ref().filter(is_array) {
      features.push(json!({
        "type": "Feature",
        "properties": { "type": "stop", "nameAr": stop.name_ar },
        "geometry": php::whole_floats_as_integers(geometry.clone()),
      }));
    }
  }

  Ok(features)
}

/// One city, as `/transit` and `GET /api/v1/transit/cities` serve it.
///
/// `city` must carry the two geometry columns the caller selected through
/// `ST_AsGeoJSON()` (`center_geojson`, `bounds_geojson`) and the published
/// route count as `route_count`. The icon is the API-only extra.
pub fn city(city: &CityRow, icon: Option<&Value>) -> laravel::Result<Value> {
  let center = city
    .center_geojson
    .as_ref()
    .and_then(|center| center.get("coordinates"))
    .filter(|coordinates| !coordinates.is_null())
    .cloned()
    .unwrap_or_else(|| json!([0, 0]));
  let ring = city
    .bounds_geojson
    .as_ref()
    .and_then(|bounds| bounds.get("coordinates"))
    .and_then(|coordinates| coordinates.get(0))
    .filter(|ring| !ring.is_null());

  // The stored ring is closed ([min, min, max, max, min]); its first and
  // third corners are the south-west and north-east ones the client fits.
  let south_west = ring.filter(is_array).and_then(|ring| ring.get(0)).filter(is_array);
  let north_east = ring.filter(is_array).and_then(|ring| ring.get(2)).filter(is_array);
  let bounds = match (south_west, north_east) {
    (Some(south_west), Some(north_east)) => json!([
      [corner_item(south_west, 0)?, corner_item(south_west, 1)?],
      [corner_item(north_east, 0)?, corner_item(north_east, 1)?]
    ]),
    _ => Value::Null,
  };

  let mut row = json!({
    "id": city.id,
    "nameAr": city.name_ar,
    "nameEn": city.name_en,
    "status": city.status,
    "zoom": city.zoom,
    "center": php::whole_floats_as_integers(center),
    "bounds": php::whole_floats_as_integers(bounds),
    "routeCount": city.route_count,
    "mapGroup": City::map_group(&city.id),
    "mapGroupLabel": City::map_group_label(&city.id),
  });

  if let Some(icon) = icon {
    row["icon"] = icon.clone();
  }

  Ok(row)
}

/// A published route as a map Feature.
///
/// The one server-side route feature: the public map and the admin geometry
/// endpoint call this, and the studio's own GeoJSON is the only copy in the
/// browser. `colorIndex` (the spelling the browser and the Flutter client
/// read) is the only key the colour travels under.
///
/// `route` is a `Route` model or the row a DB query selected those columns
/// into.
pub fn route_feature(route: RouteFeatureRow<'_>, geometry: Value) -> Value {
  json!({
    "type": "Feature",
    "geometry": php::whole_floats_as_integers(geometry),
    "properties": {
      "id": route.id,
      "nameAr": route.name_ar,
      "nameEn": route.name_en,
      "colorIndex": route.color_index.unwrap_or(0),
      "priceOld": route.price_old,
      "priceNew": route.price_new,
    },
  })
}

/// A stop as a map Feature. `route_ids` is present only where the caller
/// sends it: the public map tags each stop with the routes that serve it, the
/// admin geometry endpoint does not.
// PORT NOTE: PHP took `mixed $stop` and read its `id` and `name_ar`. The two values are the first two arguments.
pub fn stop_feature(id: &str, name_ar: &str, geometry: Value, route_ids: Option<Vec<String>>) -> Value {
  let mut properties = json!({ "id": id, "nameAr": name_ar });

  if let Some(route_ids) = route_ids {
    properties["routeIds"] = json!(route_ids);
  }

  json!({ "type": "Feature", "geometry": php::whole_floats_as_integers(geometry), "properties": properties })
}

pub fn drafts(drafts: &[RouteDraft]) -> laravel::Result<Vec<Value>> {
  drafts.iter().map(draft).collect()
}

pub fn draft(d: &RouteDraft) -> laravel::Result<Value> {
  // PORT NOTE: PHP `count($d->geojson['features'] ?? [])`. A list and a map both count their entries, a missing or
  // null `features` counts 0 (the `?? []`), and so does a `geojson` that is not an array. `count()` of a number, a
  // text or a boolean raised a TypeError, which is the Err here.
  let feature_count = match d.geojson.get("features") {
    Some(Value::Array(features)) => features.len(),
    Some(Value::Object(features)) => features.len(),
    None | Some(Value::Null) => 0,
    Some(_) => return Err(laravel::Error::msg("count(): Argument #1 ($value) must be of type Countable|array")),
  };

  Ok(json!({
    "id": d.id,
    "city_id": d.city_id,
    "city_name_ar": d.city.try_loaded().map(|city| city.name_ar.clone()),
    "city_name_en": d.city.try_loaded().map(|city| city.name_en.clone()),
    "name_ar": d.name_ar,
    "name_en": d.name_en,
    "price": d.price,
    "color_index": d.color_index,
    "status": d.status,
    "rejection_reason": d.rejection_reason,
    "route_id": d.route_id,
    "linked_route_name_ar": d.linked_route.try_loaded().and_then(Option::as_ref).map(|route| route.name_ar.clone()),
    "contributor": d.user.try_loaded().and_then(Option::as_ref).map(|user| user.name.clone()),
    // Feature counts only: the coordinates themselves need MySQL.
    "feature_count": feature_count,
    "created_at": d.created_at.as_ref().map(php::to_iso8601_string),
  }))
}

pub fn routes(routes: &[Route]) -> laravel::Result<Vec<Value>> {
  routes.iter().map(route).collect()
}

pub fn route(r: &Route) -> laravel::Result<Value> {
  // PERF(port): `$r->stops_count ?? null`. A relation has no reader for "was it counted": `r.stops.count()` returns
  // the number of loaded stops when the stops are loaded and not counted, where PHP printed null, and it panics when
  // they are neither (db/model/loaded.rs:98). The model's own JSON has the key `stops_count` only after `with_count`
  // (serialize_entries, db/model/loaded.rs:258, which the list relations call at 664), so the whole model is
  // serialized to read one key. `routes` pays that once per row, with every loaded relation (user, city, geometry,
  // stops) that PHP never touched, and an error from one of them is an Err here where PHP could not fail.
  // TODO(port): the key `stops_count` in the JSON of a counted `BelongsToMany` with a join row is from the framework
  // source. verified.md 11.6 has it for a `HasMany` only (`comments_count`). Assert the key after
  // `.scope(Route::scope_with_stops_count)` in a test before a caller relies on it.
  let stops_count = serde_json::to_value(r)?.get("stops_count").cloned().unwrap_or(Value::Null);

  Ok(json!({
    "id": r.id,
    "city_id": r.city_id,
    "city_name_ar": r.city.try_loaded().map(|city| city.name_ar.clone()),
    "city_name_en": r.city.try_loaded().map(|city| city.name_en.clone()),
    "name_ar": r.name_ar,
    "name_en": r.name_en,
    "status": r.status,
    "color_index": r.color_index,
    "price_old": r.price_old,
    "price_new": r.price_new,
    "stops_count": stops_count,
    "user_id": r.user_id,
    "created_at": r.created_at.as_ref().map(php::to_iso8601_string),
  }))
}

pub fn logs(logs: &[TransitRouteLog]) -> Vec<Value> {
  logs.iter().map(log).collect()
}

pub fn log(l: &TransitRouteLog) -> Value {
  json!({
    "id": l.id,
    "route_id": l.route_id,
    "action": l.action,
    "description": l.description,
    "actor": l.user.try_loaded().and_then(Option::as_ref).map(|user| user.name.clone()),
    "created_at": l.created_at.as_ref().map(php::to_iso8601_string),
  })
}

// PORT NOTE: `loaded($model, $relation, $attribute)` has no function here. A relation has no reader by a string
// name (models.md section 3), so each call site reads `m.<relation>.try_loaded()`, which is `None` when the relation
// is not loaded and never runs a query.

// PORT STATUS
//   source:     app/Services/Transit/TransitPresenter.php (254 lines)
//   confidence: medium
//   todos:      3
//   notes:      module of free functions, every payload a serde_json::Value; only editable_features is async (db::table value::<Value> of ST_AsGeoJSON, MySQL only, from queries.md section 7, TODO); city takes &CityRow (a db::FromRow struct of this file that TransitCities::rows must select into, with the alias route_count; its two Option<Value> fields from ST_AsGeoJSON are unverified on MySQL, TODO) and Option<&Value> for the icon, and returns laravel::Result<Value> because a corner with a missing item is the PHP "Undefined array key" failure; draft and drafts return laravel::Result because count() of a scalar `features` is the PHP TypeError; route_feature takes RouteFeatureRow (From<&Route>, or built from a DB row) and an owned geometry; stop_feature takes (id, name_ar, geometry, Option<Vec<String>>); drafts, routes, logs take slices; route and routes return laravel::Result because stops_count is read from the model's own JSON (the key for a BelongsToMany is not in verified.md, TODO; the whole model is serialized per row, PERF); loaded() is inlined as try_loaded() per call site (try_loaded on BelongsTo<T> and BelongsTo<Option<T>> is from db/model/loaded.rs:438, not verified.md); geometries pass php::whole_floats_as_integers
//   review:     8 fixed, 0 rejected
