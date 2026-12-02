use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;

// TODO(port): calls crate::models::contributor::Contributor, not ported yet.
use crate::models::contributor::Contributor;
use crate::support::eloquent;

#[model(table = "contributions")]
pub struct Contribution {
  pub id: i64,
  pub contributor_id: i64,
  pub repository: String,
  // TODO(port): no probe has a raw identifier field (models.md section 4). The macro unraws it to the column `type`
  // (laravel-rust-model-macros-0.1.3/src/model.rs:1034).
  pub r#type: String,
  pub url: Option<String>,
  pub description: Option<String>,
  // PHP has no cast on `date`, so it prints the stored text `2026-01-31`, as a plain `Date` does.
  pub date: Date,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub contributor: BelongsTo<Contributor>,
}

// PORT STATUS
//   source:     app/Models/Contribution.php (12 lines)
//   confidence: medium
//   todos:      2
//   notes:      the type column is the raw field r#type, which no probe ran (TODO); date is a Date with no helper; contributor reads contributor_id (i64).
//   review:     1 fixed, 0 rejected
