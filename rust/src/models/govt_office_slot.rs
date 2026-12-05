use laravel::db::Builder;
use laravel::model::{BelongsTo, Changes, Draft, HasMany, Hooks, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;

use crate::models::concerns::folds_search_columns;
use crate::models::govt_tenure::GovtTenure;
use crate::models::official_entity::OfficialEntity;
use crate::support::eloquent;

/// A government office slot (e.g. "وزير الطاقة", "محافظ دمشق") that can be held
/// by different officials over time, or merged/replaced into a successor slot.
// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no GovtOfficeSlotFactory.
#[model(hooks, table = "govt_office_slots")]
pub struct GovtOfficeSlot {
  pub id: String,
  pub slug: String,
  pub title_ar: String,
  pub title_ar_fold: Option<String>,
  pub institution_id: Option<String>,
  pub institution_name_ar: Option<String>,
  pub tier: String,
  #[default]
  pub is_single_seat: bool,
  #[default]
  pub status: String,
  // The `date:Y-m-d` cast prints `2026-01-31`, as a plain `Date` does.
  pub active_from: Option<Date>,
  pub ended_at: Option<Date>,
  pub lineage_note_ar: Option<String>,
  pub replaced_by_slot_id: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "institution_id")]
  pub institution: BelongsTo<Option<OfficialEntity>>,
  #[belongs_to(foreign_key = "replaced_by_slot_id")]
  pub replaced_by: BelongsTo<Option<GovtOfficeSlot>>,
  #[has_many(foreign_key = "office_slot_id")]
  pub tenures: HasMany<GovtTenure>,
}

// PORT NOTE: `use HasUuids` and `use FoldsSearchColumns`, and the `saving` closure of `booted()`, which writes the
// same `title_ar_fold` as the trait does. One hook: the key in `creating` (models.md, decision M1), the fold in
// `creating` and `updating` (models/concerns/folds_search_columns.rs).
impl Hooks for GovtOfficeSlot {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);
    // TODO(port): CI has not compiled `folds_search_columns::creating` yet (its own TODO): `Draft::set` on the
    // `Column<GovtOfficeSlot, Option<String>>` fold is not in verified.md. Prove it: create a GovtOfficeSlot, assert
    // `title_ar_fold` is Some.
    folds_search_columns::creating(draft, Self::title_ar, Self::title_ar_fold);

    Ok(())
  }

  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.title_ar_fold = folds_search_columns::fold(&self.title_ar);

    Ok(())
  }
}

impl GovtOfficeSlot {
  // PORT NOTE: a relation definition takes no order (models.md section 3). Every load and every query of `tenures`
  // applies this: `.with(GovtOfficeSlot::tenures.query(GovtOfficeSlot::tenures_order))`,
  // `slot.tenures().scope(GovtOfficeSlot::tenures_order)`.
  pub fn tenures_order(query: Builder<GovtTenure>) -> Builder<GovtTenure> {
    query.order_by(GovtTenure::started_at.desc()).order_by(GovtTenure::id.desc())
  }
}

// PORT STATUS
//   source:     app/Models/GovtOfficeSlot.php (69 lines)
//   confidence: medium
//   todos:      1
//   notes:      HasUuids key hook (M1) and the title_ar fold in one impl Hooks (booted() and FoldsSearchColumns write the same column) through concerns::folds_search_columns (creating is not compiled yet: Draft::set on the Option<String> fold; updating is not probed and is not PHP saving: no hook on a clean update, a hook on update!(m { x += 1 }), see that file); active_from and ended_at have the date:Y-m-d cast, so no helper; replaced_by is a self relation BelongsTo<Option<GovtOfficeSlot>>, and tenures has_many by office_slot_id (an Option<String> key on GovtTenure): neither is in verified.md, the framework's own tests compile both forms (Node in tests/model_databases.rs:65 to 74, Category in tests/model_relations.rs:96 to 104: a self BelongsTo<Option<_>> and a HasMany on a nullable key, through impl ForeignKey<K> for Option<K>, model/relation.rs:2316); tenures_order for the PHP orderByDesc pair; no factory in PHP.
//   review:     3 fixed, 0 rejected
