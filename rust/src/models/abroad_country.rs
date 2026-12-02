use laravel::db::{Builder, Condition};
use laravel::model::{HasMany, model};
use laravel::time::Timestamp;

// TODO(port): calls crate::models::abroad_resource::AbroadResource, not ported yet.
use crate::models::abroad_resource::AbroadResource;
use crate::support::eloquent;

/// A host country in the Syrians-abroad directory (/abroad/{slug}).
/// Reads go through `crate::services::abroad::abroad_directory`.
#[model(table = "abroad_countries")]
pub struct AbroadCountry {
  pub id: i64,
  pub slug: String,
  pub iso2: String,
  pub name_ar: String,
  pub name_en: String,
  #[default]
  pub sort_order: i64,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[has_many]
  pub resources: HasMany<AbroadResource>,
}

impl AbroadCountry {
  pub fn scope_active() -> Condition {
    Self::is_active.eq(true)
  }

  pub fn scope_ordered(query: Builder<Self>) -> Builder<Self> {
    query.order_by(Self::sort_order).order_by(Self::id)
  }
}

// PORT STATUS
//   source:     app/Models/AbroadCountry.php (43 lines)
//   confidence: high
//   todos:      1
//   notes:      resources reads abroad_resources.abroad_country_id (Option<i64>); scope_ordered takes a Builder (docs/models.md#scopes, not verified.md); timestamps print through support/eloquent.rs.
//   review:     0 fixed, 0 rejected
