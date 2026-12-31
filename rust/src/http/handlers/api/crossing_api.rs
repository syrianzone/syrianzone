//! PORT NOTE: `Crossing::public_dataset` gives the PHP array `{meta, crossings}` as a `serde_json::Value`, so a
//! crossing is a `&Value` here and `$c['key'] ?? null` is `c["key"]`, which is `Value::Null` for a missing key.

use laravel::prelude::*;
use serde_json::{Map, Value, json};

use crate::http::responses::cached_json;
use crate::models::crossing::Crossing;
use crate::services::civic::civic_rules::PublicCrossingIndexInput;
use crate::support::php;
use crate::support::validation::strict_query::strict_query;

/// Active border crossings and ports, filtered by the query.
pub async fn index(request: Request) -> laravel::Result<Response> {
  let payload = Crossing::public_dataset().await?;
  let mut items = values(&payload["crossings"]);

  let filters: PublicCrossingIndexInput = strict_query(&request).await?;
  let r#type = filter(filters.r#type.as_deref());
  let country = filter(filters.country.as_deref());
  let governorate = filter(filters.governorate.as_deref());
  let status = filter(filters.status.as_deref());
  let direction = filter(filters.direction.as_deref());
  let q = filter(filters.q.as_deref());

  if !r#type.is_empty() {
    items.retain(|c| c["type"].as_str() == Some(r#type));
  }
  if !country.is_empty() {
    items.retain(|c| c["country"].as_str() == Some(country));
  }
  if !governorate.is_empty() {
    items.retain(|c| c["governorate"].as_str() == Some(governorate));
  }
  if !status.is_empty() {
    items.retain(|c| c["status"].as_str() == Some(status));
  }
  if !direction.is_empty() {
    items.retain(|c| c["direction"].as_str() == Some(direction));
  }
  if !q.is_empty() {
    let needle = q.to_lowercase();
    items.retain(|c| {
      let haystack = [&c["name_ar"], &c["name_en"], &c["slug"], &c["country"], &c["governorate"], &c["notes_ar"]]
        .into_iter()
        .filter(|part| php::truthy(part))
        .map(php::value_to_string)
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();

      haystack.contains(&needle)
    });
  }

  let mut meta = Map::new();
  meta.insert("total".to_owned(), Value::from(items.len()));
  meta.extend(source(&payload["meta"]));

  cached_json::make(
    &request,
    json!({
      "data": items.iter().copied().map(present).collect::<Vec<Value>>(),
      "meta": meta,
    }),
    cached_json::MAX_AGE,
  )
}

/// One active crossing by its slug.
pub async fn show(Params(slug): Params<String>, request: Request) -> laravel::Result<Response> {
  let payload = Crossing::public_dataset().await?;

  for item in values(&payload["crossings"]) {
    if item["slug"].as_str() == Some(slug.as_str()) {
      return cached_json::make(
        &request,
        json!({
          "data": present(item),
          "meta": source(&payload["meta"]),
        }),
        cached_json::MAX_AGE,
      );
    }
  }

  Err(laravel::abort(404))
}

/// A crossing as the API documents it, whichever store it came from (the
/// table, or the JSON snapshot it falls back to). Only the documented
/// keys of a work window or an override are passed on.
fn present(c: &Value) -> Value {
  let string = |v: &Value| -> Option<String> {
    let text = php::value_to_string(v);

    if is_scalar(v) && !text.is_empty() { Some(text) } else { None }
  };
  let float = |v: &Value| -> Value {
    if php::value_is_numeric(v) {
      php::num(php::value_to_float(v))
    } else {
      Value::Null
    }
  };

  let mut windows: Vec<Value> = Vec::new();
  for window in values(&c["windows"]) {
    if !is_array(window) {
      continue;
    }
    let mut entry = Map::new();
    if !window["h24"].is_null() {
      entry.insert("h24".to_owned(), Value::Bool(php::truthy(&window["h24"])));
    }
    if let Some(start) = string(&window["start"]) {
      entry.insert("start".to_owned(), Value::from(start));
    }
    if let Some(end) = string(&window["end"]) {
      entry.insert("end".to_owned(), Value::from(end));
    }
    if let Some(label) = string(&window["label"]) {
      entry.insert("label".to_owned(), Value::from(label));
    }
    windows.push(Value::Object(entry));
  }

  let r#override = if is_array(&c["override"]) {
    let mut entry = Map::new();
    if let Some(status) = string(&c["override"]["status"]) {
      entry.insert("status".to_owned(), Value::from(status));
    }
    if let Some(message) = string(&c["override"]["message"]) {
      entry.insert("message".to_owned(), Value::from(message));
    }
    Value::Object(entry)
  } else {
    Value::Null
  };

  json!({
    "id": if c["id"].is_null() { Value::Null } else { Value::from(php::value_to_int(&c["id"])) },
    // PORT NOTE: PHP read `$c['slug']` without `??`, so a crossing with no slug was a warning, which Laravel turned
    // into a 500. Here it prints "". Both stores always set the slug.
    "slug": php::value_to_string(&c["slug"]),
    "name_ar": php::value_to_string(&c["name_ar"]),
    "name_en": string(&c["name_en"]),
    "country": string(&c["country"]),
    "governorate": string(&c["governorate"]),
    "type": if c["type"].is_null() { "crossing".to_owned() } else { php::value_to_string(&c["type"]) },
    "status": if c["status"].is_null() { "unknown".to_owned() } else { php::value_to_string(&c["status"]) },
    "hours_ar": string(&c["hours_ar"]),
    "notes_ar": string(&c["notes_ar"]),
    "phone": string(&c["phone"]),
    "lat": float(&c["lat"]),
    "lng": float(&c["lng"]),
    "sort_order": php::value_to_int(&c["sort_order"]),
    "direction": string(&c["direction"]),
    "operation_type": string(&c["opType"]),
    "windows": windows,
    "maps_url": string(&c["mapsUrl"]),
    "opening_soon": php::truthy(&c["openingSoon"]),
    "override": r#override,
  })
}

