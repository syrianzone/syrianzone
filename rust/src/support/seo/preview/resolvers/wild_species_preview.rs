//! The wildlife guide: /wild/{slug}, one species, and /wild, whose fixed entry
//! in resources/data/seo.json gains the list of species as structured data.
//! Reads the same rows the pages get, through WildlifeData.

use std::sync::LazyLock;

use laravel::container::singleton;
use regex::Regex;
use serde_json::{Map, Value, json};

use crate::config::seo::Seo;
use crate::services::wildlife::wildlife_data;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

/// The guide's name in the breadcrumb, on the page and in structured data alike.
const SECTION: &str = "الحياة البرية";

/// Longest description a search snippet shows.
const DESCRIPTION_MAX: usize = 160;

/// Mirrors IUCN_LABELS in `Domain/wildlife/wildlife.ts`.
const IUCN: &[(&str, &str)] = &[
  ("EX", "منقرض"),
  ("EW", "منقرض في البرية"),
  ("CR", "مهدد بشدة بالانقراض"),
  ("EN", "مهدد بالانقراض"),
  ("VU", "معرّض للانقراض"),
  ("NT", "قريب من التهديد"),
  ("LC", "غير مهدد"),
  ("DD", "بيانات غير كافية"),
  ("NE", "غير مقيَّم"),
];

/// Mirrors STATUS_LABELS in `Domain/wildlife/wildlife.ts`.
const STATUS: &[(&str, &str)] = &[
  ("resident", "مقيم"),
  ("breeding-visitor", "زائر للتكاثر"),
  ("passage-migrant", "عابر في الهجرة"),
  ("winter-visitor", "زائر شتوي"),
  ("uncertain", "وجوده غير مؤكد"),
  ("possibly-extinct", "يُرجَّح انقراضه في سوريا"),
  ("extinct-in-syria", "منقرض في سوريا"),
];

static SPECIES_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/wild/([a-z0-9-]+)$#"));

// PORT NOTE: the two PHP patterns are `/[.،\s]+$/u` and `/[.،,\s]+$/u`. PCRE2 counts U+180E as a space and the `\s`
// of `regex` does not, so the class names it, as in preview/arabic.rs.
static TRAILING: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[.،\s\x{180E}]+$/u"));

static CUT_TRAILING: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[.،,\s\x{180E}]+$/u"));

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (inertia.md section 6). That
/// parameter is `WildlifeData`, which is a module of free functions here, so the struct holds nothing.
#[singleton]
#[derive(Debug)]
pub struct WildSpeciesPreview;

// PORT NOTE: `iucnLabels()` and `statusLabels()` are static in PHP and read only the constants, which stay at module
// level. They are free functions of the module, the path that services/wildlife/wildlife_rules.rs calls, and they
// return the pairs in the PHP order in place of the PHP `array<string, string>`.
pub fn iucn_labels() -> &'static [(&'static str, &'static str)] {
  IUCN
}

pub fn status_labels() -> &'static [(&'static str, &'static str)] {
  STATUS
}

