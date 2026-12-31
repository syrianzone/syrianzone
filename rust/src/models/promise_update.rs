use laravel::model::{BelongsTo, model};
use laravel::numeric::Decimal;
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde::Serialize;
use serde_json::Value;

use crate::models::promise::Promise;
use crate::support::eloquent;

/// One entry in a promise's public change log: a progress reading, a status
/// change, an official response, or an editor's note.
#[model(table = "promise_updates")]
pub struct PromiseUpdate {
  pub id: i64,
  pub promise_id: String,
  // TODO(port): unverified, a raw identifier model field: in `#[model]`, in `create!`, in the builder setter and in
  // serde. The macro unraws it to the column `type` (laravel-rust-model-macros-0.1.3/src/model.rs:1034, write.rs:174).
  // Prove it: create one, assert the stored column `type` and the JSON key `type` of the model and of `to_payload()`.
  pub r#type: String,
  pub happened_on: Date,
  pub body: Option<String>,
  pub status_from: Option<String>,
  pub status_to: Option<String>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub value: Option<Decimal>,
  pub source_url: Option<String>,
  pub archive_url: Option<String>,
  pub created_by: Option<i64>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: PHP hides a trashed parent here. The key is not `Option`, so a `not_trashed()` filter would fail the
  // load of an entry of a trashed promise (models.md section 7). A caller that needs it checks `promise.trashed()`.
  #[belongs_to]
  pub promise: BelongsTo<Promise>,
}

/// The shape of `to_payload()`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PromiseUpdatePayload {
  pub id: i64,
  pub r#type: String,
  pub happened_on: String,
  pub body: Option<String>,
  pub status_from: Option<String>,
  pub status_to: Option<String>,
  /// The `float` cast: a JSON number (`36` for 36.00), or `null`.
  pub value: Value,
  pub source_url: Option<String>,
  pub archive_url: Option<String>,
}

impl PromiseUpdate {
  pub const TYPES: &'static [&'static str] = &["progress", "status_change", "official_response", "note", "deadline_change"];

  /// Entry types that must cite a source.
  pub const SOURCED_TYPES: &'static [&'static str] = &["progress", "status_change", "official_response", "deadline_change"];

  pub fn to_payload(&self) -> PromiseUpdatePayload {
    PromiseUpdatePayload {
      id: self.id,
      r#type: self.r#type.clone(),
      // PORT NOTE: PHP `?->format('Y-m-d')`. The column is NOT NULL, so the value is always text.
      happened_on: self.happened_on.to_string(),
      body: self.body.clone(),
      status_from: self.status_from.clone(),
      status_to: self.status_to.clone(),
      value: eloquent::float_value(&self.value),
      source_url: self.source_url.clone(),
      archive_url: self.archive_url.clone(),
    }
  }
}

// PORT STATUS
//   source:     app/Models/PromiseUpdate.php (49 lines)
//   confidence: medium
//   todos:      1
//   notes:      gotcha 9: models/promise.rs has its own generated PromiseUpdate builder, so import this model as crate::models::promise_update::PromiseUpdate, never through promise; r#type is a raw field (no probe ran one: the TODO, as models/contribution.rs and crossing.rs); value is Option<Decimal> with eloquent::float_opt, and the payload prints it through eloquent::float_value; happened_on is a date:Y-m-d cast, plain Date; promise has no SoftDeletes filter (non-Option key).
//   review:     1 fixed, 0 rejected
