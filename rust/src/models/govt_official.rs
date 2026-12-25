use std::sync::LazyLock;

use indexmap::IndexMap;
use laravel::db::{self, Builder, Condition};
use laravel::model::{BelongsTo, Changes, Draft, HasMany, Hooks, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use regex::Regex;

use crate::models::candidate::Candidate;
use crate::models::concerns::folds_search_columns;
use crate::models::govt_cv_entry::GovtCvEntry;
use crate::models::govt_evidence_link::GovtEvidenceLink;
use crate::models::govt_official_alias::GovtOfficialAlias;
use crate::models::govt_tenure::GovtTenure;
use crate::models::house_member2026::HouseMember2026;
use crate::models::official_entity::OfficialEntity;
use crate::models::promise_speaker::PromiseSpeaker;
use crate::support::{eloquent, php};

/// A Syrian government official tracked in the Government CVs & Tenure Tracker
/// (`السير الذاتية للمسؤولين`) since 8 December 2024.
// PORT NOTE: `HasFactory` has no counterpart here: database/factories has no GovtOfficialFactory. The
// `GovtOfficialObserver` of AppServiceProvider is a listener file of its own (models.md section 8), not part of this one.
#[model(hooks, table = "govt_officials")]
pub struct GovtOfficial {
  pub id: String,
  pub slug: String,
  pub full_name_ar: String,
  pub display_name_ar: String,
  pub full_name_en: Option<String>,
  pub honorific_ar: Option<String>,
  pub full_name_ar_fold: Option<String>,
  pub display_name_ar_fold: Option<String>,
  pub bio_summary_ar: Option<String>,
  pub bio_summary_ar_fold: Option<String>,
  #[default]
  pub office_status: String,
  #[default]
  pub highest_tier: String,
  pub birth_year: Option<i64>,
  pub birth_place_ar: Option<String>,
  pub gender: Option<String>,
  // Languages the official speaks, in Arabic: a list of strings, or null.
  pub languages: Option<serde_json::Value>,
  pub portrait_url: Option<String>,
  #[default]
  pub cv_completeness: String,
  // The `date:Y-m-d` cast prints `2026-01-31`, as a plain `Date` does.
  pub first_seen_in_office_at: Option<Date>,
  pub last_seen_in_office_at: Option<Date>,
  pub candidate_id: Option<String>,
  pub promise_speaker_id: Option<String>,
  pub official_entity_id: Option<String>,
  pub house_member_id: Option<i64>,
  #[default]
  pub publish_status: String,
  #[default]
  pub verification_level: String,
  #[default]
  pub version: i64,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub published_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[has_many(foreign_key = "official_id")]
  pub aliases: HasMany<GovtOfficialAlias>,
  #[has_many(foreign_key = "official_id")]
  pub tenures: HasMany<GovtTenure>,
  #[has_many(foreign_key = "official_id", filter = GovtTenure::status.eq("current"))]
  pub current_tenures: HasMany<GovtTenure>,
  #[has_many(foreign_key = "official_id")]
  pub cv_entries: HasMany<GovtCvEntry>,
  #[has_many(foreign_key = "official_id")]
  pub evidence_links: HasMany<GovtEvidenceLink>,
  #[belongs_to(foreign_key = "candidate_id")]
  pub candidate: BelongsTo<Option<Candidate>>,
  #[belongs_to(foreign_key = "promise_speaker_id")]
  pub promise_speaker: BelongsTo<Option<PromiseSpeaker>>,
  #[belongs_to(foreign_key = "official_entity_id")]
  pub official_entity: BelongsTo<Option<OfficialEntity>>,
  #[belongs_to(foreign_key = "house_member_id")]
  pub house_member: BelongsTo<Option<HouseMember2026>>,
}

// PORT NOTE: `use HasUuids` and `use FoldsSearchColumns`, and the `saving` closure of `booted()`, which loops over
// the same three columns as the trait does for `govt_officials`. One hook: the key in `creating` (models.md, decision
// M1), the folds in `creating` and `updating` (models/concerns/folds_search_columns.rs).
// PORT NOTE: `updating` also runs on `update!(official { version += 1 })`, the port of `$official->increment('version')`
// (GovtOfficialEditor.php:196), and rewrites the three folds. PHP `increment` fires no `saving`. The `update` just
// before it wrote the same folds, so the write changes a fold only when it was stale.
impl Hooks for GovtOfficial {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);
    // TODO(port): CI has not compiled `folds_search_columns::creating` yet (its own TODO), and `bio_summary_ar` is an
    // `Option<String>` source: `Draft::get` and `Draft::set` on `Column<GovtOfficial, Option<String>>` are not in
    // verified.md. Prove it: create a GovtOfficial with `bio_summary_ar` set, assert the three `*_fold` columns are Some.
    folds_search_columns::creating(draft, Self::full_name_ar, Self::full_name_ar_fold);
    folds_search_columns::creating(draft, Self::display_name_ar, Self::display_name_ar_fold);
    folds_search_columns::creating(draft, Self::bio_summary_ar, Self::bio_summary_ar_fold);

    Ok(())
  }

  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.full_name_ar_fold = folds_search_columns::fold(&self.full_name_ar);
    self.display_name_ar_fold = folds_search_columns::fold(&self.display_name_ar);
    self.bio_summary_ar_fold = folds_search_columns::fold(&self.bio_summary_ar);

    Ok(())
  }
}

