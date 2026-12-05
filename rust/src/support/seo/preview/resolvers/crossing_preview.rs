//! /crossings?c={n}: one border crossing or port, the link its share message
//! carries. The data ships with the page as JSON, so it is read from the same file.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Map, Value, json};

use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::SeoRequest;

/// category => [kind, glyph]
const KINDS: [(&str, [&str; 2]); 2] = [("crossing", ["منفذ برّي", "Car"]), ("port", ["مرفأ بحري", "Ship"])];

static SLUG_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/crossings/([a-z0-9-]+)$#"));

pub fn card_type() -> &'static str {
  "crossing"
}

pub fn fallback_card() -> &'static str {
  "crossings"
}

pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let mut crossing = None;
  let mut via_query = false;

  if let Some(m) = SLUG_PATH.captures(path) {
    crossing = find_by_slug(&m[1])?;
  } else if path == "/crossings" {
    let number = request.query("c");
    if let Some(number) = number.filter(|number| ctype_digit(number)) {
      crossing = find(php::to_int(&number))?;
      via_query = true;
    }
  }

  let Some(crossing) = crossing else {
    return Ok(None);
  };

  let [kind, _] = kind_of(crossing);
  let with = filled(crossing, "country").map_or_else(String::new, |country| format!(" مع {}", php::value_to_string(country)));
  let slug = match crossing.get("slug").filter(|slug| !slug.is_null()) {
    Some(slug) => php::value_to_string(slug),
    None => php::value_to_string(offset(crossing, "n")?),
  };
  let canonical_path = format!("/crossings/{slug}");
  let op_part = filled(crossing, "opType").map_or_else(|| ".".to_owned(), |op_type| format!(" \u{2014} حركة: {}.", php::value_to_string(op_type)));
  let hours_text = hours_sentence(crossing);
  let name = php::value_to_string(offset(crossing, "name")?);

  Ok(Some(Preview {
    title: format!("{name} \u{2014} ساعات العمل والواتساب والموقع | المنافذ الحدودية"),
    share_title: Some(name),
    description: format!("{kind}{with}{op_part} {hours_text} رقم الواتساب الرسمي والموقع على الخريطة."),
    canonical_path: canonical_path.clone(),
    image: describe(crossing)?.url(),
    parent: Some(("/crossings".to_owned(), "المنافذ الحدودية".to_owned())),
    share_path: Some(if via_query {
      format!("/crossings?c={}", php::value_to_string(offset(crossing, "n")?))
    } else {
      canonical_path
    }),
    main_entity: Some(civic_entity(crossing, kind)?),
    r#type: "website".to_owned(),
    noindex: false,
    schema: "WebPage".to_owned(),
    published: None,
    modified: None,
    extra_graph: vec![],
    breadcrumb_label: None,
    parents: vec![],
  }))
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  let crossing = if ctype_digit(key) { find(php::to_int(key))? } else { find_by_slug(key)? };

  crossing.map(describe).transpose()
}

fn find(number: i64) -> laravel::Result<Option<&'static Value>> {
  for crossing in rows(facts::json("crossings")?.get("crossings")) {
    if crossing.get("n").and_then(Value::as_i64) == Some(number) {
      return Ok(Some(crossing));
    }
  }

  Ok(None)
}

fn find_by_slug(slug: &str) -> laravel::Result<Option<&'static Value>> {
  for crossing in rows(facts::json("crossings")?.get("crossings")) {
    if crossing.get("slug").and_then(Value::as_str) == Some(slug) {
      return Ok(Some(crossing));
    }
  }

  Ok(None)
}

fn hours_sentence(crossing: &Value) -> String {
  if filled(crossing, "openingSoon").is_some() {
    return "المنفذ حالياً قيد الافتتاح.".to_owned();
  }

  let windows = rows(crossing.get("windows"));
  if windows.is_empty() {
    return "متابعة الحالة الفنية وساعات العمل.".to_owned();
  }

  let mut parts: Vec<String> = vec![];
  for win in windows {
    if !(win.is_array() || win.is_object()) {
      continue;
    }
    let label = filled(win, "label").map_or_else(String::new, |label| format!("{}: ", php::value_to_string(label)));
    if filled(win, "h24").is_some() {
      parts.push(format!("{label}على مدار الساعة (24/7)"));
    } else if let (Some(start), Some(end)) = (filled(win, "start"), filled(win, "end")) {
      parts.push(format!("{label}{} \u{2013} {}", php::value_to_string(start), php::value_to_string(end)));
    }
  }

  if parts.is_empty() {
    "متابعة الحالة الفنية وساعات العمل.".to_owned()
  } else {
    format!("ساعات العمل: {}.", parts.join("، "))
  }
}

