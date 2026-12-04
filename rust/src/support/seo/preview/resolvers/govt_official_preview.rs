//! /govtcvs/{slug}: one published government official profile.

use std::collections::HashSet;
use std::sync::LazyLock;

use indexmap::IndexMap;
use laravel::model::Relation;
use regex::Regex;
use serde_json::{Map, Value, json};

use crate::models::govt_official::GovtOfficial;
use crate::models::govt_tenure::GovtTenure;
use crate::models::promise_speaker::PromiseSpeaker;
use crate::services::govt_cvs::govt_cv_vocabulary;
// TODO(port): `filter_validate_url` is a private fn of ministry_directory_service.rs, the only port of PHP
// `filter_var($url, FILTER_VALIDATE_URL)`. It must be `pub`, or move to `support::php`, before this file compiles.
use crate::services::ministries::ministry_directory_service::filter_validate_url;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::arabic;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

static OFFICIAL_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/govtcvs/([a-z0-9-]+)$#"));

static KEY: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^[a-z0-9-]+$/"));

// PORT NOTE: the PHP patterns of SPACES, DASHES and INSTITUTION_PREFIX have a plain `\s`. PCRE2 counts U+180E as a
// space and the `\s` of `regex` does not, so each `\s` is `[\s\x{180E}]` here, as in arabic.rs.
static SPACES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\s\x{180E}]+/u"));

static DASHES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\s\x{180E}]*[\x{2014}\x{2013}][\s\x{180E}]*/u"));

static FULL_STOP: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[.!؟]$/u"));

static INSTITUTION_PREFIX: LazyLock<Regex> =
  LazyLock::new(|| php::preg(r"/^(?:وزارة|رئاسة|الهيئة العامة ل(?:ل)?|الهيئة المركزية ل(?:ل)?|جهاز)[\s\x{180E}]+/u"));

/// Label, pill tone and glyph per office status from resources/data/govtcvs.json.
pub fn states() -> laravel::Result<IndexMap<String, [String; 3]>> {
  govt_cv_vocabulary::office_status_card_states()
}

pub fn card_type() -> &'static str {
  "govtcv"
}

pub fn fallback_card() -> &'static str {
  "govtcvs"
}

pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let Some(m) = OFFICIAL_PATH.captures(path).filter(|m| &m[1] != "movements") else {
    return Ok(None);
  };

  let slug = &m[1];
  let mut official = match seo_meta::remembered::<GovtOfficial>(request, "govtcv") {
    Some(official) => official,
    None => match find(slug).await? {
      Some(official) => official,
      None => return Ok(None),
    },
  };
  // PORT NOTE: PHP loaded lazily what a remembered official came without. Reading a relation that is not loaded
  // panics here, so the relations that this file and `resolved_portrait`, `resolved_socials` read are loaded now
  // (models.md, inertia.md section 6). `aliases` is not in the list: PHP read it only when it was loaded. No query
  // for a level that is loaded.
  // PERF(port): a remembered official can cost up to five queries here that PHP ran lazily, and only when
  // `resolvedPortrait()` or `resolvedSocials()` reached that relation.
  // TODO(port): `load_missing` on one model with a tuple that mixes relation functions and nested `Eager` values is
  // from the framework docs (model-relationships.md, "Loading into models you already have") and the IntoEager
  // impls (db/model/relation.rs:512 to 551), not from verified.md, which has `load` alone (11.6).
  official
    .load_missing((
      GovtOfficial::tenures.query(GovtOfficial::tenures_order).with(GovtTenure::institution),
      GovtOfficial::candidate,
      GovtOfficial::official_entity,
      GovtOfficial::promise_speaker.with((PromiseSpeaker::candidate, PromiseSpeaker::official_entity, PromiseSpeaker::house_member)),
      GovtOfficial::house_member,
    ))
    .await?;

  let display_name = php::trim(if php::truthy_str(&official.display_name_ar) {
    &official.display_name_ar
  } else {
    &official.full_name_ar
  })
  .to_owned();
  let primary_tenure = official
    .tenures
    .iter()
    .find(|tenure| tenure.status == "current")
    .or_else(|| official.tenures.first());
  let role_title = primary_tenure
    .filter(|tenure| !php::blank_str(&tenure.role_title_ar))
    .map(|tenure| php::trim(&tenure.role_title_ar).to_owned());
  let institution = primary_tenure.and_then(|tenure| tenure.institution.as_ref());
  let raw_institution = institution
    .map(|institution| institution.name_ar.as_str())
    .filter(|name_ar| php::truthy_str(name_ar))
    .or_else(|| {
      institution
        .map(|institution| institution.name.as_str())
        .filter(|name| php::truthy_str(name))
    })
    .or_else(|| primary_tenure.and_then(|tenure| tenure.institution_name_ar.as_deref()));
  let institution_name = raw_institution
    .filter(|raw_institution| !php::blank_str(raw_institution))
    .map(|raw_institution| php::trim(raw_institution).to_owned());

  let has_promises = official.promise_speaker_id.is_some();

  let page_title;
  let share_title;
  if let Some(role_title) = &role_title {
    let lead = format!("{display_name} ({role_title})");
    if has_promises {
      page_title = if lead.chars().count() > 42 {
        format!("{display_name}: {role_title}، السيرة الذاتية والوعود | مسؤولون سوريون")
      } else {
        format!("{lead}: السيرة الذاتية والمناصب والوعود | مسؤولون سوريون")
      };
      share_title = format!("{lead}: السيرة الذاتية والمناصب والوعود");
    } else {
      page_title = if lead.chars().count() > 42 {
        format!("{display_name}: {role_title} والسيرة الذاتية | مسؤولون سوريون")
      } else {
        format!("{lead}: السيرة الذاتية والمناصب الرسمية | مسؤولون سوريون")
      };
      share_title = format!("{lead}: السيرة الذاتية");
    }
  } else {
    page_title = if has_promises {
      format!("{display_name}: السيرة الذاتية والمناصب والوعود | مسؤولون سوريون")
    } else {
      format!("{display_name}: السيرة الذاتية والمناصب الرسمية | مسؤولون سوريون")
    };
    share_title = if has_promises {
      format!("{display_name}: السيرة الذاتية والمناصب والوعود")
    } else {
      format!("{display_name}: السيرة الذاتية")
    };
  }

  let description = build_description(&official, &display_name, role_title.as_deref(), institution_name.as_deref(), has_promises);

  Ok(Some(Preview {
    title: page_title,
    share_title: Some(share_title),
    description: description.clone(),
    canonical_path: format!("/govtcvs/{}", official.slug),
    image: describe(&official)?.url(),
    r#type: "profile".to_owned(),
    schema: "ProfilePage".to_owned(),
    parent: Some(("/govtcvs".to_owned(), "السير الذاتية للمسؤولين".to_owned())),
    published: official.published_at,
    modified: official.updated_at,
    main_entity: Some(person_entity(
      &official,
      &display_name,
      role_title.as_deref(),
      institution_name.as_deref(),
      &description,
    )),
    noindex: false,
    share_path: None,
    extra_graph: vec![],
    breadcrumb_label: None,
    parents: vec![],
  }))
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  if key.is_empty() || key == "movements" || !KEY.is_match(key) {
    return Ok(None);
  }

  let official = find(key).await?;

  official.as_ref().map(describe).transpose()
}

async fn find(slug: &str) -> laravel::Result<Option<GovtOfficial>> {
  // PORT NOTE: PHP loaded `promiseSpeaker` alone, and `resolvedPortrait()` and `resolvedSocials()` then loaded the
  // speaker's own relations lazily, only when their chain reached them. They are loaded here, because reading a
  // relation that is not loaded panics (the Needs: lists of models/govt_official.rs). The ordered relations take
  // their `*_order` function, as the PHP relation definitions did.
  // PERF(port): PHP loaded six relation paths here. The three relations of the speaker are extra eager loads.
  // TODO(port): a `with` tuple that mixes relation functions and nested `Eager` values, and `.query(..).with(..)` on
  // one relation, are not in verified.md (11.6 has each form alone). They are from the IntoEager impls and
  // `Eager::with`, db/model/relation.rs:403 and 512 to 551.
  GovtOfficial::query()
    .filter(GovtOfficial::scope_published())
    .filter(GovtOfficial::slug.eq(slug))
    .with((
      GovtOfficial::tenures.query(GovtOfficial::tenures_order).with(GovtTenure::institution),
      GovtOfficial::aliases.query(GovtOfficial::aliases_order),
      GovtOfficial::candidate,
      GovtOfficial::official_entity,
      GovtOfficial::promise_speaker.with((PromiseSpeaker::candidate, PromiseSpeaker::official_entity, PromiseSpeaker::house_member)),
      GovtOfficial::house_member,
    ))
    .first()
    .await
}

