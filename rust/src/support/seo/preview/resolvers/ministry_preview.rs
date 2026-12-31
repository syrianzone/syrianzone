//! `/ministries/{slug}`: one Syrian ministry (current or historical) or sovereign body.

use std::sync::LazyLock;

use laravel::container::singleton;
use regex::Regex;
use serde_json::{Map, Value, json};

use crate::config::seo::Seo;
use crate::services::ministries::ministry_directory_service;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::arabic;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::SeoRequest;

const STATUS_LABELS: &[(&str, [&str; 3])] = &[
  ("current", ["قائمة حالياً", "primary", "Landmark"]),
  ("merged", ["مُدمجة", "warning", "CircleDashed"]),
  ("split", ["مُقسّمة", "warning", "CalendarClock"]),
  ("abolished", ["مُلغاة", "muted", "MinusCircle"]),
];

static MINISTRY_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/ministries/([a-z0-9-]+)$#"));

static KEY: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^[a-z0-9-]+$/"));

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (DECISIONS.md, Structure,
/// and inertia.md section 6). That parameter is `MinistryDirectoryService`, which is a module of free functions
/// here, so the struct holds nothing. `card_type` and `fallback_card` were static in PHP and take no `self`.
#[singleton]
#[derive(Debug)]
pub struct MinistryPreview;

impl MinistryPreview {
  pub fn card_type() -> &'static str {
    "ministry"
  }

  pub fn fallback_card() -> &'static str {
    "ministries"
  }

  pub async fn resolve(&self, _request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
    let Some(m) = MINISTRY_PATH.captures(path) else {
      return Ok(None);
    };

    let Some(context) = ministry_directory_service::seo_context(&m[1]).await? else {
      return Ok(None);
    };

    let ministry = &context.ministry;
    let raw = ministry_directory_service::find_raw(&m[1])?;
    let name_ar = php::value_to_string(&ministry["name_ar"]);
    let status = php::value_to_string(&ministry["status"]);
    let kind = php::value_to_string(&ministry["kind"]);
    // PHP `is_array($current)`: `None` is a holder that is not an array.
    let current = Some(&ministry["current_holder"]).filter(|current| current.is_array() || current.is_object());
    let canonical_path = format!("/ministries/{}", php::value_to_string(&ministry["slug"]));
    let config = laravel::config();
    let base = config.section::<Seo>().base_url.trim_end_matches('/').to_owned();
    let canonical = format!("{base}{canonical_path}");

    let display_ministry_name = if name_ar.contains("سوري") || name_ar.contains("السور") {
      name_ar.clone()
    } else if kind == "ministry" {
      format!("{name_ar} السورية")
    } else {
      name_ar.clone()
    };

    let holder_name = current
      .and_then(|current| current.get("name"))
      .filter(|name| php::truthy(name))
      .map(|name| php::trim(&php::value_to_string(name)).to_owned());
    let is_female_minister =
      current.is_some_and(|current| php::trim(&current.get("title").map(php::value_to_string).unwrap_or_default()).starts_with("وزيرة"));

    let title = if status != "current" {
      format!("{display_ministry_name}: تاريخ الوزراء ومسار الدمج والفصل")
    } else if kind == "sovereign" {
      match holder_name.as_deref().filter(|holder_name| holder_name.chars().count() <= 36) {
        Some(holder_name) => format!("{display_ministry_name}: القيادة الحالية ({holder_name}) والحسابات الرسمية"),
        None => format!("{display_ministry_name}: المهام وتاريخ القيادة والحسابات الرسمية"),
      }
    } else {
      let minister_label = if is_female_minister {
        "الوزيرة الحالية"
      } else {
        "الوزير الحالي"
      };
      match holder_name.as_deref().filter(|holder_name| holder_name.chars().count() <= 36) {
        Some(holder_name) => format!("{display_ministry_name}: {minister_label} ({holder_name}) والحسابات الرسمية"),
        None => format!("{display_ministry_name}: المهام وتاريخ الوزراء والحسابات الرسمية"),
      }
    };

    let description = self.build_description(ministry, raw, &status, &kind, current, is_female_minister);

    let org_id = format!("{canonical}#organization");
    let leader_id = format!("{canonical}#leader");

    let mut org_node = json!({
      "@type": "GovernmentOrganization",
      "@id": org_id,
      "name": name_ar,
      "alternateName": ministry.get("name_en").filter(|name_en| php::truthy(name_en)),
      "url": context.website.as_deref().filter(|website| php::truthy_str(website)).unwrap_or(&canonical),
      "sameAs": (!context.same_as.is_empty()).then_some(&context.same_as),
      "description": description,
      "member": current.map(|_| json!({ "@id": leader_id })),
    });
    if let Value::Object(org_node) = &mut org_node {
      org_node.retain(|_, v| !(v.is_null() || v.as_str().is_some_and(str::is_empty) || is_empty_array(v)));
    }

    let mut extra_graph = vec![];
    if let Some(current) = current {
      let mut person_node = json!({
        "@type": "Person",
        "@id": leader_id,
        "name": current.get("name"),
        "jobTitle": current.get("title"),
        "worksFor": { "@id": org_id },
        "url": current
          .get("govtcvs_url")
          .filter(|govtcvs_url| php::truthy(govtcvs_url))
          .map(|govtcvs_url| format!("{base}{}", php::value_to_string(govtcvs_url))),
        "image": current.get("portrait_url").filter(|portrait_url| php::truthy(portrait_url)),
      });
      if let Value::Object(person_node) = &mut person_node {
        person_node.retain(|_, v| !(v.is_null() || v.as_str().is_some_and(str::is_empty)));
      }
      extra_graph.push(person_node);
    }

    Ok(Some(Preview {
      title: format!("{title} | وزارات سوريا"),
      share_title: Some(name_ar),
      description,
      canonical_path,
      image: self.describe(ministry).url(),
      parent: Some(("/ministries".to_owned(), "وزارات سوريا".to_owned())),
      main_entity: Some(org_node),
      extra_graph,
      r#type: "website".to_owned(),
      noindex: false,
      schema: "WebPage".to_owned(),
      share_path: None,
      published: None,
      modified: None,
      breadcrumb_label: None,
      parents: vec![],
    }))
  }

  pub async fn card(&self, key: &str) -> laravel::Result<Option<RecordCard>> {
    if key.is_empty() || !KEY.is_match(key) {
      return Ok(None);
    }

    let context = ministry_directory_service::seo_context(key).await?;

    Ok(context.map(|context| self.describe(&context.ministry)))
  }

  fn build_description(
    &self,
    ministry: &Value,
    raw: Option<&Value>,
    status: &str,
    kind: &str,
    current: Option<&Value>,
    is_female_minister: bool,
  ) -> String {
    let summary_ar = raw
      .and_then(|raw| isset(raw, "summary_ar"))
      .or_else(|| isset(ministry, "summary_ar"))
      .map(php::value_to_string)
      .unwrap_or_default();
    let summary_ar = php::trim(&summary_ar);
    let lineage_summary_ar = isset(ministry, "lineage_summary_ar")
      .or_else(|| raw.and_then(|raw| isset(raw, "lineage_summary_ar")))
      .map(php::value_to_string)
      .unwrap_or_default();
    let lineage_summary_ar = php::trim(&lineage_summary_ar);
    let tail = "التسلسل الزمني للوزراء (2024\u{2013}2026) والمراسيم والحسابات الرسمية الموثّقة.";

    let mut parts: Vec<String> = vec![];
    if let Some(current) = current.filter(|current| status == "current" && current.get("name").is_some_and(php::truthy)) {
      let mut since = String::new();
      if let Some(start_date) = current.get("start_date").filter(|start_date| php::truthy(start_date)) {
        let start_date = php::value_to_string(start_date);
        // PORT NOTE: `Carbon::parse` also read words and loose shapes (`1 December 2026`). `php::parse_date` refuses
        // them, so such a text takes the `catch` branch and prints as it is (foundation.md section 4). The holders come
        // from resources/data/government/ministries.json, where each of the 76 `start_date` values is `Y-m-d`.
        since = match php::parse_date(&start_date) {
          Ok(start) => format!(" منذ {}", arabic::date(&start)),
          Err(_) => format!(" منذ {start_date}"),
        };
      }

      let role_label = if kind == "sovereign" {
        match ministry.get("slug").and_then(Value::as_str).unwrap_or("") {
          "presidency" => "الرئيس",
          "central-bank" => "الحاكم",
          "general-secretariat-of-the-presidency" => "الأمين العام",
          _ => "الرئيس",
        }
      } else if is_female_minister {
        "الوزيرة"
      } else {
        "الوزير"
      };

      parts.push(format!("{role_label}: {}{since}.", php::value_to_string(&current["name"])));

      let verified_summary = if summary_ar.is_empty() { lineage_summary_ar } else { summary_ar };
      if !verified_summary.is_empty() {
        parts.push(verified_summary.to_owned());
      }
    } else {
      let verified_summary = if lineage_summary_ar.is_empty() { summary_ar } else { lineage_summary_ar };
      if !verified_summary.is_empty() {
        parts.push(verified_summary.to_owned());
      }
    }

    parts.push(tail.to_owned());

    arabic::excerpt(Some(&parts.join(" ")), 160)
  }

  fn describe(&self, ministry: &Value) -> RecordCard {
    let status = isset(ministry, "status").map_or_else(|| "current".to_owned(), php::value_to_string);
    // `STATUS_LABELS[0]` is the `current` row, the PHP fallback.
    let [status_label, tone, glyph] = STATUS_LABELS
      .iter()
      .find(|(key, _)| *key == status)
      .map_or(STATUS_LABELS[0].1, |(_, labels)| *labels);
    let kind_label = if isset(ministry, "kind").and_then(Value::as_str) == Some("sovereign") {
      "هيئة سيادية"
    } else {
      "وزارة سورية"
    };

    let pills = json!([
      { "label": status_label, "tone": tone, "glyph": glyph },
      { "label": kind_label },
    ]);

    let current = isset(ministry, "current_holder");
    let mut model = json!({
      "kind": "split",
      "url": describes_cards::address(&format!("/ministries/{}", php::value_to_string(&ministry["slug"]))),
      "kicker": { "icon": "ministries", "label": "وزارات سوريا" },
      "pills": pills,
      "title": php::value_to_string(&ministry["name_ar"]),
    });

    if let Some(current) = current.filter(|current| current.is_array() || current.is_object()) {
      // `array_filter` without a callback drops every falsy value, a "0" too.
      let mut person = json!({
        "name": current.get("name"),
        "role": current.get("title"),
        "image": isset(current, "portrait_url"),
      });
      if let Value::Object(fields) = &mut person {
        fields.retain(|_, value| php::truthy(value));
        // An empty PHP array prints `[]`, and the card version hashes the print (record_card.rs).
        if fields.is_empty() {
          person = json!([]);
        }
      }
      model["person"] = person;
    } else {
      model["art"] = json!({ "type": "icon", "icon": "ministries" });
    }

    RecordCard {
      r#type: Self::card_type().to_owned(),
      key: php::value_to_string(&ministry["slug"]),
      model,
      format: "png".to_owned(),
    }
  }
}