/// Where the dataset comes from, as the snapshot names it.
///
/// `{source, source_url, as_of}`, each a string or null.
fn source(meta: &Value) -> Map<String, Value> {
  let string = |v: &Value| {
    if v.is_null() {
      Value::Null
    } else {
      Value::from(php::value_to_string(v))
    }
  };

  let mut source = Map::new();
  source.insert("source".to_owned(), string(&meta["source"]));
  source.insert("source_url".to_owned(), string(&meta["sourceUrl"]));
  source.insert("as_of".to_owned(), string(&meta["asOf"]));

  source
}

/// PHP `trim((string) ($filters['key'] ?? ''))`.
///
/// PORT NOTE: PHP validated the input after `TrimStrings`. The struct that `strict_query` returns has only the
/// framework's trim (foundation.md section 7), so a value that it kept gets `php::str_trim` first.
///
/// TODO(port): this does not restore a value that fits its `max_length` only after `Str::trim`. `strict_query`
/// checks the `php::str_trim` copy, then decodes with `request.query::<T>()`, which runs the rules again on the value
/// with the framework's trim (white space and NUL only) and makes a failed `Option` field `None`. So `?direction=`
/// with 32 characters and `%E2%80%8B` arrives here as `None` and the filter is skipped: every crossing is returned
/// where PHP returned the exact matches. The same holds for `type`, `country`, `governorate`, `status` and `q`. The
/// fix is in `strict_query`: decode `T` from the normalized map that passed the rules.
fn filter(value: Option<&str>) -> &str {
  php::trim(php::str_trim(value.unwrap_or("")))
}

/// PHP `is_array`: a list or a map.
fn is_array(value: &Value) -> bool {
  value.is_array() || value.is_object()
}

/// PHP `is_scalar`: a bool, a number or a string.
fn is_scalar(value: &Value) -> bool {
  value.is_boolean() || value.is_number() || value.is_string()
}

/// The items of a PHP array in order, and none for a value that is not an array.
fn values(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

// PORT STATUS
//   source:     app/Http/Controllers/Api/CrossingApiController.php (161 lines)
//   confidence: medium
//   todos:      1
//   notes:      a crossing is a &Value from Crossing::public_dataset(); index reads PublicCrossingIndexInput with strict_query after the dataset, as PHP; filter() trims with php::str_trim only the values that request.query::<T>() kept, so a filter that fits max_length only after Str::trim is dropped until strict_query decodes T from its normalized map (TODO on filter); floats go through php::num; show ends with Err(laravel::abort(404)); the route of show needs constrain::handle("slug", "[a-z0-9-]+")
//   review:     1 fixed, 0 rejected
