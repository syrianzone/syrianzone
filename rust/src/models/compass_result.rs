use laravel::model::{BelongsTo, model};
use laravel::numeric::Decimal;
use laravel::time::Timestamp;
use serde::Serialize;
use serde_json::{Value, json};

use crate::models::user::User;
use crate::support::{eloquent, json_map, php};

#[model(table = "compass_results")]
pub struct CompassResult {
  pub id: i64,
  #[serde(skip)]
  pub user_id: Option<i64>,
  pub version: String,
  pub share_id: Option<String>,
  #[serde(serialize_with = "eloquent::array")]
  pub answers: Value,
  #[serde(serialize_with = "eloquent::array")]
  pub scores: Value,
  #[serde(serialize_with = "eloquent::array")]
  pub align: Value,
  pub top_figure: Option<String>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub top_score: Option<Decimal>,
  pub spectrum: Option<String>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub consistency: Option<Decimal>,
  #[default]
  pub answered: i64,
  #[default]
  pub stats_consent: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user reads as `None`, as in PHP.
  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
}

/// The shape of `to_payload()`, keys in the PHP order.
#[derive(Clone, Debug, Serialize)]
pub struct CompassResultPayload {
  pub id: i64,
  pub version: String,
  pub scores: Value,
  pub align: Value,
  pub answers: Value,
  #[serde(rename = "topFigure")]
  pub top_figure: Option<String>,
  #[serde(rename = "topScore")]
  pub top_score: Value,
  pub spectrum: Option<String>,
  pub consistency: Value,
  pub answered: i64,
  #[serde(rename = "createdAt")]
  pub created_at: Option<String>,
  #[serde(rename = "statsConsent")]
  pub stats_consent: bool,
}

impl CompassResult {
  /// A saved run as the account's history and the result page read it.
  pub fn to_payload(&self) -> CompassResultPayload {
    CompassResultPayload {
      id: self.id,
      version: self.version.clone(),
      // Keyed maps (axis, bloc, question id): always JSON objects.
      scores: keyed_map(&self.scores),
      align: keyed_map(&self.align),
      answers: keyed_map(&self.answers),
      top_figure: self.top_figure.clone(),
      top_score: eloquent::float_value(&self.top_score),
      spectrum: self.spectrum.clone(),
      consistency: eloquent::float_value(&self.consistency),
      answered: self.answered,
      created_at: self.created_at.as_ref().map(php::to_iso8601_string),
      stats_consent: self.stats_consent,
    }
  }
}

/// `JsonMap::of($this->x ?? [])`. A stored JSON `null` decodes as `Value::Null`, the PHP null.
// PORT NOTE: PHP printed a float without a fraction as an integer when it encoded the payload (`1` for 1.0), so the
// map goes through `php::whole_floats_as_integers` here, where the model's own JSON uses `eloquent::array`.
fn keyed_map(value: &Value) -> Value {
  let map = match value {
    Value::Null => json!([]),
    other => other.clone(),
  };

  php::whole_floats_as_integers(json_map::of(map))
}

// PORT STATUS
//   source:     app/Models/CompassResult.php (65 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; user_id is hidden with #[serde(skip)]; top_score and consistency are nullable DECIMAL(5,4): Option<Decimal> with eloquent::float_opt, and eloquent::float_value in the payload; answers, scores and align are NOT NULL json: serde_json::Value with eloquent::array; answered and stats_consent have database defaults; to_payload returns the struct CompassResultPayload (camelCase keys by serde rename, PHP key order); createdAt is php::to_iso8601_string; the keyed maps print whole floats as integers (PORT NOTE); user reads the nullable user_id with filter = User::not_trashed() (models.md section 7, not verified.md); no factory in PHP.
//   review:     1 fixed, 0 rejected