fn build_description(
  official: &GovtOfficial,
  display_name: &str,
  role_title: Option<&str>,
  institution_name: Option<&str>,
  has_promises: bool,
) -> String {
  let role_phrase = format_role_phrase(role_title, institution_name);
  let bio = php::preg_replace(&SPACES, official.bio_summary_ar.as_deref().unwrap_or(""), " ");
  let bio = php::preg_replace(&DASHES, php::trim(&bio), "، ");
  let bio = php::trim(&bio);
  let tail = if has_promises {
    "المناصب الرسمية والوعود والمسيرة المهنية والحسابات والمصادر الموثّقة."
  } else {
    "المناصب الرسمية والمسيرة المهنية والحسابات والمصادر الموثّقة."
  };
  let cv_lead = if has_promises {
    "السيرة الذاتية والمناصب والوعود"
  } else {
    "السيرة الذاتية"
  };

  if bio.is_empty() {
    let base = if has_promises {
      match &role_phrase {
        Some(role_phrase) => format!(
          "{display_name}، {role_phrase}: السيرة الذاتية والمناصب الرسمية والوعود والمسيرة المهنية والمراسيم والحسابات والمصادر الموثّقة في دليل المسؤولين السوريين."
        ),
        None => format!(
          "{display_name}: السيرة الذاتية والمناصب الرسمية والوعود والمسيرة المهنية والمراسيم والقرارات والحسابات والمصادر الموثّقة في دليل المسؤولين السوريين."
        ),
      }
    } else {
      match &role_phrase {
        Some(role_phrase) => format!(
          "{display_name}، {role_phrase}: السيرة الذاتية والمناصب الرسمية والمسيرة المهنية والمراسيم والحسابات والمصادر الموثّقة في دليل المسؤولين السوريين."
        ),
        None => format!(
          "{display_name}: السيرة الذاتية والمناصب الرسمية والمسيرة المهنية والمراسيم والقرارات والحسابات والمصادر الموثّقة في دليل المسؤولين السوريين."
        ),
      }
    };

    return arabic::excerpt(Some(&base), 158);
  }

  let bio_with_stop = if FULL_STOP.is_match(bio) { bio.to_owned() } else { format!("{bio}.") };
  let mentions_cv = bio.contains("السيرة الذاتية");
  let mentions_name = bio.contains(display_name);
  let mentions_role = role_title.is_some_and(|role_title| bio.contains(role_title));

  let mut candidate;
  if mentions_cv && (role_title.is_none() || mentions_role) {
    if has_promises && !bio.contains("الوعود") {
      candidate = if mentions_name {
        format!("المناصب والوعود: {bio_with_stop}")
      } else {
        format!("{display_name}، المناصب والوعود: {bio_with_stop}")
      };
    } else {
      candidate = if mentions_name {
        bio_with_stop
      } else {
        format!("{display_name}: {bio_with_stop}")
      };
    }
  } else if let Some(role_phrase) = role_phrase.as_deref().filter(|_| !mentions_role) {
    let lead = format!("{display_name}، {role_phrase}: {cv_lead}. ");
    candidate = format!("{lead}{bio_with_stop}");
  } else {
    let lead = if mentions_name {
      format!("{cv_lead}: ")
    } else {
      format!("{cv_lead}: {display_name}، ")
    };
    candidate = format!("{lead}{bio_with_stop}");
  }

  if candidate.chars().count() < 110 {
    candidate = format!("{candidate} {tail}");
  }

  if candidate.chars().count() < 110 {
    candidate.push_str(" ضمن دليل المسؤولين السوريين.");
  }

  arabic::excerpt(Some(&candidate), 158)
}

