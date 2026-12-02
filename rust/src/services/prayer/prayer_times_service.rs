//! Today's prayer timings for a point, from Aladhan, cached until Damascus
//! midnight. Aladhan also computes the Hijri date (Umm al-Qura basis), which is
//! passed through rather than adding a conversion library.

use laravel::cache;
use laravel::http::client;
use laravel::time::tz::TimeZone;
use laravel::time::{ToSpan, ZonedDateTime};
use serde_json::{Map, Value, json};

use crate::config::services::Services;
use crate::exceptions::upstream_unavailable::UpstreamUnavailable;
use crate::support::php;

const PRAYERS: [&str; 6] = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"];

/// The timings at a point for `today` (a Damascus-zoned day), labelled
/// with the governorate slug (or `custom`). `timings` maps each prayer
/// Aladhan answered (Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha) to a bare
/// `HH:MM`; `hijri` is null when the upstream omits it; `timezone` is the
/// IANA zone the timings are wall-clock times in, null when unknown.
///
/// `{governorate, latitude, longitude, method, timings, hijri, timezone}`.
///
/// Returns `UpstreamUnavailable` when Aladhan fails or answers no timings
/// (never cached: a transient error must not stick for the whole day).
///
/// PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds (foundation.md section 5).
pub async fn today(governorate: &str, lat: f64, lon: f64, method: i64, cache_key: &str, today: &ZonedDateTime) -> laravel::Result<Value> {
  let cached = cache::get::<Value>(cache_key).await?;
  if let Some(cached) = cached.filter(|cached| cached.is_array() || cached.is_object()) {
    return Ok(cached);
  }

  let config = laravel::config();
  let url = format!(
    "{}/{}",
    config.section::<Services>().prayer_url.trim_end_matches('/'),
    php::date_format(today, "d-m-Y")
  );
  // PHP builds the query with `http_build_query`, which prints a float as `(string) $float` does.
  let response = match client::get(url)
    .query(json!({
      "latitude": php::float_str(lat),
      "longitude": php::float_str(lon),
      "method": method,
    }))
    .timeout(5.seconds())
    .await
  {
    Ok(response) => response,
    Err(_) => return Err(upstream_unavailable()),
  };

  // PHP `$response->json(..)` is null for a body that is not JSON.
  let body = response.json::<Value>().unwrap_or(Value::Null);
  let timings = if response.successful() && body["code"].as_i64() == Some(200) {
    body.pointer("/data/timings").cloned().unwrap_or(Value::Null)
  } else {
    Value::Null
  };
  if !(timings.is_array() || timings.is_object()) {
    return Err(upstream_unavailable());
  }

  let mut normalized = Map::new();
  for prayer in PRAYERS {
    if let Some(time) = timings[prayer].as_str() {
      // Upstream sends "04:00" or "04:00 (EEST)"; clients want bare HH:MM.
      normalized.insert(prayer.to_owned(), Value::from(php::substr(time, 0, Some(5))));
    }
  }

  if normalized.is_empty() {
    return Err(upstream_unavailable());
  }

  let payload = json!({
    "governorate": governorate,
    "latitude": php::num(lat),
    "longitude": php::num(lon),
    "method": method,
    "timings": normalized,
    "hijri": hijri(body.pointer("/data/date/hijri").unwrap_or(&Value::Null)),
    "timezone": zone(body.pointer("/data/meta/timezone").unwrap_or(&Value::Null)),
  });

  // Expire with the day too, so a stale entry cannot outlive its key.
  let ttl = today.end_of_day()?.timestamp().as_second() - today.timestamp().as_second() + 1;
  cache::put(cache_key, &payload, ttl.seconds()).await?;

  Ok(payload)
}

/// `{day, month, year}`, or null.
fn hijri(hijri: &Value) -> Value {
  if !(hijri.is_array() || hijri.is_object()) || hijri["day"].is_null() || hijri["year"].is_null() || hijri["month"]["ar"].is_null() {
    return Value::Null;
  }

  // PORT NOTE: `(string)` of an array is a PHP warning, which Laravel turns into a 500. `php::value_to_string` gives
  // the text "Array" there.
  json!({
    "day": php::value_to_string(&hijri["day"]),
    "month": php::value_to_string(&hijri["month"]["ar"]),
    "year": php::value_to_string(&hijri["year"]),
  })
}

// Upstream data, so only a zone PHP knows is passed through.
fn zone(zone: &Value) -> Option<String> {
  let zone = zone.as_str()?;
  if zone.is_empty() || zone.len() > 64 {
    return None;
  }

  // PORT NOTE: PHP `in_array($zone, \DateTimeZone::listIdentifiers(), true)` is exact and has no alias. jiff ignores
  // case and can know alias names (`US/Eastern`, `GMT`, `asia/damascus`), so those pass here and were null in PHP.
  if TimeZone::get(zone).is_ok() { Some(zone.to_owned()) } else { None }
}

// PORT NOTE: PHP `new UpstreamUnavailable('prayer-times', previous: $e)` loses `previous` (upstream_unavailable.rs).
fn upstream_unavailable() -> laravel::Error {
  UpstreamUnavailable {
    message: "prayer-times".to_owned(),
  }
  .into()
}

// PORT STATUS
//   source:     app/Services/Prayer/PrayerTimesService.php (107 lines)
//   confidence: medium
//   todos:      0
//   notes:      a module of free functions (no state), today() returns the payload as a serde_json::Value and takes `today` as &ZonedDateTime; not from verified.md: client `.query(json!({..}))` (client pending.rs:338), `response.json::<Value>()` with `.unwrap_or(Null)` (services.md 5.1), `today.end_of_day()?` and `ttl.seconds()` on an i64 as a cache lifetime, `TimeZone::get(..)` (php.rs:174), `UpstreamUnavailable {..}.into()` to laravel::Error (core/error.rs:227); upstream_unavailable() is a private helper with no PHP source, for the three throw sites
