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
    self.record.is_some() && !self.is_hidden
  }

  /// draft (never published), published, or hidden (published, then unpublished).
  pub fn state(&self) -> &'static str {
    if self.record.is_none() {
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
//   confidence: high
//   todos:      1
//   notes:      record and draft are Option<serde_json::Value> with eloquent::array (a stored JSON null must decode as None for is_public and state, not probed); position and version are i64 on unsigned integer columns; state returns &'static str; draft_author and publisher read nullable keys with filter = User::not_trashed() (foreign_key plus filter not verified); no factory in PHP.
