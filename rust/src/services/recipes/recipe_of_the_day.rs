//! The recipe of the day, picked from the recipes app's public list and cached
//! until midnight: every visitor sees the same recipe all day.
//!
//! PORT NOTE: the class has no constructor parameter and no property, so it is a module of free functions
//! (DECISIONS.md, Structure). `$recipes->forDay($day)` is `recipe_of_the_day::for_day(&day).await`.

use laravel::cache;
use laravel::http::client;
use laravel::time::ToSpan;
use serde_json::{Value, json};

use crate::config::services::Services;
use crate::exceptions::upstream_unavailable::UpstreamUnavailable;
use crate::support::php;

const PATH: &str = "/api/recipes";

/// `{id, name, url, image_url, city, time_needed: [{label, value}], difficulty, tags: [string]}`, with `id`,
/// `image_url`, `city` and `difficulty` nullable.
///
/// Returns `UpstreamUnavailable` when the recipes app fails or answers no
/// usable recipe (never cached).
///
/// PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds (foundation.md section 5).
/// PORT NOTE: PHP `new UpstreamUnavailable('recipes', previous: $e)` loses `previous` (upstream_unavailable.rs).
pub async fn for_day(day: &str) -> laravel::Result<Value> {
  let key = format!("recipe-of-the-day:v2:{day}");
  let cached = cache::get::<Value>(&key).await?;
  if let Some(cached) = cached.filter(|cached| cached.is_array() || cached.is_object()) {
    return Ok(cached);
  }

  let recipe = match pick_for_day(day).await {
    Ok(recipe) => recipe,
    Err(_) => {
      return Err(
        UpstreamUnavailable {
          message: "recipes".to_owned(),
        }
        .into(),
      );
    }
  };

  let Some(recipe) = recipe else {
    return Err(
      UpstreamUnavailable {
        message: "recipes".to_owned(),
      }
      .into(),
    );
  };

  // PORT NOTE: PHP gave the cache the date `now()->endOfDay()`, and Laravel turned it into whole seconds, rounded up
  // (Cache/Repository.php:903). The cache of 0.1.3 takes a lifetime, so this is the same count of seconds.
  let now = laravel::now();
  let ttl = now.end_of_day()?.timestamp().as_second() - now.timestamp().as_second() + 1;
  cache::put(&key, &recipe, ttl.seconds()).await?;

  Ok(recipe)
}

/// Deterministic for a given date: the same day always yields the same recipe
/// for every visitor, and it changes at midnight. crc32 over the date string is
/// enough here, we want a stable spread and not a secret.
///
/// Costs one upstream call on most days and two when the seed lands off page 1.
/// That is a per-day cost, not per request: everything after the first hit of
/// the day is served from cache. Widening the pool from 12 to all ~90 recipes
/// is worth one extra call a day.
async fn pick_for_day(day: &str) -> laravel::Result<Option<Value>> {
  let first = fetch_page(1).await?;
  let Some(first) = first else {
    return Ok(None);
  };

  // `data_get(.., 1)` gives the default for a missing key only. A null `last_page` is `(int) null`, 0.
  let last_page = match first["pagination"].get("last_page") {
    Some(last_page) => php::value_to_int(last_page),
    None => 1,
  };
  let last_page = last_page.max(1);

  let page = i64::from(php::crc32(format!("recipe-page:{day}"))) % last_page + 1;

  let fetched = if page == 1 { None } else { fetch_page(page).await? };
  let Some(body) = (if page == 1 { Some(&first) } else { fetched.as_ref() }) else {
    return Ok(None);
  };

  // PHP `! is_array($recipes) || $recipes === []`. A JSON object is a PHP array too.
  let unusable = |recipes: Option<&Value>| match recipes {
    Some(Value::Array(items)) => items.is_empty(),
    Some(Value::Object(map)) => map.is_empty(),
    _ => true,
  };

  let mut recipes = body.get("recipes");
  if unusable(recipes) {
    // a page that went empty under us (upstream shrank between the two calls)
    recipes = first.get("recipes");
  }

  if unusable(recipes) {
    return Ok(None);
  }

  let recipes: Vec<&Value> = match recipes {
    Some(Value::Array(items)) => items.iter().collect(),
    Some(Value::Object(map)) => map.values().collect(),
    _ => Vec::new(),
  };
  let index = (i64::from(php::crc32(format!("recipe-index:{day}"))) % recipes.len() as i64) as usize;

  Ok(normalize(recipes[index]))
}

