use laravel::model::model;
use laravel::time::Timestamp;
use laravel::time::civil::Date;

use crate::support::eloquent;

// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no PopulationDemographicFactory.
#[model(table = "pop_demographics")]
pub struct PopulationDemographic {
  pub id: i64,
  pub data_type: String,
  pub source_id: i64,
  pub city_name: String,
  pub value: i64,
  pub source_url: Option<String>,
  #[serde(serialize_with = "eloquent::date_opt")]
  pub date: Option<Date>,
  pub note: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT STATUS
//   source:     app/Models/Population/PopulationDemographic.php (27 lines)
//   confidence: high
//   todos:      0
//   notes:      source_id and value are i64 on integer columns (models.md section 4); date and the timestamps print through support/eloquent.rs, so never cache this struct (foundation.md section 5); no factory in PHP. PHP callers select a column subset (PopulationAtlas.php:91, PopulationAtlasController.php:87, GovernorateDataService.php:524), so those units use a db::table row struct or load the full model with PERF(port); do not decode a subset into this struct.
//   review:     0 fixed, 0 rejected (earlier run: 1 fixed, 0 rejected)