/// PHP `$array[$key] ?? ..`: the value of a key that is set and not null.
fn isset<'a>(array: &'a Value, key: &str) -> Option<&'a Value> {
  array.get(key).filter(|value| !value.is_null())
}

/// PHP `$value === []`: an empty list, or an empty map.
fn is_empty_array(value: &Value) -> bool {
  value.as_array().is_some_and(Vec::is_empty) || value.as_object().is_some_and(Map::is_empty)
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/MinistryPreview.php (229 lines)
//   confidence: medium
//   todos:      0
//   notes:      #[singleton] unit struct (inertia.md section 6): resolve and card take &self and do not read it; #[derive(Debug)] is the form of the other singleton unit structs (promise_preview.rs, wild_species_preview.rs, square_webp_image_service.rs); card_type and fallback_card are associated functions, previews.rs calls laravel::resolve::<MinistryPreview>().await?; the directory is the module ministry_directory_service (seo_context is async and gives SeoContext { ministry: Value, website, same_as }, find_raw gives Option<&'static Value>); the ministry and its holder are serde_json::Value read by key; Carbon::parse is php::parse_date with the catch branch on Err (all 76 start_date values of resources/data/government/ministries.json are Y-m-d, so the outcome is the same on the data of today); the en dash of the tail is \u{2013}; the Schema.org nodes and the card person are json! maps filtered with Map::retain, and model["person"] = .. inserts through IndexMut (serde_json, not verified.md); SeoRequest comes from seo_meta.rs of the same wave
//   review:     1 fixed, 1 rejected
