use laravel::db::Condition;
use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::models::user::User;
use crate::support::eloquent;

#[model(table = "directory_suggestions")]
pub struct DirectorySuggestion {
  pub id: i64,
  pub module: String,
  pub kind: String,
  pub target_id: Option<String>,
  pub target_label: Option<String>,
  pub title: String,
  #[serde(serialize_with = "eloquent::array")]
  pub payload: Option<Value>,
  pub details: String,
  pub source_url: Option<String>,
  pub user_id: Option<i64>,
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

  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user or reviewer reads as `None`, as in PHP.
  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
  // TODO(port): `foreign_key` together with `filter` in one attribute is from models.md sections 5 and 7 and
  // models/wildlife_species.rs, not from verified.md.
  #[belongs_to(foreign_key = "reviewed_by", filter = User::not_trashed())]
  pub reviewer: BelongsTo<Option<User>>,
}

impl DirectorySuggestion {
  pub const MODULES: &'static [&'static str] = &["govtcvs", "syofficial", "govapps", "phonebook", "abroad", "sites"];

  pub const KINDS: &'static [&'static str] = &["add", "edit"];

  pub const STATUSES: &'static [&'static str] = &["pending", "accepted", "dismissed"];

  pub fn scope_for_module(module: &str) -> Condition {
    Self::module.eq(module)
  }

  pub fn scope_pending() -> Condition {
    Self::status.eq("pending")
  }
}

// PORT STATUS
//   source:     app/Models/DirectorySuggestion.php (57 lines)
//   confidence: high
//   todos:      1
//   notes:      i64 key; status has a database default; payload is Option<serde_json::Value> with eloquent::array; reviewed_at prints through eloquent::datetime_opt; MODULES, KINDS and STATUSES are &[&str] slices (Rule::one_of(DirectorySuggestion::MODULES.iter().copied())); scopes are Condition values (.filter(DirectorySuggestion::scope_for_module(module))); scope_for_module passes a borrowed &str to Column::eq, if eq wants an owned value write module.to_owned(); user and reviewer read nullable keys with filter = User::not_trashed() (foreign_key plus filter is not in verified.md); no factory in PHP.
