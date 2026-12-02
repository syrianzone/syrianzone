use laravel::model::{HasMany, model};
use laravel::time::Timestamp;

use crate::models::phonebook_entry::PhonebookEntry;
use crate::support::eloquent;

// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no PhonebookCategoryFactory.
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

  #[has_many(foreign_key = "category_id")]
  pub entries: HasMany<PhonebookEntry>,
}

// PORT STATUS
//   source:     app/Models/PhonebookCategory.php (37 lines)
//   confidence: high
//   todos:      0
//   notes:      the relation entries (PhonebookEntry, category_id) was restored in wave 3 (w3-models-root-2) with crate::models::phonebook_entry of the same cycle; no factory in PHP; the timestamps print through support/eloquent.rs.
//   review:     0 fixed, 0 rejected
