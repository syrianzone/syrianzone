use laravel::model::{BelongsTo, Draft, Hooks, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;

// TODO(port): calls crate::models::govt_official::GovtOfficial, not ported yet.
use crate::models::govt_official::GovtOfficial;
// TODO(port): calls crate::models::govt_tenure::GovtTenure, not ported yet.
use crate::models::govt_tenure::GovtTenure;
use crate::support::eloquent;

/// Sourced evidence (official CV card, appointment/dismissal decree, handover,
/// operational mention, video interview, or external source) backing a GovtOfficial
/// or a specific GovtTenure.
// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no GovtEvidenceLinkFactory.
#[model(hooks, table = "govt_evidence_links")]
pub struct GovtEvidenceLink {
  pub id: String,
  pub official_id: String,
  pub tenure_id: Option<String>,
  pub evidence_type: String,
  pub paperless_record_id: Option<i64>,
  pub paperless_channel_id: Option<String>,
  pub paperless_message_id: Option<i64>,
  pub chunk_type: Option<String>,
  pub source_title_ar: String,
  pub source_channel_ar: Option<String>,
  pub source_url: Option<String>,
  // The `date:Y-m-d` cast prints `2026-01-31`, as a plain `Date` does.
  pub published_date: Option<Date>,
  pub excerpt_ar: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "official_id")]
  pub official: BelongsTo<GovtOfficial>,
  #[belongs_to(foreign_key = "tenure_id")]
  pub tenure: BelongsTo<Option<GovtTenure>>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for GovtEvidenceLink {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/GovtEvidenceLink.php (51 lines)
//   confidence: high
//   todos:      2
//   notes:      HasUuids key hook (M1); paperless ids are i64 on unsigned bigint columns; published_date has the date:Y-m-d cast, so no helper; no factory in PHP.
//   review:     0 fixed, 0 rejected