fn format_role_phrase(role_title: Option<&str>, institution_name: Option<&str>) -> Option<String> {
  let Some(role_title) = role_title else {
    return institution_name.map(str::to_owned);
  };

  let Some(institution_name) = institution_name else {
    return Some(role_title.to_owned());
  };

  let core = php::preg_replace(&INSTITUTION_PREFIX, institution_name, "");
  let core = php::trim(&core);
  if !core.is_empty() && core.chars().count() >= 4 && role_title.contains(core) {
    return Some(role_title.to_owned());
  }

  Some(format!("{role_title} في {institution_name}"))
}

/// Build the Schema.org `Person` node for `ProfilePage.mainEntity`.
fn person_entity(official: &GovtOfficial, display_name: &str, role_title: Option<&str>, institution_name: Option<&str>, description: &str) -> Value {
  let primary_name = php::trim(if php::truthy_str(&official.full_name_ar) {
    &official.full_name_ar
  } else {
    display_name
  });

  let mut alternate_candidates: Vec<String> = vec![];
  if !php::blank_str(&official.display_name_ar) {
    alternate_candidates.push(php::trim(&official.display_name_ar).to_owned());
  }
  if let Some(full_name_en) = official.full_name_en.as_deref().filter(|full_name_en| !php::blank_str(full_name_en)) {
    alternate_candidates.push(php::trim(full_name_en).to_owned());
  }
  if official.aliases.is_loaded() {
    for alias in official.aliases.iter().take(5) {
      if !php::blank_str(&alias.alias_ar) {
        alternate_candidates.push(php::trim(&alias.alias_ar).to_owned());
      }
    }
  }

  let alternate_names = array_unique(
    alternate_candidates
      .into_iter()
      .filter(|name| !name.is_empty() && name != primary_name)
      .collect(),
  );

  let mut same_as: Vec<String> = vec![];
  // PORT NOTE: `resolved_socials` gives an `IndexMap<String, String>`, so the PHP `is_string($url)` check has no
  // counterpart.
  for url in official.resolved_socials().values() {
    let trimmed = php::trim(url);
    if (trimmed.starts_with("https://") || trimmed.starts_with("http://")) && filter_validate_url(trimmed) {
      same_as.push(trimmed.to_owned());
    }
  }
  let same_as = array_unique(same_as);

  let mut entity = json!({
    "@type": "Person",
    "name": primary_name,
    "alternateName": (!alternate_names.is_empty()).then_some(&alternate_names),
    "jobTitle": role_title.filter(|role_title| !php::blank_str(role_title)),
    "worksFor": institution_name.filter(|institution_name| !php::blank_str(institution_name)).map(|institution_name| json!({
      "@type": "GovernmentOrganization",
      "name": institution_name,
    })),
    "description": (!description.is_empty()).then_some(description),
    "image": official.resolved_portrait(),
    "sameAs": (!same_as.is_empty()).then_some(&same_as),
  });
  if let Value::Object(entity) = &mut entity {
    entity.retain(|_, value| {
      !(value.is_null()
        || value.as_str().is_some_and(str::is_empty)
        || value.as_array().is_some_and(Vec::is_empty)
        || value.as_object().is_some_and(Map::is_empty))
    });
  }

  entity
}

