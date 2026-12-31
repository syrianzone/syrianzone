//! The newest questions on the Apache Answer instance at answers.syrian.zone,
//! normalized to the handful of fields the widget renders, so an upstream shape
//! change cannot reach the client verbatim.
//!
//! PORT NOTE: the class has no constructor parameter and no property, and no test swaps it, so it is a module of free
//! functions (DECISIONS.md, Structure). `$answers->newest($limit)` is `answers_service::newest(limit).await`.

use laravel::cache;
use laravel::http::client;
use laravel::time::ToSpan;
use serde_json::{Value, json};

use crate::config::services::Services;
use crate::exceptions::upstream_unavailable::UpstreamUnavailable;
use crate::support::php;

const TTL: i64 = 300;

/// A list of `{id, title, url, tags, answer_count, created_at}`: `id`, `title` and `url` are strings, `tags` a list
/// of strings, `answer_count` and `created_at` integers.
///
/// Returns `UpstreamUnavailable` when the instance fails or answers no list
/// (never cached).
///
/// PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds (foundation.md section 5).
pub async fn newest(limit: i64) -> laravel::Result<Value> {
  let key = format!("answers:v2:{limit}");
  let cached = cache::get::<Value>(&key).await?;
  if let Some(cached) = cached.filter(|cached| cached.is_array() || cached.is_object()) {
    return Ok(cached);
  }

  let config = laravel::config();
  let base = config.section::<Services>().answers_url.trim_end_matches('/').to_owned();

  let response = match client::get(format!("{base}/answer/api/v1/question/page"))
    .query(json!({
      "page": 1,
      "page_size": limit,
      "order": "newest",
    }))
    .timeout(5.seconds())
    .await
  {
    Ok(response) => response,
    Err(_) => return Err(upstream_unavailable()),
  };

  // Upstream answers 200 with a `code` in the body, so an HTTP 200 is not
  // enough on its own to call this a success.
  // PHP `$response->json(..)` is null for a body that is not JSON.
  let body = response.json::<Value>().unwrap_or(Value::Null);
  let list = if response.successful() && body["code"].as_i64() == Some(200) {
    body.pointer("/data/list")
  } else {
    None
  };
  let Some(list) = list.and_then(as_array) else {
    return Err(upstream_unavailable());
  };

  let mut items = Vec::new();
  for question in list {
    if question.is_array() || question.is_object() {
      items.push(normalize(question, &base)?);
    }
  }

  let items = Value::Array(items);
  cache::put(&key, &items, TTL.seconds()).await?;

  Ok(items)
}

/// `{id, title, url, tags, answer_count, created_at}`.
fn normalize(q: &Value, base: &str) -> laravel::Result<Value> {
  let id = string_cast(&q["id"])?;

  let mut tags = Vec::new();
  for tag in as_array(&q["tags"]).unwrap_or_default() {
    let name = if tag.is_array() || tag.is_object() {
      // `$tag['display_name'] ?? $tag['slug_name'] ?? ''`: `??` skips a null, and `(string) null` is `''`.
      let name = if tag["display_name"].is_null() {
        &tag["slug_name"]
      } else {
        &tag["display_name"]
      };
      string_cast(name)?
    } else {
      String::new()
    };
    if !name.is_empty() {
      tags.push(name);
    }
  }

  let title = string_cast(&q["title"])?;

  Ok(json!({
    "id": id,
    "title": title,
    // `/questions/{id}` is the canonical permalink and resolves on its
    // own. The upstream `url_title` is the literal placeholder "topic"
    // on every row, so it is deliberately not used to build a slug.
    "url": format!("{base}/questions/{id}"),
    "tags": tags,
    "answer_count": php::value_to_int(&q["answer_count"]),
    "created_at": php::value_to_int(&q["created_at"]),
  }))
}

/// PORT NOTE: no PHP source. PHP `is_array($value)` with its values in order: a decoded JSON list and a decoded JSON
/// object are both PHP arrays, and `foreach` visits the values of an object.
fn as_array(value: &Value) -> Option<Vec<&Value>> {
  match value {
    Value::Array(items) => Some(items.iter().collect()),
    Value::Object(map) => Some(map.values().collect()),
    _ => None,
  }
}

/// PORT NOTE: no PHP source. PHP `(string) $value` on a decoded JSON value. Laravel turns the "Array to string
/// conversion" warning into an ErrorException, a 500, before anything is cached. `php::value_to_string` gives the
/// text "Array" there, so the error is raised here, as in prayer_times_service.rs.
///
/// PORT NOTE: `json_decode` gave a PHP int only for a number that fits an i64, and a float for every other number,
/// which `(string)` prints as `php::float_str` does. The framework turns on `arbitrary_precision`, so a `Number` is
/// the text of the body, and `php::value_to_string` prints that text for an integer past the i64 range (and for
/// `-0`), so a number is cast here.
fn string_cast(value: &Value) -> laravel::Result<String> {
  match value {
    Value::Array(_) | Value::Object(_) => Err(laravel::Error::msg("Array to string conversion")),
    Value::Number(number) => Ok(match number.as_i64() {
      Some(int) => int.to_string(),
      None => php::float_str(number.to_string().parse().unwrap_or(0.0)),
    }),
    _ => Ok(php::value_to_string(value)),
  }
}

// PORT NOTE: PHP `new UpstreamUnavailable('answers', previous: $e)` loses `previous` (upstream_unavailable.rs).
fn upstream_unavailable() -> laravel::Error {
  UpstreamUnavailable {
    message: "answers".to_owned(),
  }
  .into()
}

// PORT STATUS
//   source:     app/Services/Answers/AnswersService.php (91 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of free functions; newest(i64) -> laravel::Result<Value> (a JSON list, or what the cache holds), the handler catches e.is::<UpstreamUnavailable>() for its 502; every form is the one of the green prayer_times_service.rs: cache::get::<Value> and cache::put(&key, &Value, i64.seconds()), client::get(String).query(json!({..})).timeout(..) matched on Err, response.json::<Value>().unwrap_or(Null), response.successful(), body.pointer(..), UpstreamUnavailable {..}.into(); the private string_cast (500 on an array, as PHP's warning; a Number that is not an i64 prints through php::float_str, as json_decode's float did, because arbitrary_precision keeps the body text), as_array (PHP is_array plus foreach over a list or an object) and upstream_unavailable have no PHP source; title is cast before the json! so the `?` sits outside the macro, in the PHP order (id, tags, title)
//   review:     1 fixed, 0 rejected
