//! /house/members/{member_number}: profile page for one 2026 Syrian People's Assembly member.

use std::collections::HashSet;
use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Map, Value, json};

// TODO(port): `filter_validate_url` is a private fn of ministry_directory_service.rs, the only port of PHP
// `filter_var($url, FILTER_VALIDATE_URL)`. It must be `pub`, or move to `support::php`, before this file compiles.
use crate::services::ministries::ministry_directory_service::filter_validate_url;
use crate::support::house_members::{self, HouseMember};
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::arabic;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::SeoRequest;

static MEMBER_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/house/members/([0-9]+)$#"));

pub fn card_type() -> &'static str {
  "house-member"
}

pub fn fallback_card() -> &'static str {
  "house"
}

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let Some(m) = MEMBER_PATH.captures(path) else {
    return Ok(None);
  };

  let Some(member) = house_members::find(&m[1])? else {
    return Ok(None);
  };

  let role_word = if member.gender == "F" { "عضوة" } else { "عضو" };
  let gov_name = if php::truthy_str(&member.governorate_display_ar) {
    &member.governorate_display_ar
  } else {
    &member.governorate_ar
  };
  let share_title = format!("{} \u{2014} {role_word} مجلس الشعب السوري عن محافظة {gov_name}", member.name_ar);

  // `array_filter` without a callback also drops a "0".
  let details: Vec<String> = [
    (!member.management_position.is_empty()).then(|| member.management_position.clone()),
    (!member.district.is_empty()).then(|| format!("الدائرة: {}", member.district)),
    (!member.selection_method.is_empty()).then(|| format!("طريقة التعيين: {}", member.selection_method)),
    (!member.category.is_empty()).then(|| format!("الفئة: {}", member.category)),
  ]
  .into_iter()
  .flatten()
  .filter(|detail| php::truthy_str(detail))
  .collect();
  let description = arabic::excerpt(
    Some(&format!(
      "{share_title}{}. البيانات من مركز عمران للدراسات الاستراتيجية.",
      if details.is_empty() {
        String::new()
      } else {
        format!(" \u{2014} {}", details.join(" · "))
      }
    )),
    160,
  );

  Ok(Some(Preview {
    title: format!("{share_title} | مجلس الشعب 2026"),
    share_title: Some(share_title),
    description: description.clone(),
    canonical_path: format!("/house/members/{}", member.member_number),
    image: describe(member).url(),
    r#type: "profile".to_owned(),
    schema: "ProfilePage".to_owned(),
    parent: Some(("/house".to_owned(), "مجلس الشعب السوري 2026".to_owned())),
    main_entity: Some(person_entity(member, role_word, &description)),
    noindex: false,
    share_path: None,
    published: None,
    modified: None,
    extra_graph: vec![],
    breadcrumb_label: None,
    parents: vec![],
  }))
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  let member = house_members::find(key)?;

  Ok(member.map(describe))
}

fn person_entity(member: &HouseMember, role_word: &str, description: &str) -> Value {
  let mut same_as: Vec<String> = Vec::new();
  for url in [&member.facebook_url, &member.twitter_url] {
    let trimmed = php::trim(url);
    if !trimmed.is_empty() && (trimmed.starts_with("https://") || trimmed.starts_with("http://")) && filter_validate_url(trimmed) {
      same_as.push(trimmed.to_owned());
    }
  }

  let mut entity = json!({
    "@type": "Person",
    "name": member.name_ar,
    "jobTitle": if member.management_position.is_empty() {
      format!("{role_word} مجلس الشعب السوري")
    } else {
      member.management_position.clone()
    },
    "memberOf": {
      "@type": "GovernmentOrganization",
      "name": "مجلس الشعب السوري",
    },
    "description": (!description.is_empty()).then_some(description),
    "sameAs": (!same_as.is_empty()).then(|| array_unique(same_as)),
  });
  if let Value::Object(entity) = &mut entity {
    entity.retain(|_, value| kept(value));
  }

  entity
}

fn describe(member: &HouseMember) -> RecordCard {
  let gov_name = if php::truthy_str(&member.governorate_display_ar) {
    &member.governorate_display_ar
  } else {
    &member.governorate_ar
  };
  let role_word = if member.gender == "F" { "عضوة" } else { "عضو" };

  let mut pills = vec![json!({ "label": format!("محافظة {gov_name}") })];
  if !member.selection_method.is_empty() {
    pills.push(json!({ "label": member.selection_method }));
  }

  // `array_filter` without a callback also drops a "0".
  let subtitle_parts: Vec<String> = [
    Some(if member.management_position.is_empty() {
      format!("{role_word} مجلس الشعب السوري")
    } else {
      member.management_position.clone()
    }),
    (!member.district.is_empty()).then(|| member.district.clone()),
  ]
  .into_iter()
  .flatten()
  .filter(|part| php::truthy_str(part))
  .collect();

  RecordCard {
    r#type: card_type().to_owned(),
    key: member.member_number.clone(),
    model: json!({
      "kind": "split",
      "url": describes_cards::address(&format!("/house/members/{}", member.member_number)),
      "kicker": { "icon": "house", "label": "مجلس الشعب 2026" },
      "pills": pills,
      "title": member.name_ar,
      "subtitle": subtitle_parts.join(" · "),
      // The member's governorate filled on the map of Syria.
      "art": match member.governorate_id.as_deref().filter(|governorate_id| !governorate_id.is_empty()) {
        Some(governorate_id) => json!({ "type": "map", "highlight": governorate_id }),
        None => json!({ "type": "icon", "icon": "house" }),
      },
    }),
    format: "png".to_owned(),
  }
}

/// The `array_filter` callback of `person_entity`: `$value !== null && $value !== '' && $value !== []`.
fn kept(value: &Value) -> bool {
  !(value.is_null()
    || value.as_str().is_some_and(str::is_empty)
    || value.as_array().is_some_and(Vec::is_empty)
    || value.as_object().is_some_and(Map::is_empty))
}

/// PHP `array_values(array_unique($list))`: the first of each value stays.
fn array_unique(mut list: Vec<String>) -> Vec<String> {
  let mut seen = HashSet::new();
  list.retain(|item| seen.insert(item.clone()));

  list
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/HouseMemberPreview.php (134 lines)
//   confidence: medium
//   todos:      1
//   notes:      module with the resolver and card source contract of inertia.md section 6 (card_type, fallback_card, async resolve and card); house_members::find gives a &'static HouseMember, so the PHP `?? ''` reads are plain field reads; filter_validate_url is private in ministry_directory_service.rs and must become pub or move to support::php in the same compile round (TODO, E0603 until then; this unit cannot edit that file); SeoRequest comes from seo_meta.rs of the same wave; the em dashes are \u{2014}; the Schema.org node is a json! map filtered with Map::retain (serde_json, not verified.md)
//   review:     2 fixed, 0 rejected
