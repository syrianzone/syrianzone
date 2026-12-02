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
fn attributes_to_array<S: Serializer>(geojson: &Value, serializer: S) -> Result<S::Ok, S::Error> {
  let mut geojson = php::whole_floats_as_integers(geojson.clone());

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

// PORT STATUS
//   source:     app/Models/RouteDraft.php (75 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; user_id and route_id are nullable, so user and linked_route are BelongsTo<Option<..>> (linked_route reads route_id); user has filter = User::not_trashed(); geojson is a NOT NULL serde_json::Value whose serialize_with is the private attributes_to_array of this file (whole floats as integers, then json_map::of on each feature's properties); a private serialize_with target and serde's Serializer next to the model derive (laravel::model::__serde) are not in verified.md; status has a database default; no factory in PHP.
