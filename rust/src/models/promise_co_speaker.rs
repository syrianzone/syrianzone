use laravel::model::{BelongsTo, model};

use crate::models::promise::Promise;
use crate::models::promise_speaker::PromiseSpeaker;

#[model(table = "promise_co_speakers")]
pub struct PromiseCoSpeaker {
  pub id: i64,
  pub promise_id: String,
  pub speaker_id: String,
  pub speaker_title: Option<String>,
  #[default]
  pub sort: i64,

  // PORT NOTE: PHP hides a trashed parent here. The key is not `Option`, so a `not_trashed()` filter would fail the
  // load of a row whose promise is trashed (models.md section 7). A caller that needs it checks `promise.trashed()`.
  #[belongs_to(foreign_key = "promise_id")]
  pub promise: BelongsTo<Promise>,
  #[belongs_to(foreign_key = "speaker_id")]
  pub speaker: BelongsTo<PromiseSpeaker>,
}

// PORT STATUS
//   source:     app/Models/PromiseCoSpeaker.php (34 lines)
//   confidence: high
//   todos:      0
//   notes:      $timestamps = false, so no timestamp fields; sort is an unsigned tiny integer read as i64 with a database default; promise has no SoftDeletes filter (non-Option key, models.md section 7); compiles with crate::models::promise and promise_speaker of the same wave.
//   review:     0 fixed, 0 rejected
