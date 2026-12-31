//! Events from the F3alia GraphQL API, filtered to "happening today" (or not
//! finished yet) here because the upstream query can only filter by start
//! date, normalized and cached for the day.
//!
//! PORT NOTE: the class has no constructor parameter and no property, and no test swaps it, so it is a module of free
//! functions (DECISIONS.md, Structure). `$events->forDay(..)` is `events_service::for_day(..).await`.

use laravel::cache;
use laravel::http::client;
use laravel::time::ToSpan;
use serde_json::{Value, json};

use crate::config::services::Services;
use crate::exceptions::upstream_unavailable::UpstreamUnavailable;
use crate::support::php;

const TTL: i64 = 600;

const LIMIT: usize = 10;

// fetched wide because the "today" filter runs here, not upstream: asking for
// 10 would let a run of future-dated events crowd out today's.
const FETCH_SIZE: i64 = 60;

// PORT NOTE: the PHP heredoc without the indentation of its closing marker, which PHP strips from every line, and
// without a final line break.
const QUERY: &str = r"query GetEvents($province: Province, $fromDate: Date, $size: Int!) {
    getAllEventsForVisitor(page: 0, size: $size, province: $province, fromDate: $fromDate) {
        totalElements
        content {
            id
            name
            address
            isOnline
            eventLink
            province
            provinceName
            isFree
            ticketPrice
            eventDate
            eventTime
            endDate
            endTime
            category { nameAr nameEn }
            owner { organizerName logoImage }
        }
    }
}";

/// Up to ten events for a governorate (its F3alia province, or null for all
/// of Syria). An empty governorate falls back to all of Syria rather than
/// showing nothing, and says so in `is_fallback`.
///
/// `scope` is `today` or `upcoming`. The payload is `{governorate, is_fallback, events}`, each event `{id, name,
/// description, url, address, is_online, is_free, ticket_price, event_date, event_time, province, provinceName,
/// category, organizer}` with `ticket_price` a number or null, and `event_time`, `category` and `organizer` a string
/// or null.
///
/// Returns `UpstreamUnavailable` when F3alia fails or answers no list (never cached).
///
/// PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds (foundation.md section 5).
pub async fn for_day(governorate: &str, province: Option<&str>, scope: &str, today: &str) -> laravel::Result<Value> {
  // The date is part of the key so a cached payload cannot outlive the
  // day it describes: at midnight every key rolls over.
  let cache_key = format!("events:v2:{scope}:{governorate}:{today}");
  let cached = cache::get::<Value>(&cache_key).await?;
  if let Some(cached) = cached.filter(|cached| cached.is_array() || cached.is_object()) {
    return Ok(cached);
  }

  let mut events = fetch(province, today, scope).await?;

  let mut is_fallback = false;
  if events.is_empty() && province.is_some() {
    let all = fetch(None, today, scope).await?;
    if !all.is_empty() {
      events = all;
      is_fallback = true;
    }
  }

  // `array_slice($events, 0, self::LIMIT)`.
  events.truncate(LIMIT);

  let payload = json!({
    "governorate": governorate,
    "is_fallback": is_fallback,
    "events": events,
  });

  cache::put(&cache_key, &payload, TTL.seconds()).await?;

  Ok(payload)
}

// The normalized events for the scope. Any upstream problem throws, and a
// failure is never cached: a transient error must not stick for the whole ttl.
async fn fetch(province: Option<&str>, today: &str, scope: &str) -> laravel::Result<Vec<Value>> {
  let config = laravel::config();
  let url = config.section::<Services>().events_url.clone();

  let response = match client::post(url)
    .timeout(8.seconds())
    .accept_json()
    .json(json!({
      "query": QUERY,
      "variables": {
        "province": province,
        "fromDate": today,
        "size": FETCH_SIZE,
      },
    }))
    .await
  {
    Ok(response) => response,
    Err(_) => return Err(upstream_unavailable()),
  };

  if !response.successful() {
    return Err(upstream_unavailable());
  }

  // graphql answers 200 with an `errors` array on a failed query, so the
  // status code alone says nothing about whether we got data
  // PHP `$response->json(..)` is null for a body that is not JSON.
  let body = response.json::<Value>().unwrap_or(Value::Null);
  if php::truthy(&body["errors"]) {
    return Err(upstream_unavailable());
  }

  let content = body.pointer("/data/getAllEventsForVisitor/content");
  let Some(content) = content.and_then(as_array) else {
    return Err(upstream_unavailable());
  };

  let mut events = Vec::new();
  for raw in content {
    if !(raw.is_array() || raw.is_object()) || raw["id"].is_null() {
      continue;
    }
    let matches = if scope == "upcoming" {
      happening_from(raw, today)
    } else {
      happening_today(raw, today)
    };
    if !matches {
      continue;
    }
    events.push(normalize(raw)?);
  }

  Ok(events)
}

