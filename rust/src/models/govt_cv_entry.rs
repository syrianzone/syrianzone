use laravel::model::{BelongsTo, Draft, Hooks, model};
use laravel::time::Timestamp;

// TODO(port): calls crate::models::govt_official::GovtOfficial, not ported yet.
use crate::models::govt_official::GovtOfficial;
use crate::support::eloquent;

/// A structured CV entry (education, career history, military/revolutionary, civic/social,
/// certification, publication) for a GovtOfficial.
// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no GovtCvEntryFactory.
#[model(hooks, table = "govt_cv_entries")]
pub struct GovtCvEntry {
  pub id: String,
  pub official_id: String,
  pub section: String,
  pub title_ar: String,
  pub organization_ar: Option<String>,
  pub location_ar: Option<String>,
  pub start_year: Option<i64>,
  pub end_year: Option<i64>,
  #[default]
  pub is_ongoing: bool,
  pub details_ar: Option<String>,
  #[default]
  pub sort_order: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "official_id")]
  pub official: BelongsTo<GovtOfficial>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for GovtCvEntry {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/GovtCvEntry.php (44 lines)
//   confidence: high
//   todos:      1
//   notes:      HasUuids key hook (M1); start_year and end_year are i64 on smallint columns (models.md section 4); no factory in PHP.
//   review:     0 fixed, 0 rejected
