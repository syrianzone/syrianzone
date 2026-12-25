use laravel::db::Condition;
use laravel::model::{BelongsTo, Changes, Deleted, Draft, Faker, Hooks, IntoCreate, create, factory, model, update};
use laravel::time::civil::Date;
use laravel::time::{Dates, Timestamp};
use serde::Serialize;
use serde_json::{Value, json};

use crate::models::concerns::folds_search_columns;
use crate::models::official_entity::OfficialEntity;
use crate::support::{eloquent, php};

/// The JSON columns as GovAppService writes them:
///
/// - `links`: download and web links, keyed by channel (official, android, apple)
/// - `features`, `requirements`: a list of text, or null
/// - `faqs`: a list of `{q, a}`, or null
/// - `notice`: `{tone, title, body, expires_at}` (`expires_at` text or null), or null
/// - `images`: a list of text
// PORT NOTE: the column order is the MySQL order of the migrations: each `*_fold` column after the column it folds,
// then the guide fields `->after('description_ar')`, which puts them before `description_ar_fold`, and `notice`
// `->after('faqs')`.
#[model(hooks, table = "gov_apps")]
pub struct GovApp {
  pub id: String,
  pub name: String,
  pub name_ar: Option<String>,
  pub name_ar_fold: Option<String>,
  pub description: Option<String>,
  pub description_ar: Option<String>,
  pub official_entity_id: Option<String>,
  pub overview_ar: Option<String>,
  pub features: Option<Value>,
  pub requirements: Option<Value>,
  pub faqs: Option<Value>,
  pub notice: Option<Value>,
  #[serde(serialize_with = "eloquent::date_opt")]
  pub verified_at: Option<Date>,
  pub description_ar_fold: Option<String>,
  pub icon: Option<String>,
  pub images: Option<Value>,
  // PORT NOTE: the `AsJsonMap` cast. `eloquent::json_map` prints it as the cast's `serialize` did: `{}` for a stored
  // `[]`. The cast's `get` read a stored JSON scalar as null, and here it reads as itself (casts/as_json_map.rs).
  #[serde(serialize_with = "eloquent::json_map")]
  pub links: Option<Value>,
  #[default]
  pub order_column: i64,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub deleted_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "official_entity_id")]
  pub official_entity: BelongsTo<Option<OfficialEntity>>,
}

// PORT NOTE: `use FoldsSearchColumns`. The trait's `saving` closure is both hooks here, with the pairs of
// `search_fold::COLUMNS` for `gov_apps` (models/concerns/folds_search_columns.rs).
impl Hooks for GovApp {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    // TODO(port): CI has not compiled `folds_search_columns::creating` with a `Column<GovApp, Option<String>>` source
    // yet (its own TODO), and both source columns here are `Option<String>`. Prove it: create a GovApp with `name_ar`
    // and `description_ar` set, assert `name_ar_fold` and `description_ar_fold` are Some.
    folds_search_columns::creating(draft, Self::name_ar, Self::name_ar_fold);
    folds_search_columns::creating(draft, Self::description_ar, Self::description_ar_fold);

    Ok(())
  }

  // TODO(port): `updating` is not probed (verified.md section 18, "the other hooks"). The form is the framework's own
  // (db/model/lifecycle.rs:74 to 82).
  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.name_ar_fold = folds_search_columns::fold(&self.name_ar);
    self.description_ar_fold = folds_search_columns::fold(&self.description_ar);

    Ok(())
  }
}

/// The return of `active_notice()`: `tone` is `destructive`, `warning` or `info`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct ActiveNotice {
  pub tone: String,
  pub title: String,
  pub body: String,
  pub expires_at: Option<String>,
}

impl GovApp {
  // ***** SoftDeletes *****

  /// The SoftDeletes scope. PHP adds it to every query that has no `withTrashed()`.
  pub fn not_trashed() -> Condition {
    Self::deleted_at.is_null()
  }

  pub fn trashed(&self) -> bool {
    self.deleted_at.is_some()
  }

  /// `$app->delete()`. PHP writes `deleted_at` and `updated_at` with no `updating` or `updated`, then fires `deleted`.
  ///
  /// PORT NOTE: `quietly()` mutes `Updated` only. The `updating` hook still runs (db/model/update.rs:193 and 469), so
  /// this write also rewrites `name_ar_fold` and `description_ar_fold`, and repairs a stale fold. PHP `runSoftDelete`
  /// was a query update of `deleted_at` and `updated_at` with no `saving`. `restore()` matches PHP: its `save()` fired
  /// `saving` and folded too.
  ///
  /// TODO(port): unverified by a compile: `.quietly()` on `update!` (framework tests/queue_models.rs:129) and a
  /// `Deleted` dispatched by hand (models.md section 7).
  pub async fn trash(&mut self) -> laravel::Result<()> {
    update!(self { deleted_at: laravel::now() }).quietly().await?;
    laravel::event::dispatch(Deleted { model: self.clone() }).await
  }