static X_HANDLE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"~(?:x|twitter)\.com/([A-Za-z0-9_]{1,15})~"));

impl GovtOfficial {
  pub fn scope_published() -> Condition {
    Self::publish_status.eq("published")
  }

  // PORT NOTE: a relation definition takes no order (models.md section 3). Every load and every query of `aliases`,
  // `tenures`, `current_tenures`, `cv_entries` and `evidence_links` applies its function:
  // `.with(GovtOfficial::tenures.query(GovtOfficial::tenures_order))`,
  // `official.tenures().scope(GovtOfficial::tenures_order)`.

  pub fn aliases_order(query: Builder<GovtOfficialAlias>) -> Builder<GovtOfficialAlias> {
    query.order_by(GovtOfficialAlias::id)
  }

  pub fn tenures_order(query: Builder<GovtTenure>) -> Builder<GovtTenure> {
    query
      .order_by(db::raw!("CASE WHEN status = 'current' THEN 0 ELSE 1 END"))
      .order_by(GovtTenure::started_at.desc())
      .order_by(GovtTenure::id)
  }

  pub fn current_tenures_order(query: Builder<GovtTenure>) -> Builder<GovtTenure> {
    query.order_by(GovtTenure::started_at.desc()).order_by(GovtTenure::id)
  }

  pub fn cv_entries_order(query: Builder<GovtCvEntry>) -> Builder<GovtCvEntry> {
    query
      .order_by(GovtCvEntry::sort_order)
      .order_by(GovtCvEntry::start_year.desc())
      .order_by(GovtCvEntry::id)
  }

  pub fn evidence_links_order(query: Builder<GovtEvidenceLink>) -> Builder<GovtEvidenceLink> {
    query.order_by(GovtEvidenceLink::published_date.desc()).order_by(GovtEvidenceLink::id)
  }

  /// Resolve the official's portrait URL:
  /// 1. Explicit `portrait_url` on this record
  /// 2. Linked `officialEntity->image` (guarded against `pf-safwat-raslan`'s broken
  ///    `pf-abdulkader-husrieh.webp` image pointer)
  /// 3. Linked `candidate->image_url`
  /// 4. Linked `promiseSpeaker->resolvedImage()`
  ///
  /// Needs: official_entity, candidate, promise_speaker, promise_speaker.{candidate, official_entity}.
  ///
  /// PHP loaded each one lazily, and only when the chain reached it. Here an unloaded one panics.
  pub fn resolved_portrait(&self) -> Option<String> {
    if self.portrait_url.as_deref().is_some_and(filled) {
      return self.portrait_url.clone();
    }

    let entity_image = self.official_entity.as_ref().and_then(|entity| entity.image.as_deref());
    if let Some(entity_image) = entity_image.filter(|image| filled(image)) {
      let is_mismatched_raslan_image =
        self.official_entity_id.as_deref() == Some("pf-safwat-raslan") && entity_image.contains("pf-abdulkader-husrieh");

      if !is_mismatched_raslan_image {
        return Some(entity_image.to_owned());
      }
    }

    let candidate_image = self.candidate.as_ref().and_then(|candidate| candidate.image_url.as_deref());
    if let Some(candidate_image) = candidate_image.filter(|image| filled(image)) {
      return Some(candidate_image.to_owned());
    }

    if let Some(promise_speaker) = self.promise_speaker.as_ref() {
      let speaker_img = promise_speaker.resolved_image();
      if let Some(speaker_img) = speaker_img.filter(|image| filled(image)) {
        let is_mismatched_raslan_image =
          self.official_entity_id.as_deref() == Some("pf-safwat-raslan") && speaker_img.contains("pf-abdulkader-husrieh");
        if !is_mismatched_raslan_image {
          return Some(speaker_img);
        }
      }
    }

    None
  }

