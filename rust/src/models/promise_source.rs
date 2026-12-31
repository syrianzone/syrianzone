use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde::Serialize;

use crate::models::promise::Promise;
use crate::support::eloquent;

/// Where a promise was said or reported. One statement may have many.
///
/// The types are the record's: `resources/data/promises.json` holds them with
/// their Arabic labels, read through `facts::promise_source_types()`. This constant
/// is the validation mirror the importer and the MCP tools call;
/// `tests/Feature/PromiseVocabularyTest.php` fails when the two disagree.
#[model(table = "promise_sources")]
pub struct PromiseSource {
  pub id: i64,
  pub promise_id: String,
  pub url: String,
  pub outlet: Option<String>,
  // TODO(port): unverified, a raw identifier model field: in `#[model]`, in `create!` (`r#type: "news_article"` in
  // models/promise.rs), in the builder setter and in serde. The macro unraws it to the column `type`
  // (laravel-rust-model-macros-0.1.3/src/model.rs:1034, write.rs:174). Prove it: create one, assert the stored column
  // `type` and the JSON key `type` of the model and of `to_payload()`.
  pub r#type: String,
  pub published_date: Option<Date>,
  pub language: Option<String>,
  pub archive_url: Option<String>,
  pub screenshot_url: Option<String>,
  pub video_timestamp: Option<String>,
  #[default]
  pub is_primary: bool,
  #[default]
  pub sort: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: PHP hides a trashed parent here. The key is not `Option`, so a `not_trashed()` filter would fail the
  // load of a source of a trashed promise (models.md section 7). A caller that needs it checks `promise.trashed()`.
  #[belongs_to]
  pub promise: BelongsTo<Promise>,
}

/// The shape of `to_payload()`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PromiseSourcePayload {
  pub id: i64,
  pub url: String,
  pub outlet: Option<String>,
  pub r#type: String,
  pub published_date: Option<String>,
  pub language: Option<String>,
  pub archive_url: Option<String>,
  pub screenshot_url: Option<String>,
  pub video_timestamp: Option<String>,
  pub is_primary: bool,
}

impl PromiseSource {
  pub const TYPES: &'static [&'static str] = &[
    "x_post",
    "facebook_post",
    "telegram_post",
    "tv_interview",
    "press_conference",
    "official_statement",
    "news_article",
    "video",
  ];

  pub fn to_payload(&self) -> PromiseSourcePayload {
    PromiseSourcePayload {
      id: self.id,
      url: self.url.clone(),
      outlet: self.outlet.clone(),
      r#type: self.r#type.clone(),
      published_date: self.published_date.map(|published_date| published_date.to_string()),
      language: self.language.clone(),
      archive_url: self.archive_url.clone(),
      screenshot_url: self.screenshot_url.clone(),
      video_timestamp: self.video_timestamp.clone(),
      is_primary: self.is_primary,
    }
  }
}

// PORT STATUS
//   source:     app/Models/PromiseSource.php (55 lines)
//   confidence: medium
//   todos:      1
//   notes:      the type column is the raw field r#type (models.md section 4, no probe ran one: the TODO, as models/contribution.rs and crossing.rs); published_date is a date:Y-m-d cast, so a plain Option<Date>, and the payload prints it with Date's Display (Y-m-d); to_payload returns PromiseSourcePayload (camelCase keys, serde prints r#type as "type"); promise has no SoftDeletes filter (non-Option key).
//   review:     1 fixed, 0 rejected
