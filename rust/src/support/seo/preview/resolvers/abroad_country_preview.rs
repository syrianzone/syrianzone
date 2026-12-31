//! The Syrians-abroad directory.
//!
//! - `/abroad`: its fixed page (resources/data/seo.json), with every host
//!   country as an `ItemList`.
//! - `/abroad/{country}`: a title and description that name the country's
//!   Syrian missions by city (what people search for: «السفارة السورية في
//!   برلين»), its resources as an `ItemList`, and a card of its own.
//!
//! Reads the same rows as the pages, through AbroadDirectory.

use std::sync::LazyLock;

use laravel::container::singleton;
use regex::Regex;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::services::abroad::abroad_directory::{self, Country, Resource};
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

static COUNTRY_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/abroad/([a-z0-9-]+)$#"));

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (inertia.md section 6). That
/// parameter is `AbroadDirectory`, which is a module of free functions here, so the struct holds nothing.
#[singleton]
#[derive(Debug)]
pub struct AbroadCountryPreview;

impl AbroadCountryPreview {
  /// The section's name in the breadcrumb, the document title and the card.
  pub const SECTION: &'static str = "دليل السوريين في الخارج";

  /// Longest description a search snippet shows.
  const DESCRIPTION_MAX: usize = 160;

  pub fn card_type() -> &'static str {
    "abroad"
  }

  pub fn fallback_card() -> &'static str {
    "abroad"
  }

  pub async fn resolve(&self, _request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
    if path == "/abroad" {
      return self.hub().await;
    }

    let Some(m) = COUNTRY_PATH.captures(path) else {
      return Ok(None);
    };

    let Some(country) = abroad_directory::country(&m[1]).await? else {
      return Ok(None);
    };

    let resources = abroad_directory::resources(Some(country.slug.as_str())).await?;
    let missions: Vec<Resource> = resources.iter().filter(|r| r.kind == "mission").cloned().collect();
    let card = self.describe(&country, &missions).await?;

    Ok(Some(Preview {
      title: format!("السوريون في {}: {} | {}", country.name_ar, self.title_focus(&missions), Self::SECTION),
      share_title: Some(format!("السوريون في {}", country.name_ar)),
      description: self.description(&country.name_ar, &missions),
      canonical_path: format!("/abroad/{}", country.slug),
      image: card.url(),
      schema: "CollectionPage".to_owned(),
      parent: Some(("/abroad".to_owned(), Self::SECTION.to_owned())),
      main_entity: Some(json!({
        "@type": "ItemList",
        "name": format!("مصادر للسوريين في {}", country.name_ar),
        "numberOfItems": resources.len(),
        "itemListElement": resources
          .iter()
          .enumerate()
          .map(|(i, r)| json!({
            "@type": "ListItem",
            "position": i + 1,
            "name": r.name_ar,
            "url": r.url,
          }))
          .collect::<Vec<Value>>(),
      })),
      r#type: "website".to_owned(),
      noindex: false,
      share_path: None,
      published: None,
      modified: None,
      extra_graph: vec![],
      breadcrumb_label: None,
      parents: vec![],
    }))
  }

  pub async fn card(&self, key: &str) -> laravel::Result<Option<RecordCard>> {
    let Some(country) = abroad_directory::country(key).await? else {
      return Ok(None);
    };

    let missions: Vec<Resource> = abroad_directory::resources(Some(key))
      .await?
      .into_iter()
      .filter(|r| r.kind == "mission")
      .collect();

    Ok(Some(self.describe(&country, &missions).await?))
  }

  /// /abroad: its fixed page, with every host country as an ItemList.
  async fn hub(&self) -> laravel::Result<Option<Preview>> {
    let Some(page) = seo_meta::fixed_page("/abroad")? else {
      return Ok(None);
    };

    let base = {
      let config = laravel::config();
      let seo = config.section::<Seo>();

      seo.base_url.trim_end_matches('/').to_owned()
    };
    let mut items: Vec<Value> = vec![];
    for (index, country) in abroad_directory::countries().await?.iter().enumerate() {
      items.push(json!({
        "@type": "ListItem",
        "position": index + 1,
        "name": format!("السوريون في {}", country.name_ar),
        "url": format!("{base}/abroad/{}", country.slug),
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

  /// What the title leads with after the country: the kind of Syrian mission
  /// there, or the other bodies when the ministry lists none.
  fn title_focus(&self, missions: &[Resource]) -> &'static str {
    let (embassies, consulates) = self.mission_cities(missions);

    if !embassies.is_empty() {
      return "السفارة السورية والجهات الرسمية";
    }
    if consulates.len() == 1 {
      return "القنصلية السورية والجهات الرسمية";
    }
    if !consulates.is_empty() {
      return "القنصليات السورية والجهات الرسمية";
    }

    "الجهات الرسمية ومنظمات المساعدة"
  }

  /// «روابط للسوريين في ألمانيا: السفارة السورية في برلين والقنصلية في بون،
  /// والجهات الرسمية، ...», shortened from the end while it is too long.
  fn description(&self, country_name: &str, missions: &[Resource]) -> String {
    // `array_filter` drops the phrase when there is none. The other parts are never empty.
    let mut parts: Vec<String> = [
      self.mission_phrase(missions),
      Some("والجهات الرسمية".to_owned()),
      Some("ومكاتب الأمم المتحدة".to_owned()),
      Some("ومنظمات المساعدة القانونية".to_owned()),
    ]
    .into_iter()
    .flatten()
    .collect();
    if parts[0] == "والجهات الرسمية" {
      parts[0] = "الجهات الرسمية".to_owned();
    }

    let lead = format!("روابط للسوريين في {country_name}: ");
    let mut tail = "، مع تاريخ آخر تحقق من كل رابط.";

    loop {
      let text = format!("{lead}{}{tail}", parts.join("، "));
      if text.chars().count() <= Self::DESCRIPTION_MAX {
        return text;
      }
      if tail != "." {
        tail = ".";

        continue;
      }
      if parts.len() <= 1 {
        return format!("{}…", php::mb_substr(&text, 0, Some(Self::DESCRIPTION_MAX as i64 - 1)));
      }
      parts.pop();
    }
  }

  /// «السفارة السورية في برلين والقنصلية في بون», «القنصليتان السوريتان في
  /// إسطنبول وغازي عنتاب», or null when the ministry lists no mission.
  fn mission_phrase(&self, missions: &[Resource]) -> Option<String> {
    let (embassies, consulates) = self.mission_cities(missions);

    if !embassies.is_empty() {
      let phrase = format!("السفارة السورية في {}", embassies.join(" و"));

      return Some(if consulates.is_empty() {
        phrase
      } else {
        format!("{phrase} والقنصلية في {}", consulates.join(" و"))
      });
    }

    match consulates.len() {
      0 => None,
      1 => Some(format!("القنصلية السورية في {}", consulates[0])),
      2 => Some(format!("القنصليتان السوريتان في {} و{}", consulates[0], consulates[1])),
      _ => Some(format!("القنصليات السورية في {}", consulates.join(" و"))),
    }
  }

  /// The cities of the embassies and of the consulates, read from the mission
  /// names the ministry publishes («سفارة ... في برلين»).
  fn mission_cities(&self, missions: &[Resource]) -> (Vec<String>, Vec<String>) {
    let mut embassies: Vec<String> = vec![];
    let mut consulates: Vec<String> = vec![];
    for mission in missions {
      let name = mission.name_ar.as_str();
      let Some(at) = php::mb_strrpos(name, " في ") else {
        continue;
      };
      let city = php::trim(&php::mb_substr(name, at as i64 + 4, None)).to_owned();
      if name.starts_with("سفارة") {
        embassies.push(city);
      } else {
        consulates.push(city);
      }
    }

    (embassies, consulates)
  }

  /// The country's card: its name, the resource count drawn large, and the
  /// missions and Arabic-language resources as facts.
  async fn describe(&self, country: &Country, missions: &[Resource]) -> laravel::Result<RecordCard> {
    let arabic = abroad_directory::resources(Some(country.slug.as_str()))
      .await?
      .iter()
      .filter(|r| r.languages.iter().any(|language| language == "ar"))
      .count() as i64;

    let mut pills = vec![json!({ "label": Self::mission_count(missions.len() as i64) })];
    if arabic > 0 {
      pills.push(json!({ "label": format!("{arabic} {} بالعربية", Self::resource_noun(arabic)) }));
    }

    Ok(RecordCard {
      r#type: Self::card_type().to_owned(),
      key: country.slug.clone(),
      model: json!({
        "kind": "split",
        "url": describes_cards::address(&format!("/abroad/{}", country.slug)),
        "kicker": { "icon": "abroad", "label": Self::SECTION },
        "pills": pills,
        "title": format!("السوريون في {}", country.name_ar),
        "art": {
          "type": "figure",
          "value": country.resource_count,
          "label": Self::resource_noun(country.resource_count),
        },
      }),
      format: "png".to_owned(),
    })
  }

  fn mission_count(count: i64) -> String {
    match count {
      0 => "لا بعثة سورية في قائمة الخارجية".to_owned(),
      1 => "بعثة سورية واحدة".to_owned(),
      2 => "بعثتان سوريتان".to_owned(),
      _ => format!("{count} بعثات سورية"),
    }
  }

  /// «مصدر» in the form a number before it takes.
  fn resource_noun(count: i64) -> &'static str {
    let mod100 = count % 100;

    if (3..=10).contains(&mod100) { "مصادر" } else { "مصدراً" }
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/AbroadCountryPreview.php (311 lines)
//   confidence: medium
//   todos:      0
//   notes:      #[singleton] unit struct (inertia.md section 6): resolve and card take &self, card_type and fallback_card are associated functions, previews.rs takes it with laravel::resolve::<AbroadCountryPreview>(); AbroadDirectory is the module abroad_directory (async, laravel::Result, Country and Resource structs), so describe is async too; seo_meta::fixed_page is sync and returns laravel::Result<Option<Preview>>; counts are i64 (PHP int) with `as` casts from usize; the PHP call of hub left out sharePath, so it is None; `match (true)` of missionCount and resourceNoun is a match on the count and an if; `#[singleton]` then `#[derive(Debug)]` on a unit struct is the form that compiled in services/transit/transit_network.rs
//   review:     0 fixed, 1 rejected
