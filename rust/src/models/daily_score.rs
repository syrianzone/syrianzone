use laravel::model::model;
use laravel::time::Timestamp;

use crate::support::eloquent;

/// PORT NOTE: the table's key is (`poll_id`, `candidate_id`, `day`). A model needs one key field, so `#[key]` is on
/// `candidate_id` (models.md, decision M4). The key is not unique: use reads, `insert` and query writes only.
/// `create!` reads the new row back by this key on MySQL and can return another row.
#[model(table = "daily_scores")]
pub struct DailyScore {
  pub poll_id: String,
  #[key]
  pub candidate_id: String,
  #[serde(serialize_with = "eloquent::timestamp")]
  pub day: Timestamp,
  #[default]
  pub votes: i64,
  #[default]
  pub score: i64,
  // PORT NOTE: PHP has `$timestamps = false`: the column default (the database clock) fills `updated_at`, and PHP
  // kept an explicit value. Here a model write always stamps `laravel::now()` (model-macros model.rs:1561), which
  // follows `travel_to` and replaces an explicit value. Writers that need a given `updated_at` use `db::table`.
  #[default]
  #[serde(serialize_with = "eloquent::timestamp")]
  pub updated_at: Timestamp,
}

// PORT NOTE: `setKeysForSaveQuery` is not ported. It made `save()` find the row by all three key columns. The port
// never saves this model: a write is a query write that filters on `poll_id`, `candidate_id` and `day`.

// PORT STATUS
//   source:     app/Models/DailyScore.php (23 lines)
//   confidence: high
//   todos:      0
//   notes:      composite key, #[key] on candidate_id by decision M4 (no create! or model update!: models.md gotcha 8); day and updated_at are NOT NULL timestamps with the datetime cast; PHP tests call DailyScore::create, which the test port must write as an insert or ignore the returned model; a model write stamps updated_at with laravel::now(), also over an explicit value, where PHP left it to the column default or kept the value; the port never writes through the model.
//   review:     2 fixed, 1 rejected
