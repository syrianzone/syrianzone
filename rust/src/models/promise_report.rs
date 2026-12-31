use laravel::db::Condition;
use laravel::model::{BelongsTo, model};
use laravel::prelude::*;
use laravel::time::Timestamp;

use crate::models::promise::Promise;
use crate::models::user::User;
use crate::support::eloquent;

/// Public input on a published promise: new progress/evidence, or an error.
#[model(table = "promise_reports")]
pub struct PromiseReport {
  pub id: i64,
  pub promise_id: String,
  pub user_id: Option<i64>,
  pub kind: String,
  pub body: String,
  pub source_url: Option<String>,
  #[default]
  pub status: String,
  pub reviewed_by: Option<i64>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub reviewed_at: Option<Timestamp>,
  pub resolution_note: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: PHP hides a trashed parent here. The key is not `Option`, so a `not_trashed()` filter would fail the
  // load of a report on a trashed promise (models.md section 7). `scope_in_review_queue` filters by hand.
  #[belongs_to]
  pub promise: BelongsTo<Promise>,
  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user reads as `None`, as in PHP.
  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
}

impl PromiseReport {
  pub const KINDS: &'static [&'static str] = &["progress", "error"];

  pub const STATUSES: &'static [&'static str] = &["pending", "accepted", "dismissed"];

  /// Reports waiting in the review queue. A report on a deleted promise drops
  /// out: there is nothing left to act on.
  pub fn scope_in_review_queue() -> Condition {
    // `whereHas('promise')` ran the SoftDeletes scope of `Promise` inside the subquery.
    // TODO(port): unverified by a compile: `exists_where` on a `belongs_to`. The framework tests it on a `has_many`
    // (tests/model_relations.rs:1094) and `has_where` on a `belongs_to` (tests/model_lifecycle.rs:875). Prove it: a
    // pending report on a trashed promise is not in the queue, one on a live promise is.
    Self::status.eq("pending") & Self::promise.exists_where(Promise::not_trashed())
  }
}

// PORT STATUS
//   source:     app/Models/PromiseReport.php (45 lines)
//   confidence: medium
//   todos:      1
//   notes:      KINDS and STATUSES are &'static [&'static str]; scope_in_review_queue is a Condition with Relation::exists_where on the belongs_to promise (trait in laravel::prelude, models.md section 6, not verified.md: the TODO); user has filter = User::not_trashed(); promise has no filter (non-Option key); reviewed_at prints through eloquent::datetime_opt.
//   review:     1 fixed, 0 rejected