/// Needs: tenures with institution, and the relations of `GovtOfficial::resolved_portrait`. `resolve` and `find`
/// load them.
fn describe(official: &GovtOfficial) -> laravel::Result<RecordCard> {
  let states = states()?;
  let [status_label, tone, glyph] = states
    .get(&official.office_status)
    .or_else(|| states.get("in_office"))
    .cloned()
    .unwrap_or_else(|| ["في المنصب", "primary", "BadgeCheck"].map(String::from));

  let tier_label = govt_cv_vocabulary::label("tiers", Some(official.highest_tier.as_str()))?;
  let completeness_label = govt_cv_vocabulary::label("cv_completeness", Some(official.cv_completeness.as_str()))?;

  let mut pills = vec![json!({ "label": status_label, "tone": tone, "glyph": glyph })];
  if let Some(tier_label) = tier_label.as_deref().filter(|tier_label| php::truthy_str(tier_label)) {
    pills.push(json!({ "label": tier_label }));
  }
  if let Some(completeness_label) = completeness_label
    .as_deref()
    .filter(|completeness_label| php::truthy_str(completeness_label))
  {
    pills.push(json!({ "label": completeness_label }));
  }

  let primary_tenure = official
    .tenures
    .iter()
    .find(|tenure| tenure.status == "current")
    .or_else(|| official.tenures.first());
  let institution = primary_tenure.and_then(|tenure| tenure.institution.as_ref());
  let institution = institution
    .map(|institution| institution.name_ar.as_str())
    .filter(|name_ar| php::truthy_str(name_ar))
    .or_else(|| {
      institution
        .map(|institution| institution.name.as_str())
        .filter(|name| php::truthy_str(name))
    })
    .or_else(|| primary_tenure.and_then(|tenure| tenure.institution_name_ar.as_deref()));
  // `array_filter` without a callback drops every falsy value, a "0" too.
  let role = [primary_tenure.map(|tenure| tenure.role_title_ar.as_str()), institution]
    .into_iter()
    .flatten()
    .filter(|part| php::truthy_str(part))
    .collect::<Vec<_>>()
    .join(" · ");

  let display_name = if php::truthy_str(&official.display_name_ar) {
    &official.display_name_ar
  } else {
    &official.full_name_ar
  };

  // The name is the title and the post its subtitle, beside the portrait;
  // without one the text takes the whole card.
  let portrait = official.resolved_portrait();
  let mut model = json!({
    "kind": "split",
    "url": describes_cards::address(&format!("/govtcvs/{}", official.slug)),
    "kicker": { "icon": "govtcvs", "label": "السير الذاتية للمسؤولين" },
    "pills": pills,
    "title": display_name,
    "subtitle": if php::truthy_str(&role) { Some(role) } else { tier_label },
    "art": portrait.filter(|portrait| php::truthy_str(portrait)).map(|portrait| json!({ "type": "portrait", "image": portrait })),
  });
  if let Value::Object(model) = &mut model {
    model.retain(|_, value| php::truthy(value));
  }

  Ok(RecordCard {
    r#type: card_type().to_owned(),
    key: official.slug.clone(),
    model,
    format: "png".to_owned(),
  })
}

/// PHP `array_values(array_unique($list))`: the first of each value stays.
fn array_unique(mut list: Vec<String>) -> Vec<String> {
  let mut seen = HashSet::new();
  list.retain(|item| seen.insert(item.clone()));

  list
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/GovtOfficialPreview.php (305 lines)
//   confidence: medium
//   todos:      3
//   notes:      module with the resolver and card source contract of inertia.md section 6, plus pub fn states(); seo_meta::remembered::<GovtOfficial>(request, "govtcv") and SeoRequest come from seo_meta.rs of the same wave; find loads the speaker's nested relations too, and resolve calls official.load_missing(..) for a remembered official, because resolved_portrait and resolved_socials panic on an unloaded relation where PHP lazy-loaded (PERF(port) at both; both eager forms carry a TODO: mixed tuple, .query(..).with(..), load_missing on one model with a 5-element tuple, so the compile round must check them); `use laravel::model::Relation` is needed: .query and .with of a relation function are methods of that trait (database/src/model/relation.rs:121 to 151), the form of place_preview.rs and promise_preview.rs; filter_validate_url is private in ministry_directory_service.rs and must become pub or move to support::php in the same compile round (TODO, E0603 until then); the three patterns with `\s` add U+180E to match PCRE2, as arabic.rs does; describe returns laravel::Result because the vocabulary readers do; the long dashes of the pattern are \x{2014}\x{2013}; the Schema.org node and the card model are json! maps filtered with Map::retain (serde_json)
//   review:     3 fixed, 1 rejected
