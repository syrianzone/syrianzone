use laravel::cache;
use laravel::model::model;
use laravel::time::Timestamp;

use crate::support::eloquent;

#[model(table = "house_members_2026")]
pub struct HouseMember2026 {
  pub id: i64,
  pub name_ar: String,
  pub governorate_ar: Option<String>,
  pub district: Option<String>,
  pub town: Option<String>,
  pub gender: Option<String>,
  pub birth_year: Option<i64>,
  pub age: Option<i64>,
  pub selection_method: Option<String>,
  pub category: Option<String>,
  #[default]
  pub status: String,
  pub member_number: Option<String>,
  pub management_position: Option<String>,
  pub facebook_url: Option<String>,
  pub twitter_url: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

impl HouseMember2026 {
  /// The public roster payload. The model owns the rows, so it owns the key
  /// and the one way to drop it.
  pub const CACHE_KEY: &'static str = "house:members_2026_v1";

  pub async fn forget_roster_cache() -> laravel::Result<()> {
    cache::forget(Self::CACHE_KEY).await?;

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/HouseMember2026.php (29 lines)
//   confidence: high
//   todos:      0
//   notes:      forget_roster_cache is async and returns a Result; the saved and deleted closures of AppServiceProvider.php:86 are events.listen closures in app.rs (models.md section 8); status is an enum column kept as a String; the timestamps print through support/eloquent.rs, so never cache this struct.
//   review:     0 fixed, 0 rejected (earlier run: 0 fixed, 2 rejected)
