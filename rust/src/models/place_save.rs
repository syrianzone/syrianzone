use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::place::Place;
use crate::models::user::User;
use crate::support::eloquent;

// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no PlaceSaveFactory.
#[model(table = "place_saves")]
pub struct PlaceSave {
  pub id: i64,
  pub place_id: i64,
  pub user_id: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub place: BelongsTo<Place>,
  // PORT NOTE: PHP hides a trashed parent here. `user_id` is NOT NULL, so the relation takes no filter: with one, a
  // load fails on a trashed user (models.md section 7). A PHP null check on `$save->user` is `save.user.trashed()`.
  #[belongs_to]
  pub user: BelongsTo<User>,
}

// PORT STATUS
//   source:     app/Models/PlaceSave.php (16 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; user has no SoftDeletes filter because user_id is NOT NULL (PORT NOTE), so a caller that PHP wrote as a null check on the relation reads save.user.trashed(); no factory in PHP.
//   review:     0 fixed, 0 rejected
