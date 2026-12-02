use laravel::model::{BelongsTo, Changes, Draft, Hooks, model};
use laravel::time::Timestamp;

use crate::models::concerns::folds_search_columns;
use crate::models::phonebook_category::PhonebookCategory;
use crate::support::eloquent;

// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no PhonebookEntryFactory.
// PORT NOTE: the column order is the MySQL order of the migrations: `name_ar_fold` after `name_ar`.
#[model(hooks, table = "phonebook_entries")]
pub struct PhonebookEntry {
  pub id: String,
  pub category_id: String,
  pub name_ar: String,
  pub name_ar_fold: Option<String>,
  pub name_en: Option<String>,
  pub number: String,
  #[default]
  pub is_whatsapp: bool,
  pub source_url: Option<String>,
  #[default]
  pub order_column: i64,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "category_id")]
  pub category: BelongsTo<PhonebookCategory>,
}

// PORT NOTE: `use FoldsSearchColumns`. The trait's `saving` closure is both hooks here, with the pairs of
// `search_fold::COLUMNS` for `phonebook_entries` (models/concerns/folds_search_columns.rs).
impl Hooks for PhonebookEntry {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    // TODO(port): CI has not compiled `folds_search_columns::creating` with a `Column<PhonebookEntry, Option<String>>`
    // yet (its own TODO). Prove it: create a PhonebookEntry through the model, assert `name_ar_fold` is Some.
    folds_search_columns::creating(draft, Self::name_ar, Self::name_ar_fold);

    Ok(())
  }

  // TODO(port): `updating` is not probed (verified.md section 18, "the other hooks"). The form is the framework's own
  // (db/model/lifecycle.rs:74 to 82).
  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.name_ar_fold = folds_search_columns::fold(&self.name_ar);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/PhonebookEntry.php (42 lines)
//   confidence: medium
//   todos:      2
//   notes:      String key that the caller gives; hooks fold name_ar through concerns::folds_search_columns (creating with Column<PhonebookEntry, Option<String>> is not compiled yet, updating is not probed and is not PHP saving: no hook on a clean update); category reads category_id; no factory in PHP; the timestamps print through support/eloquent.rs.
//   review:     2 fixed, 0 rejected
