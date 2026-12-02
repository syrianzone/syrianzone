use laravel::model::model;
use laravel::time::Timestamp;

use crate::support::eloquent;

// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no PhonebookCategoryFactory.
// TODO(port): PhonebookEntry is a wave 3 model (w3-models-root-1) and this file compiles in wave 1, where
// crate::models::phonebook_entry is not declared. So the relation `entries` is commented out below. Restore it when
// that module exists, with `HasMany` in the laravel::model import and `use crate::models::phonebook_entry::PhonebookEntry;`.
#[model(table = "phonebook_categories")]
pub struct PhonebookCategory {
  pub id: String,
  pub label_ar: String,
  pub label_en: String,
  pub icon: Option<String>,
  #[default]
  pub order_column: i64,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
  //
  // #[has_many(foreign_key = "category_id")]
  // pub entries: HasMany<PhonebookEntry>,
}

// PORT STATUS
//   source:     app/Models/PhonebookCategory.php (37 lines)
//   confidence: high
//   todos:      1
//   notes:      the relation entries (PhonebookEntry, category_id) is commented out until wave 3 declares crate::models::phonebook_entry (w3-models-root-1), restore it then; no factory in PHP; the timestamps print through support/eloquent.rs.
//   review:     1 fixed, 0 rejected
