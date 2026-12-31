//! /promises/{number}: one published promise.

use std::sync::LazyLock;

use indexmap::IndexMap;
use laravel::container::singleton;
use laravel::model::Relation;
use regex::Regex;
use serde_json::{Map, Value, json};

use crate::models::promise::Promise;
use crate::models::promise_speaker::PromiseSpeaker;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::preview::{arabic, describes_cards};
use crate::support::seo::seo_meta::{self, SeoRequest};

static PROMISE_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/promises/(\d{1,9})$#"));

/// PORT NOTE: a `#[singleton]` unit struct because a test swaps it (DECISIONS.md, Structure, and inertia.md section
/// 6). `states`, `card_type` and `fallback_card` were static in PHP and take no `self`.
#[singleton]
#[derive(Debug)]
pub struct PromisePreview;

impl PromisePreview {
  /// Label, pill tone and glyph per display state, from the shared promise
  /// vocabulary (resources/data/promises.json) that the page's own badges read
  /// too, so the card and the page cannot label a state differently.
  pub fn states() -> laravel::Result<IndexMap<String, [String; 3]>> {
    facts::promise_states()
  }

  pub fn card_type() -> &'static str {
    "promise"
  }

  pub fn fallback_card() -> &'static str {
    "promises"
  }

  pub async fn resolve(&self, request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
    let Some(m) = PROMISE_PATH.captures(path) else {
      return Ok(None);
    };

    let promise = match seo_meta::remembered::<Promise>(request, "promise") {
      Some(promise) => Some(promise),
      None => self.find(php::to_int(&m[1])).await?,
    };
    let Some(mut promise) = promise else {
      return Ok(None);
    };
    // PORT NOTE: PHP loaded lazily what a remembered promise came without. Reading a relation that is not loaded
    // panics here, so the relations of `find`, which this file and `PromiseSpeaker::resolved_image` read, are loaded
    // now (models.md, inertia.md section 6). No query for a level that is loaded, so a promise from `find` costs none.
    // TODO(port): `load_missing` on one model with a tuple that mixes relation functions and a nested `Eager` value is
    // from the framework docs and the IntoEager impls (db/model/relation.rs:512 to 551), the form of
    // govt_official_preview.rs, not from verified.md, which has `load` alone (11.6).
    promise
      .load_missing((
        Promise::speaker.with((PromiseSpeaker::candidate, PromiseSpeaker::official_entity)),
        Promise::institution,
        Promise::sector,
      ))
      .await?;

    // PORT NOTE: `speaker` is a required BelongsTo (`speaker_id` is NOT NULL), so PHP `?->` has no null case here.
    let speaker = &promise.speaker.name;
    // PORT NOTE: `number` is nullable in the schema. A published promise has one. PHP `(int) null` is 0 and
    // `(string) null` is "".
    let number = promise.number.map(|number| number.to_string()).unwrap_or_default();
    let r#override = facts::promise_search_override(promise.number.unwrap_or(0))?;

    let title = r#override
      .and_then(|r#override| r#override.get("title"))
      .filter(|title| !title.is_null())
      .map(php::value_to_string);
    let description = r#override
      .and_then(|r#override| r#override.get("description"))
      .filter(|description| !description.is_null())
      .map(php::value_to_string);

    Ok(Some(Preview {
      title: title.unwrap_or_else(|| format!("{} \u{2014} الوعد رقم {number} | عداد الوعود", promise.title)),
      share_title: Some(promise.title.clone()),
      description: description.unwrap_or_else(|| {
        let speaker_prefix = if php::truthy_str(speaker) {
          format!("{speaker}: ")
        } else {
          String::new()
        };
        let text = promise
          .summary
          .as_deref()
          .filter(|summary| php::truthy_str(summary))
          .unwrap_or(&promise.quote);

        arabic::excerpt(Some(&format!("{speaker_prefix}{text}")), 160)
      }),
      canonical_path: format!("/promises/{number}"),
      image: self.describe(&promise)?.url(),
      r#type: "article".to_owned(),
      schema: "Article".to_owned(),
      parent: Some(("/promises".to_owned(), "عداد الوعود".to_owned())),
      published: promise.published_at,
      modified: promise.updated_at,
      noindex: false,
      share_path: None,
      main_entity: None,
      extra_graph: vec![],
      breadcrumb_label: None,
      parents: vec![],
    }))
  }

  pub async fn card(&self, key: &str) -> laravel::Result<Option<RecordCard>> {
    let promise = if !key.is_empty() && key.bytes().all(|b| b.is_ascii_digit()) {
      self.find(php::to_int(key)).await?
    } else {
      None
    };

    match promise {
      None => Ok(None),
      Some(promise) => Ok(Some(self.describe(&promise)?)),
    }
  }

  async fn find(&self, number: i64) -> laravel::Result<Option<Promise>> {
    // TODO(port): a `with` tuple that mixes relation functions and a nested `Eager` value is not in verified.md (11.6
    // has each form alone). It is the form of govt_official_preview.rs, from the IntoEager impls and `Eager::with`,
    // db/model/relation.rs:403 and 512 to 551.
    Promise::query()
      .filter(Promise::not_trashed())
      .filter(Promise::scope_published())
      // TODO(port): `eq(i64)` on the `Option<i64>` column `number` is `ComparableTo<Option<T>> for T` (database
      // model/column.rs:638), not verified.md (11.5 compares columns that are not `Option`).
      .filter(Promise::number.eq(number))
      .with((
        Promise::speaker.with((PromiseSpeaker::candidate, PromiseSpeaker::official_entity)),
        Promise::institution,
        Promise::sector,
      ))
      .first()
      .await
  }

  /// Needs: speaker (with candidate, official_entity), institution, sector.
  fn describe(&self, promise: &Promise) -> laravel::Result<RecordCard> {
    // The state shown is the one the page shows today, so the card changes
    // (and gets a new address) the day a promise becomes overdue.
    // PORT NOTE: PHP destructured null when neither key exists, which gives null pills. They are "" here.
    let states = Self::states()?;
    let display_state = promise.display_state(None)?;
    let [mut label, tone, glyph] = states.get(&display_state).or_else(|| states.get("pending")).cloned().unwrap_or_default();
    if promise.was_kept_late() {
      label.push_str(" (متأخراً)");
    }

    // PORT NOTE: PHP `(string) null` is "" for a promise without a number.
    let number = promise.number.map(|number| number.to_string()).unwrap_or_default();

    let mut pills = vec![
      json!({ "label": label, "tone": tone, "glyph": glyph }),
      json!({ "label": format!("الوعد رقم {number}") }),
    ];
    if let Some(sector) = promise.sector.as_ref()
      && sector.id != "other"
    {
      pills.push(json!({ "label": sector.label }));
    }

    let mut model = json!({
      "kind": "split",
      "url": describes_cards::address(&format!("/promises/{number}")),
      "kicker": { "icon": "promises", "label": "عداد الوعود" },
      "pills": pills,
      "title": promise.title,
    });

    // PORT NOTE: PHP `if ($promise->speaker)`. The speaker is a required BelongsTo, so the block always runs.
    {
      let speaker = &promise.speaker;
      let institution = promise.institution.as_ref();
      let institution = institution
        .map(|institution| institution.name_ar.clone())
        .filter(|name_ar| php::truthy_str(name_ar))
        .or_else(|| institution.map(|institution| institution.name.clone()));
      let speaker_title = promise
        .speaker_title
        .clone()
        .filter(|speaker_title| php::truthy_str(speaker_title))
        .or_else(|| speaker.title.clone());
      let role = [speaker_title, institution]
        .into_iter()
        .flatten()
        .filter(|part| php::truthy_str(part))
        .collect::<Vec<_>>()
        .join(" · ");

      // PHP `array_filter` without a callback drops every falsy value, and an empty result prints `[]`.
      let mut person = Map::new();
      if php::truthy_str(&speaker.name) {
        person.insert("name".to_owned(), json!(speaker.name));
      }
      if php::truthy_str(&role) {
        person.insert("role".to_owned(), json!(role));
      }
      if let Some(image) = speaker.resolved_image().filter(|image| php::truthy_str(image)) {
        person.insert("image".to_owned(), json!(image));
      }
      model["person"] = if person.is_empty() { json!([]) } else { Value::Object(person) };
    }

    // An absolute date, never a countdown: chat apps keep a preview for
    // weeks, and a number of days would be wrong the next morning.
    if let Some(deadline) = promise.deadline()? {
      model["meta"] = json!({ "glyph": "Calendar", "label": "الموعد", "value": arabic::date(&deadline) });
    }

    Ok(RecordCard {
      r#type: Self::card_type().to_owned(),
      key: number,
      model,
      format: "png".to_owned(),
    })
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/PromisePreview.php (128 lines)
//   confidence: medium
//   todos:      3
//   notes:      #[singleton] unit struct (a test swaps it, DECISIONS.md); resolve and card take &self, states, card_type and fallback_card are associated fns; seo_meta::remembered::<Promise>(request, "promise") and SeoRequest come from seo_meta.rs of the same wave; resolve calls load_missing for the relations of find, because reading an unloaded relation panics where PHP lazy-loaded; find adds Promise::not_trashed() (the SoftDeletes scope) next to scope_published(); number is Option<i64> (PORT NOTE: (string) null is ""); speaker is a required BelongsTo, so the PHP ?-> and if ($promise->speaker) have no null case; display_state(None), deadline() and facts::promise_search_override return laravel::Result, so describe does; an empty person map prints json!([]) as PHP printed []; the em dash is \u{2014}; not from verified.md, each with a TODO at its call: load_missing and a mixed with tuple, Promise::number.eq(i64) on an Option column (ComparableTo<Option<T>> for T, database model/column.rs:638)
//   review:     1 fixed, 0 rejected
