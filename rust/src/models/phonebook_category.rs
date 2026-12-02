use laravel::model::{HasMany, model};
use laravel::time::Timestamp;

// TODO(port): calls crate::models::phonebook_entry::PhonebookEntry (category_id), not ported yet.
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
//   todos:      1
//   notes:      calls crate::models::phonebook_entry::PhonebookEntry (category_id), in the pilot set but not ported yet; no factory in PHP; the timestamps print through support/eloquent.rs.
//   review:     1 fixed, 0 rejected
