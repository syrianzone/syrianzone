use laravel::cache;
use laravel::db::{Builder, Condition};
use laravel::model::model;
use laravel::time::Timestamp;
use serde_json::{Value, json};

use crate::models::concerns::has_unique_slug::HasUniqueSlug;
use crate::services::external_data::external_sheet_cache;
use crate::support::{eloquent, php};

#[model(table = "syrian_sites")]
pub struct SyrianSite {
  pub id: i64,
  pub slug: String,
  pub name: String,
  pub description: Option<String>,
  pub url: String,
  pub category: Option<String>,
  // PORT NOTE: a stored JSON `null` reads as `Some(Value::Null)`, where the PHP `array` cast gave null: only SQL NULL
  // is `None` (database db/neutral/row.rs:725). `tags_array` tests both. A writer sets `None`, never
  // `Some(Value::Null)`: PHP stored SQL NULL for a null array.
  // PORT NOTE: the model's own JSON prints `tags` through `eloquent::array`, which only fixes whole floats. A stored
  // empty JSON object prints as `{}`, and a stored object with the keys 0 to n-1 in order prints as an object, where
  // the `array` cast made both PHP arrays that printed as lists (`[]`, `["a"]`). `tags_array` and the two payloads
  // still give a list. A writer stores a list, and PHP never printed the model itself.
  #[serde(serialize_with = "eloquent::array")]
  pub tags: Option<Value>,
  pub icon_url: Option<String>,
  #[default]
  pub is_active: bool,
  #[default]
  pub sort_order: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT NOTE: `use HasUniqueSlug`. The trait cannot name the column, so the model gives the slug query.
impl HasUniqueSlug for SyrianSite {
  fn where_slug(slug: &str) -> Builder<Self> {
    Self::query().filter(Self::slug.eq(slug))
  }
}

impl SyrianSite {
  pub const CACHE_KEY: &'static str = "syrian_sites:public_v1";

  pub fn scope_active() -> Condition {
    Self::is_active.eq(true)
  }

  pub fn scope_ordered(query: Builder<Self>) -> Builder<Self> {
    query.order_by(Self::sort_order).order_by(Self::id)
  }

  pub async fn forget_public_cache() -> laravel::Result<()> {
    cache::forget(Self::CACHE_KEY).await?;
    cache::forget(external_sheet_cache::SITES).await?;

    Ok(())
  }

  /// Shape expected by `resources/js/Pages/Sites/types.ts` (`Website`).
  ///
  /// `{id: string, name: string, url: string, type: string, description: string, tags: list<string>, icon_url: string|null}`.
  pub fn to_frontend_row(&self) -> laravel::Result<Value> {
    // PORT NOTE: `strval` of a nested array was a warning that Laravel turned into an exception, which the `try` of
    // ExternalDataController::sites catches to fall back to the external sheet. It is an `Err` here too. The
    // validation rules store strings only.
    let mut tags: Vec<String> = Vec::new();
    for tag in self.tags_array() {
      if tag.is_array() || tag.is_object() {
        return Err(laravel::Error::msg("Array to string conversion"));
      }
      tags.push(php::value_to_string(tag));
    }

    Ok(json!({
      "id": self.slug,
      "name": self.name,
      "url": self.url,
      "type": self.category.clone().unwrap_or_default(),
      "description": self.description.clone().unwrap_or_default(),
      "tags": tags,
      "icon_url": self.icon_url,
    }))
  }

  pub fn to_public_payload(&self) -> Value {
    let tags: Vec<Value> = self.tags_array().into_iter().cloned().map(php::whole_floats_as_integers).collect();

    json!({
      "id": self.id,
      "slug": self.slug,
      "name": self.name,
      "description": self.description,
      "url": self.url,
      "category": self.category,
      "type": self.category,
      "tags": tags,
      "icon_url": self.icon_url,
      "sort_order": self.sort_order,
    })
  }

  /// PORT NOTE: no PHP source. `is_array($this->tags) ? array_values($this->tags) : []`, which both payloads share:
  /// the items of a list or the values of a map, and nothing for NULL, a JSON `null` or a scalar.
  fn tags_array(&self) -> Vec<&Value> {
    match &self.tags {
      Some(Value::Array(items)) => items.iter().collect(),
      Some(Value::Object(map)) => map.values().collect(),
      _ => Vec::new(),
    }
  }
}

// PORT STATUS
//   source:     app/Models/SyrianSite.php (89 lines)
//   confidence: high
//   todos:      0
//   notes:      modeled on models/crossing.rs, which compiled; tags is Option<serde_json::Value> with eloquent::array, while civic_rules SiteInput has tags as Option<Vec<String>>, so `fills = SyrianSite` there needs a conversion (serde_json::to_value) or the caller names the columns; (the TODO for it is at services/civic/civic_rules.rs:445, where the attribute goes); to_public_payload returns a Value; to_frontend_row returns laravel::Result<Value> and is an Err on a list or map tag, as the PHP strval warning was, so the caller (ExternalDataController::sites) keeps its fall back to the external sheet; the model's own JSON prints a stored {} or {"0":"a"} tags object as an object where PHP printed a list (PORT NOTE), tags_array and both payloads give a list; forget_public_cache is async and returns laravel::Result; scope_active is a Condition and scope_ordered takes a Builder, as Crossing; sort_order is i64 on an unsigned integer column; is_active and sort_order are #[default] (database defaults true and 0); tags_array is a private helper with no PHP source; no factory in PHP.
//   review:     3 fixed, 1 rejected
