use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::place::Place;
use crate::models::user::User;
use crate::support::eloquent;

#[model(table = "place_reports")]
pub struct PlaceReport {
  pub id: i64,
  pub place_id: i64,
  pub user_id: i64,
  pub reason: String,
  pub details: Option<String>,
  #[default]
  pub status: String,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub place: BelongsTo<Place>,
  // withTrashed: a reporter may soft-delete their account, the report stays reviewable
  #[belongs_to]
  pub user: BelongsTo<User>,
}

impl PlaceReport {
  pub const REASONS: &'static [&'static str] = &["spam", "wrong_info", "inappropriate", "duplicate", "other"];

  pub const STATUSES: &'static [&'static str] = &["open", "resolved", "dismissed"];
}

// PORT STATUS
//   source:     app/Models/PlaceReport.php (25 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; status has a database default; REASONS and STATUSES are &[&str] slices for Rule::one_of (DECISIONS, validation); user is a plain belongs_to (withTrashed); no factory in PHP.
//   review:     0 fixed, 0 rejected
