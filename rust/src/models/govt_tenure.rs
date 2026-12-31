use laravel::db::Builder;
use laravel::model::{BelongsTo, Changes, Draft, HasMany, Hooks, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;

use crate::models::concerns::folds_search_columns;
use crate::models::govt_evidence_link::GovtEvidenceLink;
use crate::models::govt_office_slot::GovtOfficeSlot;
use crate::models::govt_official::GovtOfficial;
use crate::models::official_entity::OfficialEntity;
use crate::support::eloquent;

/// A period of service in a government role held by a GovtOfficial.
// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no GovtTenureFactory. The
// `GovtTenureObserver` of AppServiceProvider is a listener file of its own (models.md section 8), not part of this one.
#[model(hooks, table = "govt_tenures")]
pub struct GovtTenure {
  pub id: String,
  pub official_id: String,
  pub office_slot_id: Option<String>,
  pub institution_id: Option<String>,
  pub institution_name_ar: Option<String>,
  pub role_title_ar: String,
  pub role_title_ar_fold: Option<String>,
  pub tier: String,
  #[default]
  pub government_phase: String,
  #[default]
  pub status: String,
  // The `date:Y-m-d` cast prints `2026-01-31`, as a plain `Date` does.
  pub started_at: Option<Date>,
  #[default]
  pub start_date_precision: String,
  pub start_decree_ref: Option<String>,
  pub ended_at: Option<Date>,
  pub end_date_precision: Option<String>,
  pub end_reason: Option<String>,
  pub end_decree_ref: Option<String>,
  pub first_operational_seen_at: Option<Date>,
  pub last_operational_seen_at: Option<Date>,
  #[default]
  pub operational_mentions_count: i64,
  #[default]
  pub is_acting: bool,
  pub notes_ar: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "official_id")]
  pub official: BelongsTo<GovtOfficial>,
  #[belongs_to(foreign_key = "office_slot_id")]
  pub office_slot: BelongsTo<Option<GovtOfficeSlot>>,
  #[belongs_to(foreign_key = "institution_id")]
  pub institution: BelongsTo<Option<OfficialEntity>>,
  #[has_many(foreign_key = "tenure_id")]
  pub evidence_links: HasMany<GovtEvidenceLink>,
}

// PORT NOTE: `use HasUuids` and `use FoldsSearchColumns`, and the `saving` closure of `booted()`, which writes the
// same `role_title_ar_fold` as the trait does. One hook: the key in `creating` (models.md, decision M1), the fold in
// `creating` and `updating` (models/concerns/folds_search_columns.rs).
impl Hooks for GovtTenure {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);
    // TODO(port): CI has not compiled `folds_search_columns::creating` yet (its own TODO): `Draft::set` on the
    // `Column<GovtTenure, Option<String>>` fold is not in verified.md. Prove it: create a GovtTenure, assert
    // `role_title_ar_fold` is Some.
    folds_search_columns::creating(draft, Self::role_title_ar, Self::role_title_ar_fold);

    Ok(())
  }

  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.role_title_ar_fold = folds_search_columns::fold(&self.role_title_ar);

    Ok(())
  }
}

impl GovtTenure {
  // PORT NOTE: a relation definition takes no order (models.md section 3). Every load and every query of
  // `evidence_links` applies this: `.with(GovtTenure::evidence_links.query(GovtTenure::evidence_links_order))`,
  // `tenure.evidence_links().scope(GovtTenure::evidence_links_order)`.
  pub fn evidence_links_order(query: Builder<GovtEvidenceLink>) -> Builder<GovtEvidenceLink> {
    query.order_by(GovtEvidenceLink::published_date.desc()).order_by(GovtEvidenceLink::id)
  }
}

// PORT STATUS
//   source:     app/Models/GovtTenure.php (85 lines)
//   confidence: medium
//   todos:      1
//   notes:      HasUuids key hook (M1) and the role_title_ar fold in one impl Hooks (booted() and FoldsSearchColumns write the same column) through concerns::folds_search_columns (creating is not compiled yet: Draft::set on the Option<String> fold; updating is not probed and is not PHP saving: no hook on a clean update, a hook on update!(m { x += 1 }), see that file); the four dates have the date:Y-m-d cast, so no helper; operational_mentions_count is i64 on an unsigned integer; office_slot and institution are BelongsTo<Option<..>> on nullable keys; evidence_links has_many by tenure_id (an Option<String> key on GovtEvidenceLink, the form of Node::children in the framework's tests/model_databases.rs:65 to 74, not verified.md) with evidence_links_order; the observer is not in this file; no factory in PHP.
//   review:     1 fixed, 0 rejected