  /// `$app->restore()`. `Updated` fires, as PHP fires `updated` and `saved`.
  pub async fn restore(&mut self) -> laravel::Result<()> {
    update!(self {
      deleted_at: None::<Timestamp>
    })
    .await
  }

  // ***** GovApp.php *****

  /// Whether this app has enough structured guide content to stand alone as an
  /// indexed SEO page rather than a thin directory card.
  pub fn has_rich_guide(&self) -> bool {
    self.overview_ar.as_deref().is_some_and(|overview_ar| !php::blank_str(overview_ar))
      && match &self.features {
        Some(Value::Array(features)) => features.len() >= 3,
        Some(Value::Object(features)) => features.len() >= 3,
        _ => false,
      }
  }

  /// Return the active public notice banner payload if present and unexpired.
  pub fn active_notice(&self) -> Option<ActiveNotice> {
    let notice = self.notice.as_ref().filter(|notice| notice.is_array() || notice.is_object())?;

    let title = notice.get("title").and_then(Value::as_str).map_or("", php::trim);
    let body = notice.get("body").and_then(Value::as_str).map_or("", php::trim);
    if title.is_empty() && body.is_empty() {
      return None;
    }

    let mut expires_at = notice.get("expires_at").and_then(Value::as_str).map_or("", php::trim);
    if !expires_at.is_empty() {
      // PORT NOTE: `Carbon::parse` also read words and loose shapes (`tomorrow`, `1 December 2026`).
      // `php::parse_date_in` refuses them, so such a stored text takes the `catch` branch here: the notice shows
      // with no expiry. The Rust `date` rule of GovAppRules lets only ISO dates in (foundation.md section 4).
      match php::parse_date_in(expires_at, "UTC").and_then(|at| Ok(at.end_of_day()?)) {
        Ok(end_of_day) => {
          if end_of_day.is_past() {
            return None;
          }
        }
        Err(_) => expires_at = "",
      }
    }

    let mut tone = notice.get("tone").and_then(Value::as_str).map_or("warning", php::trim);
    if !["destructive", "warning", "info"].contains(&tone) {
      tone = "warning";
    }

    Some(ActiveNotice {
      tone: tone.to_owned(),
      title: title.to_owned(),
      body: body.to_owned(),
      expires_at: (!expires_at.is_empty()).then(|| expires_at.to_owned()),
    })
  }
}

// ***** database/factories/GovAppFactory.php *****

#[factory(GovApp)]
pub struct GovAppFactory;

impl GovAppFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<GovApp> {
    create!(GovApp {
      // PORT NOTE: PHP `slug(2)` gave 2 or 3 words (variable count). `fake.slug()` takes no count and gives three.
      id: fake.unique().slug(),
      name: fake.words(2),
      name_ar: fake.words(2),
      // PORT NOTE: PHP `sentence(12)` asked for about twelve words. `fake.sentence()` takes no count (4 to 10).
      description: fake.sentence(),
      description_ar: fake.sentence(),
      icon: None::<String>,
      // `json!([])` stores `[]`, the text PHP stored for an empty array.
      images: json!([]),
      links: json!([]),
      // TODO(port): unverified faker forms: words(2) and number(1..=20_i64) (models.md section 9, not verified.md
      // 11.9).
      order_column: fake.number(1..=20_i64),
      is_active: true,
    })
  }

  pub fn inactive(self) -> Self {
    self.state(|gov_app, _| gov_app.is_active(false))
  }
}

// PORT STATUS
//   source:     app/Models/GovApp.php (123 lines), database/factories/GovAppFactory.php (32 lines)
//   confidence: medium
//   todos:      4
//   notes:      String key that the caller gives; SoftDeletes by hand (not_trashed, trashed, trash with update!(self ..).quietly() and a dispatched Deleted, restore), the forms of models/user.rs, with its TODO; trash() runs the updating hook and rewrites both folds, where PHP runSoftDelete did not (PORT NOTE); fold hooks for name_ar and description_ar through concerns::folds_search_columns, as models/official_entity.rs (creating with Option<String> sources is not compiled, updating is not probed); the JSON columns are Option<serde_json::Value>, links with eloquent::json_map, verified_at with eloquent::date_opt; active_notice returns ActiveNotice and parses expires_at with php::parse_date_in(.., "UTC") then end_of_day()? and Dates::is_past; the factory forms words(2) and number(1..=20_i64) are from models.md section 9, not verified.md (TODO), and icon: None::<String> in create! is the update! form of verified.md 11.4.
//   review:     3 fixed, 0 rejected
