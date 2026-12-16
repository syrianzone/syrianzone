use laravel::model::{Draft, Hooks, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::support::eloquent;

#[model(hooks, table = "tierlist_social_posts")]
pub struct TierlistSocialPost {
  pub id: String,
  pub poll_id: String,
  pub group_key: Option<String>,
  pub transition_hash: String,
  pub before_hash: String,
  pub after_hash: String,
  pub before_snapshot: Value,
  pub after_snapshot: Value,
  pub text: String,
  #[default]
  pub status: String,
  #[default]
  pub attempts: i64,
  pub last_http_status: Option<i64>,
  pub last_error: Option<String>,
  pub x_post_id: Option<String>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub attempted_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub posted_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for TierlistSocialPost {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/TierlistSocialPost.php (39 lines)
//   confidence: high
//   todos:      0
//   notes:      HasUuids key hook (M1); poll_id is the String key of a HasUuids model, and PHP declares no relation; group_key sits after poll_id (2026_08_31_150000) and is nullable; before_snapshot and after_snapshot are NOT NULL json columns: Value without eloquent::array (TierlistLeaderboard::snapshot stores strings and integer ranks only); status ('pending') and attempts (0) have database defaults; last_http_status is an unsigned smallint read as i64; attempted_at and posted_at print through eloquent::datetime_opt, so never cache this struct; the firstOrCreate on transition_hash with wasRecentlyCreated of TierlistChangeDetector.php:130 is first_or_create(..).found_or_created() and was_created() (models.md section 6).
//   review:     0 fixed, 0 rejected (earlier run: 0 fixed, 1 rejected)