  /// Resolve social media links and X handle from linked OfficialEntity, Candidate,
  /// PromiseSpeaker, and HouseMember2026 records.
  ///
  /// Needs: official_entity, house_member, candidate, promise_speaker, promise_speaker.{candidate, official_entity, house_member}.
  ///
  /// PHP loaded each one lazily, and only when the chain reached it. Here an unloaded one panics.
  pub fn resolved_socials(&self) -> IndexMap<String, String> {
    let mut socials: IndexMap<String, String> = IndexMap::new();

    // PHP `is_array` on the `AsJsonMap` value: a JSON object, or a list, whose indexes become the keys.
    let entity_socials = self.official_entity.as_ref().and_then(|entity| entity.socials.as_ref());
    let entries: Vec<(String, &serde_json::Value)> = match entity_socials {
      Some(serde_json::Value::Object(map)) => map.iter().map(|(platform, url)| (platform.clone(), url)).collect(),
      Some(serde_json::Value::Array(list)) => list.iter().enumerate().map(|(platform, url)| (platform.to_string(), url)).collect(),
      _ => Vec::new(),
    };
    for (platform, url) in entries {
      if let Some(url) = url.as_str().filter(|url| !php::trim(url).is_empty()) {
        socials.insert(platform, php::trim(url).to_owned());
      }
    }

    if let Some(house_member) = self.house_member.as_ref() {
      if let Some(twitter_url) = house_member.twitter_url.as_deref().filter(|url| filled(url))
        && empty(socials.get("twitter"))
      {
        socials.insert("twitter".to_owned(), php::trim(twitter_url).to_owned());
      }
      if let Some(facebook_url) = house_member.facebook_url.as_deref().filter(|url| filled(url))
        && empty(socials.get("facebook"))
      {
        socials.insert("facebook".to_owned(), php::trim(facebook_url).to_owned());
      }
    }

    let mut x_handle = truthy(self.candidate.as_ref().and_then(|candidate| candidate.x_handle.as_deref()))
      .map(str::to_owned)
      .or_else(|| self.promise_speaker.as_ref().and_then(PromiseSpeaker::resolved_x_handle));
    if truthy(x_handle.as_deref()).is_none()
      && !empty(socials.get("twitter"))
      && let Some(found) = socials.get("twitter").and_then(|twitter| X_HANDLE.captures(twitter))
    {
      x_handle = found.get(1).map(|handle| handle.as_str().to_owned());
    }

    if let Some(x_handle) = x_handle.as_deref().filter(|handle| filled(handle)) {
      let clean_handle = php::ltrim_chars(php::trim(x_handle), "@").to_owned();
      socials.insert("x_handle".to_owned(), clean_handle.clone());
      if empty(socials.get("twitter")) {
        socials.insert("twitter".to_owned(), format!("https://x.com/{clean_handle}"));
      }
    }

    socials
  }
}

/// Laravel `filled($string)`.
fn filled(value: &str) -> bool {
  !php::blank_str(value)
}

/// PHP `empty($socials[$key])`: a missing key, `""` and `"0"` are empty.
fn empty(value: Option<&String>) -> bool {
  !value.is_some_and(|value| php::truthy_str(value))
}

/// PHP `$a ?: $b` on text: `""` and `"0"` are false and fall through to the next value.
fn truthy(value: Option<&str>) -> Option<&str> {
  value.filter(|value| php::truthy_str(value))
}

// PORT STATUS
//   source:     app/Models/GovtOfficial.php (224 lines)
//   confidence: medium
//   todos:      1
//   notes:      HasUuids key hook (M1) and the three folds in one impl Hooks through concerns::folds_search_columns (creating with an Option<String> source, bio_summary_ar, is not compiled yet; updating is not probed and is not PHP saving: no hook on a clean update, a hook on update!(official { version += 1 }), PORT NOTE); languages is Option<serde_json::Value> (json, array cast); published_at uses eloquent::datetime_opt; five ordered relations get *_order functions, tenures_order with a bare db::raw! in order_by, not verified.md: it goes through impl From<Raw> for Order (db/builder/expr.rs:1954), the framework's tests/database_query_builder.rs:110 orders by db::raw!(..), and a has_many load is a one-table where-in query, so the bare `status` resolves as in PHP; current_tenures has filter = GovtTenure::status.eq("current"); resolved_portrait and resolved_socials read loaded relations (one-line Needs: lists with the speaker's nested relations, an unloaded one panics where PHP lazy-loaded), resolved_socials returns IndexMap<String, String>; uses let chains (edition 2024).
//   review:     4 fixed, 1 rejected