// "Today" is an interval, not a start date. A workshop running the 16th to the
// 30th is happening today; one starting tomorrow is not. Upstream only offers
// fromDate, so the interval test lives here.
fn happening_today(raw: &Value, today: &str) -> bool {
  let Some(start) = raw["eventDate"].as_str().filter(|start| !start.is_empty()) else {
    return false;
  };

  // a single-day event has no distinct end, so it ends when it starts
  let end = raw["endDate"].as_str().filter(|end| !end.is_empty()).unwrap_or(start);

  // iso dates compare correctly as strings
  // PORT NOTE: PHP compares two strings as numbers only when both are numeric. `today` is a `Y-m-d` text, so PHP
  // compared bytes as `strcmp` does, and so does `str` here.
  start <= today && end >= today
}

// Anything that has not finished yet: the homepage spotlight asks for the
// next event, not only today's.
fn happening_from(raw: &Value, today: &str) -> bool {
  let Some(start) = raw["eventDate"].as_str().filter(|start| !start.is_empty()) else {
    return false;
  };

  start >= today
}

/// `{id, name, description, url, address, is_online, is_free, ticket_price, event_date, event_time, province,
/// provinceName, category, organizer}`.
fn normalize(raw: &Value) -> laravel::Result<Value> {
  let id = string_cast(&raw["id"])?;
  let category = &raw["category"];
  let owner = &raw["owner"];
  let is_free = php::truthy(&raw["isFree"]);
  let price = &raw["ticketPrice"];

  let name = string_cast(&raw["name"])?;
  let description = string_cast(&raw["description"])?;
  // some rows come back without a link; the platform resolves an event by id
  let url = if php::truthy(&raw["eventLink"]) {
    string_cast(&raw["eventLink"])?
  } else {
    format!("https://app.f3alia.com/?event_id={id}")
  };
  let address = string_cast(&raw["address"])?;
  // null rather than 0 for a free event, so the widget never renders "0 ل.س"
  let ticket_price = if is_free || price.is_null() {
    Value::Null
  } else {
    php::num(php::value_to_float(price))
  };
  let event_date = string_cast(&raw["eventDate"])?;
  let event_time = if php::truthy(&raw["eventTime"]) {
    Some(string_cast(&raw["eventTime"])?)
  } else {
    None
  };
  let province = string_cast(&raw["province"])?;
  let province_name = string_cast(&raw["provinceName"])?;
  // `$category['nameAr']` inside `empty()` is no key of a null, a text or a list, so `category` is null for those.
  let category_name = if php::truthy(&category["nameAr"]) {
    Some(string_cast(&category["nameAr"])?)
  } else {
    None
  };
  let organizer = if php::truthy(&owner["organizerName"]) {
    Some(string_cast(&owner["organizerName"])?)
  } else {
    None
  };

  Ok(json!({
    "id": id,
    "name": name,
    "description": description,
    "url": url,
    "address": address,
    "is_online": php::truthy(&raw["isOnline"]),
    "is_free": is_free,
    "ticket_price": ticket_price,
    "event_date": event_date,
    "event_time": event_time,
    // the event's own province, for the "showing all of Syria" fallback label
    "province": province,
    "provinceName": province_name,
    "category": category_name,
    "organizer": organizer,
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

// PORT NOTE: PHP `new UpstreamUnavailable('events', previous: $e)` loses `previous` (upstream_unavailable.rs).
fn upstream_unavailable() -> laravel::Error {
  UpstreamUnavailable {
    message: "events".to_owned(),
  }
  .into()
}

// PORT STATUS
//   source:     app/Services/Events/EventsService.php (210 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of free functions; for_day(&str, Option<&str>, &str, &str) -> laravel::Result<Value>, the handler passes provinces.get(&governorate).map(String::as_str) and catches e.is::<UpstreamUnavailable>() for its 502; forms of the green prayer_times_service.rs (cache::get::<Value>, cache::put(&key, &Value, i64.seconds()), response.json::<Value>().unwrap_or(Null), successful(), pointer, UpstreamUnavailable {..}.into()) and of the green index_now.rs (client::post(String).timeout(..).accept_json().json(json!({..})) matched on Err); Option<&str> in json! prints null for PHP's null province; the private as_array, string_cast and upstream_unavailable have no PHP source (string_cast prints a Number that is not an i64 through php::float_str, as json_decode's float did, because arbitrary_precision keeps the body text); normalize casts every field before the json! so each `?` sits outside the macro, in the PHP order; ticket_price goes through php::num so 5000.0 prints 5000 as PHP did
//   review:     1 fixed, 0 rejected
