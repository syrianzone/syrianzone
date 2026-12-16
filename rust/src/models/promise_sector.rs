use laravel::db::Condition;
use laravel::model::{HasMany, model};
use laravel::time::Timestamp;
use serde::Serialize;

use crate::models::promise::Promise;
use crate::support::eloquent;

/// Editor-managed promise sector (electricity, housing, …).
#[model(table = "promise_sectors")]
pub struct PromiseSector {
  pub id: String,
  pub label: String,
  pub icon: Option<String>,
  #[default]
  pub order_column: i64,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: the filter is the SoftDeletes scope of `Promise`: a trashed promise is not in the list, as in PHP
  // (models.md section 7).
  #[has_many(foreign_key = "sector_id", filter = Promise::not_trashed())]
  pub promises: HasMany<Promise>,
}

/// The shape of `to_option()`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PromiseSectorOption {
  pub id: String,
  pub label: String,
  pub icon: Option<String>,
}

impl PromiseSector {
  pub fn scope_active() -> Condition {
    Self::is_active.eq(true)
  }

  pub fn to_option(&self) -> PromiseSectorOption {
    PromiseSectorOption {
      id: self.id.clone(),
      label: self.label.clone(),
      icon: self.icon.clone(),
    }
  }
}

// PORT STATUS
//   source:     app/Models/PromiseSector.php (39 lines)
//   confidence: high
//   todos:      0
//   notes:      String key that the caller gives (no hooks); promises reads promises.sector_id (Option<String>) with filter = Promise::not_trashed(); to_option returns PromiseSectorOption; the saved and deleted cache closures of AppServiceProvider are app.rs listeners (services.md section 6), not in this file.
//   review:     0 fixed, 0 rejected
