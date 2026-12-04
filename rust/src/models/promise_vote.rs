use laravel::model::model;
use laravel::time::Timestamp;

use crate::support::eloquent;

/// A "will it be kept?" vote. `voter_key` and `ip_hash` are HMACs and must
/// never be selected by a public read; only aggregates leave the server.
#[model(table = "promise_votes")]
pub struct PromiseVote {
  pub id: i64,
  pub promise_id: String,
  #[serde(skip)]
  pub voter_key: String,
  #[serde(skip)]
  pub ip_hash: Option<String>,
  pub believes: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT STATUS
//   source:     app/Models/PromiseVote.php (20 lines)
//   confidence: high
//   todos:      0
//   notes:      promise_id is the String key of a HasUuids model; voter_key and ip_hash are hidden with #[serde(skip)]; the timestamps print through support/eloquent.rs.
//   review:     0 fixed, 0 rejected (earlier run: 0 fixed, 2 rejected)
