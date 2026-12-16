use laravel::model::{HasMany, model};
use laravel::time::Timestamp;

use crate::models::route::Route;
use crate::models::stop::Stop;
use crate::support::eloquent;

#[model(table = "cities")]
pub struct City {
  pub id: String,
  pub name_ar: String,
  pub name_en: String,
  // PORT NOTE: `center` (point) and `bounds` (polygon) come here. They are spatial columns, which a model field
  // cannot hold, so they have no field and are read with raw SQL (models.md section 4).
  // TODO(port): both are NOT NULL without a default, so `create!(City { .. })` fails at the insert, where PHP
  // `City::create` filled them through `$fillable` (tests/Feature/GovernoratesTest.php:228). Every City insert, tests
  // included, is a `db::table("cities")` insert with the spatial values (queries.md, spatial writes; the test fixture
  // `seed_city`). That insert runs no hook and no event (verified.md trap 22).
  // TODO(port): a model read is `select cities.*` (db/model/query.rs:513), so each MySQL row carries the two geometry
  // columns with no field. No probe read such a row on MySQL (queries.md, spatial reads: UNVERIFIED).
  pub zoom: i64,
  #[default]
  pub status: String,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[has_many]
  pub routes: HasMany<Route>,
  #[has_many]
  pub stops: HasMany<Stop>,
}

/// Cities drawn on one shared map, each entry a pair of the group's city ids
/// and the Arabic name that map goes by. Damascus and its countryside are a
/// single network, so the page of either shows the routes of both, and the
/// client renders the pair's banner and route sections from this entry, not
/// from its own copy of the two ids.
// PORT NOTE: a private class constant in PHP. A module constant keeps the elided lifetimes `'static`.
const SHARED_MAPS: &[(&[&str], &str)] = &[(&["damascus", "rif-dimashq"], "دمشق الكبرى")];

impl City {
  /// The cities whose routes the map of the given city shows, itself included.
  pub fn map_group(id: &str) -> Vec<String> {
    match Self::shared_group(id) {
      Some((group, _)) => group.iter().map(|member| (*member).to_owned()).collect(),
      None => vec![id.to_owned()],
    }
  }

  /// The map group's own name, or null when the city is a map of one.
  pub fn map_group_label(id: &str) -> Option<String> {
    Self::shared_group(id).map(|(_, label)| label.to_owned())
  }

  fn shared_group(id: &str) -> Option<(&'static [&'static str], &'static str)> {
    for &(group, label) in SHARED_MAPS {
      if group.contains(&id) {
        return Some((group, label));
      }
    }

    None
  }
}

// PORT STATUS
//   source:     app/Models/City.php (75 lines)
//   confidence: high
//   todos:      2
//   notes:      String key that the caller gives; no fields for the spatial center and bounds, so create! cannot insert a City (NOT NULL, no default): every insert, tests included, is a db::table insert with the spatial values (TODO); a read selects cities.* and so the two geometry columns, not probed on MySQL (TODO); map_group returns Vec<String> and map_group_label Option<String> for the callers in Transit*; routes and stops read city_id; CityObserver is ported as a listener elsewhere.
//   review:     2 fixed, 1 rejected