impl WildSpeciesPreview {
  pub fn card_type() -> &'static str {
    "wild"
  }

  pub fn fallback_card() -> &'static str {
    "wild"
  }

  pub async fn resolve(&self, _request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
    if path == "/wild" {
      return self.hub().await;
    }

    let Some(slug) = SPECIES_PATH.captures(path).and_then(|m| m.get(1)).map(|group| group.as_str()) else {
      return Ok(None);
    };

    let Some(species) = wildlife_data::find(slug).await? else {
      return Ok(None);
    };

    let canonical_path = format!("/wild/{}", php::value_to_string(&species["slug"]));
    let status = label(STATUS, species.get("syriaStatus")).unwrap_or("");
    let iucn = label(IUCN, species.pointer("/iucn/category")).unwrap_or("");
    let base = {
      let config = laravel::config();
      let seo = config.section::<Seo>();

      seo.base_url.trim_end_matches('/').to_owned()
    };
    let scientific = php::value_to_string(&species["scientific"]);
    // PORT NOTE: `strtok($s, ' ')` is the first piece that is not empty, and `false` when there is none.
    let genus = scientific.split(' ').find(|part| !part.is_empty());
    let photo = self.photo_url(&species)?;

    // TODO(port): `new \DateTimeImmutable(..)` reads more texts than `php::parse_date` (`1 December 2026`, and `''`
    // as the current time), which is an `Err` for them. This holds only while every stored `lastReviewed` is the
    // `Y-m-d` date that `wildlife_rules` asks for on a write.
    let modified = match species.get("lastReviewed").filter(|last_reviewed| !last_reviewed.is_null()) {
      Some(last_reviewed) => Some(php::parse_date(&php::value_to_string(last_reviewed))?),
      None => None,
    };

    let mut alternate_name: Vec<Value> = vec![species["nameAr"].clone(), species.get("nameEn").cloned().unwrap_or(Value::Null)];
    alternate_name.extend(rows(species.get("altNamesAr")).into_iter().cloned());
    alternate_name.retain(php::truthy);

    let mut main_entity = Map::new();
    for (key, value) in [
      ("@type", json!("Taxon")),
      ("name", species["scientific"].clone()),
      ("alternateName", json!(alternate_name)),
      ("taxonRank", json!("species")),
      (
        "parentTaxon",
        match genus {
          Some(genus) => json!({ "@type": "Taxon", "name": genus, "taxonRank": "genus" }),
          None => Value::Null,
        },
      ),
      (
        "description",
        json!(php::trim(&format!(
          "{status}{}",
          if iucn.is_empty() {
            String::new()
          } else {
            format!(" \u{2014} التصنيف العالمي: {iucn}")
          }
        ))),
      ),
      ("url", json!(format!("{base}{canonical_path}"))),
      ("image", json!(photo)),
      // The Red List page is an assessment of the taxon, not the taxon itself.
      (
        "subjectOf",
        match species.pointer("/iucn/url").filter(|url| !url.is_null()) {
          Some(url) => json!({ "@type": "WebPage", "name": "IUCN Red List assessment", "url": url }),
          None => Value::Null,
        },
      ),
    ] {
      let empty = value.as_array().is_some_and(Vec::is_empty) || value.as_object().is_some_and(Map::is_empty);
      if !value.is_null() && value.as_str() != Some("") && !empty {
        main_entity.insert(key.to_owned(), value);
      }
    }

    let name_ar = php::value_to_string(&species["nameAr"]);

    Ok(Some(Preview {
      // The Arabic name is what people search for; the Latin one stays
      // in the heading and in the structured data.
      title: format!("{name_ar} في سوريا | {SECTION}"),
      share_title: Some(name_ar),
      description: self.description(&species),
      canonical_path,
      image: self.describe(&species)?.url(),
      r#type: "article".to_owned(),
      schema: "Article".to_owned(),
      parent: Some(("/wild".to_owned(), SECTION.to_owned())),
      modified,
      main_entity: Some(Value::Object(main_entity)),
      noindex: false,
      share_path: None,
      published: None,
      extra_graph: vec![],
      breadcrumb_label: None,
      parents: vec![],
    }))
  }

  /// /wild: its fixed page, with every species as an ItemList.
  async fn hub(&self) -> laravel::Result<Option<Preview>> {
    let Some(page) = seo_meta::fixed_page("/wild")? else {
      return Ok(None);
    };

    let base = {
      let config = laravel::config();
      let seo = config.section::<Seo>();

      seo.base_url.trim_end_matches('/').to_owned()
    };
    let mut items: Vec<Value> = vec![];
    for (index, species) in wildlife_data::all().await?.iter().enumerate() {
      items.push(json!({
        "@type": "ListItem",
        "position": index + 1,
        "name": species["nameAr"],
        "url": format!("{base}/wild/{}", php::value_to_string(&species["slug"])),
      }));
    }

    Ok(Some(Preview {
      title: page.title,
      description: page.description,
      canonical_path: page.canonical_path,
      image: page.image,
      r#type: page.r#type,
      noindex: page.noindex,
      schema: page.schema,
      parent: page.parent,
      share_title: page.share_title,
      published: page.published,
      modified: page.modified,
      main_entity: Some(json!({
        "@type": "ItemList",
        "numberOfItems": items.len(),
        "itemListElement": items,
      })),
      extra_graph: page.extra_graph,
      breadcrumb_label: page.breadcrumb_label,
      parents: page.parents,
      share_path: None,
    }))
  }

  pub async fn card(&self, key: &str) -> laravel::Result<Option<RecordCard>> {
    let species = wildlife_data::find(key).await?;

    match species {
      None => Ok(None),
      Some(species) => Ok(Some(self.describe(&species)?)),
    }
  }

  /// The summary, then (while there is room) the other name people know it
  /// by, its standing in Syria and its global category, cut on a word
  /// boundary to the length a search snippet shows.
  fn description(&self, species: &Value) -> String {
    // Trailing punctuation goes with a Unicode-aware pattern: rtrim() works
    // on bytes and would cut into an Arabic letter sharing a byte with «،».
    let mut text = php::preg_replace(&TRAILING, &php::value_to_string(&species["summaryAr"]), "");
    let extras: Vec<String> = [
      species
        .pointer("/altNamesAr/0")
        .filter(|name| !name.is_null())
        .map(|name| format!("يُعرف أيضاً باسم {}", php::value_to_string(name))),
      label(STATUS, species.get("syriaStatus")).map(|status| format!("الوضع في سوريا: {status}")),
      label(IUCN, species.pointer("/iucn/category")).map(|iucn| format!("التصنيف العالمي: {iucn}")),
    ]
    .into_iter()
    .flatten()
    .collect();
    for extra in &extras {
      if text.chars().count() + extra.chars().count() + 2 > DESCRIPTION_MAX {
        break;
      }
      text.push_str(". ");
      text.push_str(extra);
    }
    text.push('.');

    if text.chars().count() <= DESCRIPTION_MAX {
      return text;
    }

    let cut = php::mb_substr(&text, 0, Some(DESCRIPTION_MAX as i64 - 3));
    let space = php::mb_strrpos(&cut, " ");
    let length = match space {
      None => DESCRIPTION_MAX as i64 - 3,
      Some(space) => space as i64,
    };

    format!("{}…", php::preg_replace(&CUT_TRAILING, &php::mb_substr(&cut, 0, Some(length)), ""))
  }

  /// The species' photo on the site's own media store, once mirrored.
  fn photo_url(&self, species: &Value) -> laravel::Result<Option<String>> {
    let r2_key = species.pointer("/image/r2Key").and_then(Value::as_str);

    match r2_key.filter(|r2_key| !r2_key.is_empty()) {
      Some(r2_key) => Ok(Some(format!(
        "{}/{}",
        php::value_to_string(&facts::media()?["public_base"]).trim_end_matches('/'),
        r2_key.trim_start_matches('/')
      ))),
      None => Ok(None),
    }
  }

  fn describe(&self, species: &Value) -> laravel::Result<RecordCard> {
    // Commons is not an allowed card-image host, so only a photo already
    // mirrored to the site's own media store can be drawn on the card.
    let photo = self.photo_url(species)?;

    let mut pills: Vec<Value> = vec![json!({ "label": label(STATUS, species.get("syriaStatus")).unwrap_or(""), "glyph": "MapPin" })];
    let iucn = label(IUCN, species.pointer("/iucn/category"));
    if let Some(iucn) = iucn {
      pills.push(json!({ "label": format!("عالمياً: {iucn}"), "glyph": "Globe" }));
    }

    // PORT NOTE: PHP tested `$photo` for truth. A photo URL has a `/`, so it is never `""` or `"0"`.
    let mut model = json!({
      "kind": if photo.is_some() { "photo" } else { "split" },
      "url": describes_cards::address(&format!("/wild/{}", php::value_to_string(&species["slug"]))),
      "kicker": { "icon": "wild", "label": "الحياة البرية في سوريا" },
      "pills": pills,
      "title": species["nameAr"],
      "art": { "type": "icon", "icon": "wild" },
    });
    if let Some(photo) = &photo {
      model["photo"] = json!(photo);
    }

    Ok(RecordCard {
      r#type: Self::card_type().to_owned(),
      key: php::value_to_string(&species["slug"]),
      model,
      format: if photo.is_some() { "jpg" } else { "png" }.to_owned(),
    })
  }
}

