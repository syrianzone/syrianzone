use laravel::model::model;
use laravel::time::Timestamp;

use crate::support::eloquent;

// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no PopulationRainfallFactory.
#[model(table = "pop_rainfall")]
pub struct PopulationRainfall {
  pub id: i64,
  pub pcode: String,
  pub year: i64,
  #[serde(serialize_with = "eloquent::float")]
  pub rainfall: f64,
  #[serde(serialize_with = "eloquent::float")]
  pub rainfall_avg: f64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT STATUS
//   source:     app/Models/Population/PopulationRainfall.php (26 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; year is a YEAR column read as i64 (database neutral/row.rs:368 decodes YEAR, not verified.md); rainfall and rainfall_avg are FLOAT (float(53), DOUBLE on MySQL) columns: f64 with eloquent::float, and a writer passes each float through php::db_float; the timestamps print through support/eloquent.rs, so never cache this struct; PopulationAtlas.php:136 selects a column subset, so its port uses a db::table row struct or the full model with PERF(port); no factory in PHP.
//   review:     0 fixed, 0 rejected (earlier run: 0 fixed, 0 rejected)
