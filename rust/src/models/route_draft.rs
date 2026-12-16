use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use serde::{Serialize, Serializer};
use serde_json::Value;

use crate::models::city::City;
use crate::models::route::Route;
use crate::models::user::User;
use crate::support::{eloquent, json_map, php};

/// A contributed route, or an edit to a live one, waiting for review.
///
/// `geojson` is a GeoJSON FeatureCollection: one line and its stops. Each geometry is validated on write
/// (TransitRules::routeGeoJson); `properties` is what the studio or an import attached (`nameAr`, `colorIndex`, …),
/// free-form by GeoJSON's design, or null as GeoJSON allows.
// PORT NOTE: the column order is the MySQL order of the migrations: `route_id` after `user_id`, `color_index` after
// `price`, `rejection_reason` after `status`.
// PORT NOTE: PHP has `use HasFactory` and no `RouteDraftFactory`, so there is no factory here.
#[model(table = "route_drafts")]
pub struct RouteDraft {
  pub id: i64,
  pub user_id: Option<i64>,
  pub route_id: Option<String>,
  pub city_id: String,
  pub name_ar: String,
  pub name_en: Option<String>,
  pub price: Option<i64>,
  pub color_index: Option<i64>,
  pub notes: Option<String>,
  #[serde(serialize_with = "attributes_to_array")]
  pub geojson: Value,
  #[default]
  pub status: String,
  pub rejection_reason: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user reads as `None`, as in PHP
  // (models.md section 7).
  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
  #[belongs_to]
  pub city: BelongsTo<City>,
  #[belongs_to(foreign_key = "route_id")]
  pub linked_route: BelongsTo<Option<Route>>,
}

/// Serialized as stored, except each feature's `properties`: PHP stores the
/// studio's empty `{}` as `[]`, so it goes out through JsonMap to stay a
/// JSON object. Only the JSON view changes; code reading `geojson` still
/// gets arrays.
// PORT NOTE: PHP overrides `attributesToArray()` on the model. A model has no such override, so this is the
// `serialize_with` of `geojson`, the only attribute that the override changes (models.md section 4). It also does
// the work of `eloquent::array`: the coordinates are floats, and PHP prints `36` for 36.0.
// PORT NOTE: a PHP array is a JSON list or a JSON object, so `is_array` is both arms here. A list has no
// `properties` key, so only an object feature can change.
// PORT NOTE: `php_array` is the round trip of the `array` cast, which PHP does before this function. Without it a
// nested `{}` that the port stored prints `{}`, where PHP prints `[]`.
fn attributes_to_array<S: Serializer>(geojson: &Value, serializer: S) -> Result<S::Ok, S::Error> {
  let mut geojson = php::whole_floats_as_integers(php_array(geojson.clone()));

  let features: Vec<&mut Value> = match geojson.get_mut("features") {
    Some(Value::Array(features)) => features.iter_mut().collect(),
    Some(Value::Object(features)) => features.values_mut().collect(),
    _ => Vec::new(),
  };
  for feature in features {
    if let Value::Object(feature) = feature
      && let Some(properties) = feature.get_mut("properties")
      && (properties.is_array() || properties.is_object())
    {
      *properties = json_map::of(properties.take());
    }
  }

  geojson.serialize(serializer)
}

/// PORT NOTE: no PHP source. `json_decode($text, true)` gives PHP arrays, and a PHP array whose keys are
/// `0..n-1` in order is a list, also the empty one: `{}` is `[]` and `{"0":"a"}` is `["a"]`, at every depth.
// PORT NOTE: a copy of the private `php_array` of `casts/as_json_map.rs`, which is not a file of this unit. The two
// must become one shared function.
fn php_array(value: Value) -> Value {
  match value {
    Value::Array(items) => Value::Array(items.into_iter().map(php_array).collect()),
    Value::Object(map) => {
      if map.keys().enumerate().all(|(index, key)| *key == index.to_string()) {
        Value::Array(map.into_iter().map(|(_, item)| php_array(item)).collect())
      } else {
        Value::Object(map.into_iter().map(|(key, item)| (key, php_array(item))).collect())
      }
    }
    other => other,
  }
}

// PORT STATUS
//   source:     app/Models/RouteDraft.php (75 lines)
//   confidence: medium
//   todos:      0
//   notes:      i64 key; user_id and route_id are nullable, so user and linked_route are BelongsTo<Option<..>> (linked_route reads route_id); user has filter = User::not_trashed(), a filtered belongs_to on an Option that is not in verified.md (models.md section 7, docs/model-relationships.md, the same form as models/poll.rs and models/route.rs); geojson is a NOT NULL serde_json::Value whose serialize_with is the private attributes_to_array of this file (php_array for the round trip of the array cast, whole floats as integers, then json_map::of on each feature's properties); php_array is a copy of the private function of casts/as_json_map.rs and the two must become one shared function; a private serialize_with target on a model is not in verified.md (laravel::model::__serde is `pub use serde`, so the Serializer is the one of eloquent::timestamp_opt); the JSON is not checked against PHP in a test, no test reaches the model yet; status has a database default; no factory in PHP.
//   review:     2 fixed, 1 rejected