// ***** PHP array idioms over a decoded record (no PHP source) *****

/// PHP `self::TABLE[$key] ?? null` for a key read from a record: `None` for a key that is missing, null, not a
/// string, or not in the table.
fn label(table: &[(&'static str, &'static str)], key: Option<&Value>) -> Option<&'static str> {
  let key = key.and_then(Value::as_str)?;

  table.iter().find(|(name, _)| *name == key).map(|(_, text)| *text)
}

/// What the PHP spread `...($value ?? [])` adds: the items of a list, or the values of a map.
fn rows(value: Option<&Value>) -> Vec<&Value> {
  match value {
    Some(Value::Array(items)) => items.iter().collect(),
    Some(Value::Object(map)) => map.values().collect(),
    _ => Vec::new(),
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/WildSpeciesPreview.php (254 lines)
//   confidence: medium
//   todos:      1
//   notes:      #[singleton] unit struct (inertia.md section 6): resolve and card take &self, card_type and fallback_card are associated functions, iucn_labels and status_labels are free functions of the module that return &'static [(&str, &str)] in the PHP order (wildlife_rules.rs calls them by that path; the MCP options tool must build its map from the pairs); SeoRequest and fixed_page come from seo_meta.rs (fixed_page is sync and returns laravel::Result<Option<Preview>>, seo_meta.rs:289); wildlife_data::find and all are free async fns over serde_json::Value records; describe and photo_url are sync and return laravel::Result (facts::media()); description is sync and returns a String; modified is php::parse_date of lastReviewed, a Timestamp in UTC, narrower than DateTimeImmutable (TODO); the array_filter of mainEntity is a loop over (key, value) pairs that skips null, "" and an empty list or map; the em dash of the Taxon description is \u{2014}; the two trailing patterns add U+180E to \s as arabic.rs does; label and rows are private helpers with no PHP source
//   review:     2 fixed, 0 rejected
