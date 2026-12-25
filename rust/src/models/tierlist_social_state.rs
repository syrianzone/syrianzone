use laravel::model::{Draft, Hooks, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::support::eloquent;

#[model(hooks, table = "tierlist_social_states")]
pub struct TierlistSocialState {
  pub id: String,
  pub poll_id: String,
  #[default]
  pub group_key: String,
  pub observed_hash: String,
  pub observed_snapshot: Value,
  #[serde(serialize_with = "eloquent::datetime")]
  pub observed_at: Timestamp,
  pub published_hash: String,
  pub published_snapshot: Value,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub published_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for TierlistSocialState {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/TierlistSocialState.php (32 lines)
//   confidence: high
//   todos:      0
//   notes:      HasUuids key hook (M1); poll_id is the String key of a HasUuids model, and PHP declares no relation; group_key sits after poll_id with the database default '' (2026_08_31_150000), unique with poll_id; observed_snapshot and published_snapshot are NOT NULL json columns: Value without eloquent::array (strings and integer ranks only); observed_at is a NOT NULL timestamp: Timestamp with eloquent::datetime, published_at Option with datetime_opt, so never cache this struct.
//   review:     0 fixed, 0 rejected (earlier run: 0 fixed, 1 rejected)
