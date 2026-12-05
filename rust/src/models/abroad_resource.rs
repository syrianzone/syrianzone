use laravel::db::{Builder, Condition};
use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;

use crate::models::abroad_country::AbroadCountry;
use crate::support::eloquent;

/// One resource in the Syrians-abroad directory: who runs it, what it is, the
/// languages it is in, and when and how its page was last checked. It never
/// carries a rule, a fee or a deadline; those stay on the resource's own page.
/// A resource without a country applies to Syrians in every country.
// PORT NOTE: the model's own JSON prints `languages`, `topics` and `channels` through `eloquent::array`, which only fixes whole floats. A stored
// empty JSON object prints as `{}`, and a stored object with the keys 0 to n-1 in order prints as an object. The
// `array` cast (`json_decode(.., true)`) made both PHP arrays, which PHP printed as lists (`[]`, `["a"]`). A
// writer stores a list, as PHP `json_encode` did for an empty or sequential array.
#[model(table = "abroad_resources")]
pub struct AbroadResource {
  pub id: i64,
  pub slug: String,
  pub abroad_country_id: Option<i64>,
  pub kind: String,
  pub name_ar: String,
  pub name_original: Option<String>,
  pub name_original_lang: Option<String>,
  pub publisher: Option<String>,
  pub url: String,
  #[serde(serialize_with = "eloquent::array")]
  pub languages: serde_json::Value,
  #[serde(serialize_with = "eloquent::array")]
  pub topics: serde_json::Value,
  pub description_ar: String,
  #[serde(serialize_with = "eloquent::array")]
  pub channels: Option<serde_json::Value>,
  pub internal_path: Option<String>,
  #[default]
  pub sensitive: bool,
  pub source_url: String,
  #[serde(serialize_with = "eloquent::date")]
  pub verified_at: Date,
  pub verified_via: String,
  pub link_status: Option<String>,
  pub link_http_status: Option<i64>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub link_checked_at: Option<Timestamp>,
  #[default]
  pub sort_order: i64,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "abroad_country_id")]
  pub country: BelongsTo<Option<AbroadCountry>>,
}

impl AbroadResource {
  pub fn scope_active() -> Condition {
    Self::is_active.eq(true)
  }

  pub fn scope_ordered(query: Builder<Self>) -> Builder<Self> {
    query.order_by(Self::sort_order).order_by(Self::id)
  }
}

// PORT STATUS
//   source:     app/Models/AbroadResource.php (68 lines)
//   confidence: high
//   todos:      0
//   notes:      same cycle as abroad_country.rs (both ways); country reads the nullable abroad_country_id, so BelongsTo<Option<AbroadCountry>>; languages, topics, channels are serde_json::Value on json columns (verified.md 11.2 column types, models.md section 4) and print through eloquent::array, so a stored empty object or one with the keys 0 to n-1 prints as an object where PHP printed a list (PORT NOTE); verified_at has the date cast (eloquent::date, which support/eloquent.rs implements for Date); scope_ordered takes a Builder as in abroad_country.rs (docs/models.md#scopes, not verified.md); link_http_status is i64 on an unsigned smallint.
//   review:     2 fixed, 2 rejected
