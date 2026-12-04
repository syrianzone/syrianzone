use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::user::User;
use crate::support::eloquent;

// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no QuranBookmarkFactory.
#[model(table = "quran_bookmarks")]
pub struct QuranBookmark {
  pub id: i64,
  pub user_id: i64,
  pub surah: i64,
  pub ayah: i64,
  pub page: i64,
  pub juz: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: PHP hides a trashed parent here. `user_id` is NOT NULL, so the relation takes no filter: with one, a
  // load fails on a trashed user (models.md section 7). A PHP null check on `$bookmark->user` is
  // `bookmark.user.trashed()`.
  #[belongs_to]
  pub user: BelongsTo<User>,
}

// PORT STATUS
//   source:     app/Models/QuranBookmark.php (28 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; surah, ayah, page and juz are i64 on unsigned tiny and small integers (integer casts); user has no SoftDeletes filter because user_id is NOT NULL (PORT NOTE), the form of models/place_save.rs; no factory in PHP.
//   review:     0 fixed, 0 rejected
