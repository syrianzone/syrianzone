use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::user::User;
use crate::support::eloquent;

/// One species of the wildlife guide. `record` is the published record (null
/// until first published), `draft` an edit awaiting `wildlife.publish`; both
/// have the shape of a species in resources/data/wildlife.json.
// PORT NOTE: `$guarded = ['id']` has no counterpart: `create!` and `update!` name each column (models.md section 4).
#[model(table = "wildlife_species")]
pub struct WildlifeSpecies {
  pub id: i64,
  pub slug: String,
  #[default]
  pub position: i64,
  // PORT NOTE: a stored JSON `null` reads as `Some(Value::Null)`, where the PHP `array` cast gave null: only SQL NULL
  // is `None` (database db/neutral/row.rs:725). `is_public` and `state` test both. A writer sets `None`, never
  // `Some(Value::Null)`: PHP stored SQL NULL for a null array.
  #[serde(serialize_with = "eloquent::array")]
  pub record: Option<serde_json::Value>,
  #[serde(serialize_with = "eloquent::array")]
  pub draft: Option<serde_json::Value>,
  #[default]
  pub is_hidden: bool,
  #[default]
  pub version: i64,
  pub draft_updated_by: Option<i64>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub draft_updated_at: Option<Timestamp>,
  pub published_by: Option<i64>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub published_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user reads as `None`, as in PHP
  // (models.md section 7).
  // TODO(port): `foreign_key` together with `filter` in one attribute is from models.md sections 5 and 7, not from
  // verified.md.
  #[belongs_to(foreign_key = "draft_updated_by", filter = User::not_trashed())]
  pub draft_author: BelongsTo<Option<User>>,
  #[belongs_to(foreign_key = "published_by", filter = User::not_trashed())]
  pub publisher: BelongsTo<Option<User>>,
}

impl WildlifeSpecies {
  /// Shown on the public pages: published and not hidden.
  pub fn is_public(&self) -> bool {
    self.record.as_ref().is_some_and(|record| !record.is_null()) && !self.is_hidden
  }

  /// draft (never published), published, or hidden (published, then unpublished).
  pub fn state(&self) -> &'static str {
    if self.record.as_ref().is_none_or(serde_json::Value::is_null) {
      "draft"
    } else if self.is_hidden {
      "hidden"
    } else {
      "published"
    }
  }
}

// PORT STATUS
//   source:     app/Models/WildlifeSpecies.php (65 lines)
//   confidence: medium
//   todos:      1
//   notes:      record and draft are Option<serde_json::Value> with eloquent::array; a stored JSON null decodes as Some(Value::Null) (database db/neutral/row.rs:725), so is_public and state treat it as null, as PHP did, and a writer must set None; position and version are i64 on unsigned integer columns, and #[default] reads the database default back after create! (verified.md 11.2), so version is 1; state returns &'static str; draft_author and publisher read nullable keys with filter = User::not_trashed() (foreign_key plus filter on a belongs_to is not in verified.md: probe a with() of publisher with a trashed user); no factory in PHP.
//   review:     4 fixed, 2 rejected
