use laravel::model::{BelongsTo, Changes, Draft, Hooks, model};
use laravel::time::Timestamp;

use crate::models::concerns::folds_search_columns;
use crate::models::govt_official::GovtOfficial;
use crate::support::eloquent;

/// Alternate spelling, kunya, patronymic short form, or English name for a GovtOfficial.
// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no GovtOfficialAliasFactory.
#[model(hooks, table = "govt_official_aliases")]
pub struct GovtOfficialAlias {
  pub id: String,
  pub official_id: String,
  pub alias_ar: String,
  pub alias_ar_fold: Option<String>,
  #[default]
  pub alias_type: String,
  pub source_note: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "official_id")]
  pub official: BelongsTo<GovtOfficial>,
}

// PORT NOTE: `use HasUuids` and `use FoldsSearchColumns`, and the `saving` closure of `booted()`, which writes the
// same `alias_ar_fold` as the trait does. One hook: the key in `creating` (models.md, decision M1), the fold in
// `creating` and `updating` (models/concerns/folds_search_columns.rs).
impl Hooks for GovtOfficialAlias {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);
    // TODO(port): CI has not compiled `folds_search_columns::creating` yet (its own TODO): `Draft::set` on the
    // `Column<GovtOfficialAlias, Option<String>>` fold is not in verified.md. Prove it: create a GovtOfficialAlias,
    // assert `alias_ar_fold` is Some.
    folds_search_columns::creating(draft, Self::alias_ar, Self::alias_ar_fold);

    Ok(())
  }

  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.alias_ar_fold = folds_search_columns::fold(&self.alias_ar);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/GovtOfficialAlias.php (42 lines)
//   confidence: medium
//   todos:      1
//   notes:      HasUuids key hook (M1) and the alias_ar fold in one impl Hooks (booted() and FoldsSearchColumns write the same column) through concerns::folds_search_columns (creating is not compiled yet: Draft::set on the Option<String> fold; updating is not probed and is not PHP saving: no hook on a clean update, a hook on update!(m { x += 1 }), see that file); official reads official_id; no factory in PHP.
//   review:     1 fixed, 0 rejected