/// Build a Schema.org `CivicStructure` node for one crossing or maritime port.
fn civic_entity(crossing: &Value, kind: &str) -> laravel::Result<Value> {
  let intl = filled(crossing, "intl").map(|intl| format!("+{}", php::value_to_string(intl)));
  let windows = rows(crossing.get("windows"));
  let mut opening_hours: Vec<String> = vec![];
  for win in windows {
    if !(win.is_array() || win.is_object()) {
      continue;
    }
    if filled(win, "h24").is_some() {
      opening_hours.push("Mo-Su 00:00-23:59".to_owned());
    } else if let (Some(start), Some(end)) = (filled(win, "start"), filled(win, "end")) {
      opening_hours.push(format!("Mo-Su {}-{}", php::value_to_string(start), php::value_to_string(end)));
    }
  }

  let description = format!(
    "{kind}{}{}",
    filled(crossing, "country").map_or_else(String::new, |country| format!(" مع {}", php::value_to_string(country))),
    filled(crossing, "opType").map_or_else(String::new, |op_type| format!(" \u{2014} {}", php::value_to_string(op_type))),
  );
  let geo = if isset(crossing, "lat") && isset(crossing, "lon") {
    json!({
      "@type": "GeoCoordinates",
      "latitude": crossing["lat"],
      "longitude": crossing["lon"],
    })
  } else {
    Value::Null
  };

  let name = offset(crossing, "name")?;
  let mut entity = json!({
    "@type": "CivicStructure",
    "name": name,
    "description": description,
    "telephone": intl,
    "hasMap": crossing.get("mapsUrl"),
    "openingHours": if opening_hours.is_empty() { None } else { Some(&opening_hours) },
    "geo": geo,
    "address": {
      "@type": "PostalAddress",
      "addressCountry": "SY",
    },
  });
  if let Value::Object(entity) = &mut entity {
    entity.retain(|_, value| kept(value));
  }

  Ok(entity)
}

fn describe(crossing: &Value) -> laravel::Result<RecordCard> {
  let [kind, glyph] = kind_of(crossing);

  // Type, neighbour and traffic are stable facts. Open or closed is not
  // shown: it changes by the hour and a cached preview would mislead.
  let mut pills = vec![json!({ "label": kind, "glyph": glyph })];
  if let Some(country) = filled(crossing, "country") {
    pills.push(json!({ "label": format!("مع {}", php::value_to_string(country)), "glyph": "Globe" }));
  }
  if let Some(op_type) = filled(crossing, "opType") {
    pills.push(json!({ "label": op_type }));
  }

  let key = php::value_to_string(offset(crossing, "n")?);
  let title = offset(crossing, "name")?;

  Ok(RecordCard {
    r#type: card_type().to_owned(),
    key,
    model: json!({
      "kind": "split",
      "url": describes_cards::address("/crossings"),
      "kicker": { "icon": "crossings", "label": "المنافذ الحدودية" },
      "pills": pills,
      "title": title,
      // Where the crossing is, marked on the map of Syria.
      "art": if isset(crossing, "lat") && isset(crossing, "lon") {
        json!({
          "type": "map",
          "point": [
            php::num(php::round(php::value_to_float(&crossing["lat"]), 4)),
            php::num(php::round(php::value_to_float(&crossing["lon"]), 4)),
          ],
        })
      } else {
        json!({ "type": "icon", "icon": "crossings" })
      },
    }),
    format: "png".to_owned(),
  })
}

// ***** PHP array idioms over a decoded file (no PHP source) *****

/// PHP `self::KINDS[$crossing['category'] ?? ''] ?? self::KINDS['crossing']`.
fn kind_of(crossing: &Value) -> [&'static str; 2] {
  let category = crossing.get("category").map_or_else(String::new, php::value_to_string);

  KINDS.iter().find(|(key, _)| *key == category).map_or(KINDS[0].1, |(_, kind)| *kind)
}

/// PHP `! empty($array[$key])`: the value when it is set and true for `(bool)`.
fn filled<'a>(array: &'a Value, key: &str) -> Option<&'a Value> {
  array.get(key).filter(|value| php::truthy(value))
}

/// PHP `isset($array[$key])`: the key exists and is not `null`.
fn isset(array: &Value, key: &str) -> bool {
  array.get(key).is_some_and(|value| !value.is_null())
}

/// PHP `$array[$key]` with no `??`: a missing key was a warning that Laravel raised as an `ErrorException`.
fn offset<'a>(array: &'a Value, key: &str) -> laravel::Result<&'a Value> {
  array
    .get(key)
    .ok_or_else(|| laravel::Error::msg(format!("Undefined array key \"{key}\"")))
}

/// What a PHP `foreach` over `$value ?? []`, or over a value that `is_array` let through, visits: the items of a
/// list, or the values of a map.
fn rows(value: Option<&Value>) -> Vec<&Value> {
  match value {
    Some(Value::Array(items)) => items.iter().collect(),
    Some(Value::Object(map)) => map.values().collect(),
    _ => Vec::new(),
  }
}

/// The `array_filter` callback of `civic_entity`: `$v !== null && $v !== '' && $v !== []`.
fn kept(value: &Value) -> bool {
  !(value.is_null()
    || value.as_str().is_some_and(str::is_empty)
    || value.as_array().is_some_and(Vec::is_empty)
    || value.as_object().is_some_and(Map::is_empty))
}

/// PHP `ctype_digit($s)`: false for `""`.
fn ctype_digit(text: &str) -> bool {
  !text.is_empty() && text.bytes().all(|byte| byte.is_ascii_digit())
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/CrossingPreview.php (201 lines)
//   confidence: medium
//   todos:      0
//   notes:      module with the resolver and card source contract of inertia.md section 6; a crossing is a &'static Value of facts::json("crossings"); SeoRequest::query("c") is None for an array value, as PHP is_string; $crossing['name'] and ['n'] without ?? are an Err through offset, as the PHP warning was an ErrorException; describe and civic_entity return laravel::Result for that reason; the em dashes are \u{2014} and the en dash \u{2013}; the lat and lon of geo stay the decoded JSON numbers, php::json_encode prints them as PHP did; private helpers kind_of, filled, isset, offset, rows, kept, ctype_digit have no PHP source; Map::retain is serde_json, not verified.md
//   review:     0 fixed, 0 rejected
