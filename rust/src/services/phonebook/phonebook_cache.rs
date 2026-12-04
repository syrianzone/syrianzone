//! The public phonebook feed's cache entries.
//!
//! The categories and the entries are read and invalidated together, so one
//! module holds both keys and one call drops them; no controller has to know the
//! other's key.
//!
//! PORT NOTE: the PHP class is final, has no constructor and no state, so it is a module of free functions
//! (DECISIONS.md, Structure). Every function reads or writes the cache, so each one is async and returns
//! `laravel::Result`. The PHP array shapes are the structs `Entry` and `PublicCategory`, with the fields in the PHP key
//! order.
//!
//! PORT NOTE: a cached value that does not decode as `Vec<Category>` or `Vec<Entry>` counts as a miss: `remember` runs
//! the query and overwrites the key (laravel-rust-cache cache/repository.rs:521, framework test
//! `remember_and_flexible_replace_a_value_cached_as_another_type`). PHP `Cache::remember` returned any non-null value.
//! The PHP tests only put `['stale']` and assert that `forget()` drops it, so no test reads one back.

use laravel::cache;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};

use crate::models::phonebook_category::PhonebookCategory;
use crate::models::phonebook_entry::PhonebookEntry;
use crate::support::arabic_search;
use crate::support::php;

pub const CATEGORIES_KEY: &str = "phonebook:db_categories_v1";

pub const ENTRIES_KEY: &str = "phonebook:db_entries_v2";

/// One item of `categories()`: the JSON of a `PhonebookCategory` model, key for key.
///
/// PORT NOTE: PHP cached the Eloquent collection. A model does not read back from the cache (foundation.md section 5,
/// models.md section 11 item 6), so the cache holds this plain struct with the model's field names. The timestamps are the
/// `toJSON()` text of the model, so the Inertia prop `categories` prints as PHP printed the collection.
/// The callers (`PhonebookController::index`, `SearchPhonebookTool`) get `Category` items, not models. The fields copy
/// the columns of models/phonebook_category.rs in their order: a new column goes in both, or the prop drops it. The
/// timestamps take the model's own path (`eloquent::timestamp_opt` calls `php::to_json`, support/eloquent.rs:93).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Category {
  pub id: String,
  pub label_ar: String,
  pub label_en: String,
  pub icon: Option<String>,
  pub order_column: i64,
  pub is_active: bool,
  pub created_at: Option<String>,
  pub updated_at: Option<String>,
}

impl From<&PhonebookCategory> for Category {
  fn from(category: &PhonebookCategory) -> Self {
    Self {
      id: category.id.clone(),
      label_ar: category.label_ar.clone(),
      label_en: category.label_en.clone(),
      icon: category.icon.clone(),
      order_column: category.order_column,
      is_active: category.is_active,
      created_at: category.created_at.as_ref().map(php::to_json),
      updated_at: category.updated_at.as_ref().map(php::to_json),
    }
  }
}

/// PHP `array{id: string, category_id: string, category_ar: string, category_en: string, name_ar: string, name_en:
/// string, number: string, is_whatsapp: bool, source_url: string}`.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Entry {
  pub id: String,
  pub category_id: String,
  pub category_ar: String,
  pub category_en: String,
  pub name_ar: String,
  pub name_en: String,
  pub number: String,
  pub is_whatsapp: bool,
  pub source_url: String,
}

/// PHP `array{id: string, label_ar: string, label_en: string, icon: ?string, order_column: int}`.
#[derive(Clone, Debug, Serialize)]
pub struct PublicCategory {
  pub id: String,
  pub label_ar: String,
  pub label_en: String,
  pub icon: Option<String>,
  pub order_column: i64,
}

