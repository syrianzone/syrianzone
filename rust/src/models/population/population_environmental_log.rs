use laravel::model::model;
use laravel::time::Timestamp;
use serde_json::Value;

use crate::support::eloquent;

// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no PopulationEnvironmentalLogFactory.
#[model(table = "pop_environmental_log")]
pub struct PopulationEnvironmentalLog {
  pub id: i64,
  pub city_name: String,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: f64,
  #[serde(serialize_with = "eloquent::float")]
  pub lon: f64,
  pub population_ref: Option<i64>,
  // The six JSON columns hold Open-Meteo floats, and PHP printed `25` for 25.0.
  #[serde(serialize_with = "eloquent::array")]
  pub current_conditions: Value,
  #[serde(serialize_with = "eloquent::array")]
  pub forecast_summary: Value,
  #[serde(serialize_with = "eloquent::array")]
  pub climate_trends: Value,
  #[serde(serialize_with = "eloquent::array")]
  pub air_quality: Value,
  #[serde(serialize_with = "eloquent::array")]
  pub drought_risk: Value,
  #[serde(serialize_with = "eloquent::array")]
  pub historical_summary: Value,
  #[serde(serialize_with = "eloquent::datetime")]
  pub last_updated_at: Timestamp,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT STATUS
//   source:     app/Models/Population/PopulationEnvironmentalLog.php (40 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; lat and lon are FLOAT (float(53), DOUBLE on MySQL) columns: f64 with eloquent::float; their only writer is PopulationAtlasSeeder with short literals, which php::db_float leaves as they are (SyriaClimateService reads lat and lon and writes the json columns only); population_ref is Option<i64>; the six NOT NULL json columns are Value with eloquent::array; last_updated_at is a NOT NULL timestamp: Timestamp with eloquent::datetime, so never cache this struct; PopulationAtlas::buildEnvironment selects a column subset, so its port uses a db::table row struct or the full model with PERF(port); no factory in PHP.
//   review:     0 fixed, 0 rejected (earlier run: 0 fixed, 1 rejected)