async fn fetch_page(page: i64) -> laravel::Result<Option<Value>> {
  let config = laravel::config();
  let base = config.section::<Services>().recipes_url.trim_end_matches('/').to_owned();

  let response = client::get(format!("{base}{PATH}"))
    .query(json!({ "page": page }))
    .accept_json()
    .timeout(6.seconds())
    .await?;

  if !response.successful() {
    return Ok(None);
  }

  // PHP `$response->json()` is null for a body that is not JSON.
  let body = response.json::<Value>().unwrap_or(Value::Null);

  Ok(if body.is_array() || body.is_object() { Some(body) } else { None })
}

/// `{id, name, url, image_url, city, time_needed, difficulty, tags}`, or `None`.
fn normalize(raw: &Value) -> Option<Value> {
  if !(raw.is_array() || raw.is_object()) {
    return None;
  }

  let slug = raw.get("slug").and_then(Value::as_str).filter(|slug| !slug.is_empty())?;
  let name = raw.get("name").and_then(Value::as_str).filter(|name| !name.is_empty())?;

  let config = laravel::config();
  let base = config.section::<Services>().recipes_url.trim_end_matches('/');

  // upstream stores an unset city as the literal "غير محدد"; the widget should
  // show nothing rather than repeat that back at the reader
  let city = raw
    .get("city")
    .and_then(Value::as_str)
    .filter(|city| !city.is_empty() && *city != "غير محدد");

  Some(json!({
    "id": raw.get("id").filter(|id| php::value_is_numeric(id)).map(php::value_to_int),
    "name": name,
    // verified against the live app: /recipes/{slug} renders Recipes/Show and
    // self-references as the canonical url, an unknown slug 404s
    "url": format!("{base}/recipes/{slug}"),
    "image_url": absolute_image(raw.get("image_url"), base),
    "city": city,
    "time_needed": flatten_times(raw.get("time_needed")),
    "difficulty": raw.get("difficulty").and_then(Value::as_str),
    "tags": flatten_tags(raw.get("tags")),
  }))
}

fn absolute_image(url: Option<&Value>, base: &str) -> Option<String> {
  let url = url.and_then(Value::as_str).filter(|url| !url.is_empty())?;

  if url.starts_with("http://") || url.starts_with("https://") {
    return Some(url.to_owned());
  }

  Some(format!("{base}/{}", url.trim_start_matches('/')))
}

/// Upstream sends `time_needed` as either null or a label => duration map, both
/// in Arabic. Flattened to a list so the widget renders it without caring.
///
/// A list of `{label, value}`.
fn flatten_times(times: Option<&Value>) -> Vec<Value> {
  // A JSON list is a PHP array with the keys 0, 1, ..
  let times: Vec<(String, &Value)> = match times {
    Some(Value::Array(items)) => items.iter().enumerate().map(|(label, value)| (label.to_string(), value)).collect(),
    Some(Value::Object(map)) => map.iter().map(|(label, value)| (label.clone(), value)).collect(),
    _ => return Vec::new(),
  };

  let mut out = Vec::new();
  for (label, value) in times {
    if !(value.is_string() || value.is_number() || value.is_boolean()) {
      continue;
    }
    out.push(json!({ "label": php::trim(&label), "value": php::trim(&php::value_to_string(value)) }));
  }

  out
}

fn flatten_tags(tags: Option<&Value>) -> Vec<String> {
  let tags: Vec<&Value> = match tags {
    Some(Value::Array(items)) => items.iter().collect(),
    Some(Value::Object(map)) => map.values().collect(),
    _ => return Vec::new(),
  };

  let mut out = Vec::new();
  for tag in tags {
    let name = if tag.is_array() || tag.is_object() { tag.get("name") } else { Some(tag) };
    if let Some(name) = name.and_then(Value::as_str).filter(|name| !name.is_empty()) {
      out.push(name.to_owned());
    }
  }

  out
}

// PORT STATUS
//   source:     app/Services/Recipes/RecipeOfTheDay.php (197 lines)
//   confidence: medium
//   todos:      0
//   notes:      a module of free functions (no state): for_day(&str) is async and returns the recipe as a serde_json::Value, or an UpstreamUnavailable error that the handler tests with e.is::<UpstreamUnavailable>(); every error of pick_for_day (the client, the config) becomes UpstreamUnavailable, as the PHP catch (\Throwable) did; the cache lifetime is the seconds to the end of the day of laravel::now(); not from verified.md, the forms of prayer_times_service.rs: cache::get::<Value> and cache::put(&key, &value, i64.seconds()), client `.query(json!({..}))`, `response.successful()`, `response.json::<Value>().unwrap_or(Null)`, `now.end_of_day()?` (jiff zoned.rs:1259), `UpstreamUnavailable {..}.into()`; plain Rust to check: a closure over Option<&Value> called twice, Value::get on a list (None) for data_get, `Option<&str>` and `Option<i64>` inside json!; no test yet: RecipeTest.php needs client::fake() with a page-aware answer
//   review:     0 fixed, 0 rejected