/// PHP `@return Collection<int, PhonebookCategory>`, here the cached `Category` items.
pub async fn categories() -> laravel::Result<Vec<Category>> {
  cache::remember(CATEGORIES_KEY, 600.seconds(), async || {
    let categories = PhonebookCategory::query()
      .filter(PhonebookCategory::is_active.eq(true))
      .order_by(PhonebookCategory::order_column)
      .get()
      .await?;

    Ok::<_, laravel::Error>(categories.iter().map(Category::from).collect::<Vec<Category>>())
  })
  .await
}

pub async fn entries() -> laravel::Result<Vec<Entry>> {
  cache::remember(ENTRIES_KEY, 600.seconds(), async || {
    let entries = PhonebookEntry::query()
      .with(PhonebookEntry::category)
      .filter(PhonebookEntry::is_active.eq(true))
      .has_where(PhonebookEntry::category, PhonebookCategory::is_active.eq(true))
      .order_by(PhonebookEntry::order_column)
      .get()
      .await?;

    let mut items: Vec<Entry> = Vec::new();
    for item in &entries {
      items.push(Entry {
        id: item.id.clone(),
        category_id: item.category_id.clone(),
        // PORT NOTE: PHP read `$item->category?->label_ar ?? ''`. `has_where` keeps only entries with a category, and
        // the loaded `BelongsTo<PhonebookCategory>` is not an `Option`, so the null guard has nothing to guard.
        category_ar: item.category.label_ar.clone(),
        category_en: item.category.label_en.clone(),
        name_ar: item.name_ar.clone(),
        name_en: item.name_en.clone().unwrap_or_default(),
        number: item.number.clone(),
        is_whatsapp: item.is_whatsapp,
        source_url: item.source_url.clone().unwrap_or_default(),
      });
    }

    Ok::<_, laravel::Error>(items)
  })
  .await
}

/// The active entries in one category (blank for all) that match a query
/// across both names, the number and the category labels, folding Arabic
/// spelling variants. A blank query matches every entry.
pub async fn search(category_id: &str, query: &str) -> laravel::Result<Vec<Entry>> {
  let folded = arabic_search::fold(query);
  let mut matches = Vec::new();
  for item in entries().await? {
    if !category_id.is_empty() && item.category_id != category_id {
      continue;
    }
    if !folded.is_empty()
      && !arabic_search::fold(
        &[
          item.name_ar.as_str(),
          item.name_en.as_str(),
          item.number.as_str(),
          item.category_ar.as_str(),
          item.category_en.as_str(),
        ]
        .join(" "),
      )
      .contains(folded.as_str())
    {
      continue;
    }
    matches.push(item);
  }

  Ok(matches)
}

/// The active categories as the public API presents them.
pub async fn public_categories() -> laravel::Result<Vec<PublicCategory>> {
  let mut out = Vec::new();
  for cat in categories().await? {
    out.push(PublicCategory {
      id: cat.id,
      label_ar: cat.label_ar,
      label_en: cat.label_en,
      icon: cat.icon,
      order_column: cat.order_column,
    });
  }

  Ok(out)
}

pub async fn forget() -> laravel::Result<()> {
  cache::forget(CATEGORIES_KEY).await?;
  cache::forget(ENTRIES_KEY).await?;

  Ok(())
}

// PORT STATUS
//   source:     app/Services/Phonebook/PhonebookCache.php (119 lines)
//   confidence: high
//   todos:      0
//   notes:      module of async free functions returning laravel::Result; categories() caches and returns Vec<Category> (plain struct with the model's JSON keys, timestamps as php::to_json text) since a model cannot be cached; entries() and search() return Vec<Entry>, public_categories() Vec<PublicCategory>; search takes (&str, &str); forget drops both keys and ignores the bools; a cached value of another shape is a miss (PORT NOTE in the header); not in verified.md but compiled elsewhere: has_where on a #[belongs_to(foreign_key = ..)] BelongsTo is the framework test model_databases.rs:774 (has_where(Member::team, ..)), and the remember closure is the async || form of verified.md 14.2 with ? inside (docs/cache.md: "you may use ? inside it"), its output fixed by Ok::<_, laravel::Error>(..).
//   review:     2 fixed, 2 rejected
