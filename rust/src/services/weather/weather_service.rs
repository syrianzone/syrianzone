//! Current conditions (OpenWeather) and a five-day forecast (Open-Meteo) for a
//! point, fetched server-side and cached.
//!
//! Server-side because the weather worker answers with a fixed
//! `access-control-allow-origin: https://syrian.zone`, so a browser call fails
//! everywhere except production, and so the answer can be cached.

use laravel::cache;
use laravel::http::client;
use laravel::time::ToSpan;
use serde_json::{Value, json};

use crate::config::services::Services;
use crate::exceptions::upstream_unavailable::UpstreamUnavailable;
use crate::support::php;

const TTL: i64 = 600;

// The forecast is a separate upstream with a much flatter curve: a daily
// min/max does not meaningfully move every ten minutes, so it gets its own
// key and its own ttl rather than being thrown away with the current reading.
const FORECAST_TTL: i64 = 3600;

const FORECAST_DAYS: i64 = 5;

/// The conditions at a point, labelled with the governorate slug (or
/// `custom`). The forecast is best effort: an empty list when its upstream
/// fails.
///
/// `{governorate, temp, description, icon, forecast: [{date, min, max, code}]}`.
///
/// Returns `UpstreamUnavailable` when the current-conditions upstream fails or
/// answers without a temperature (never cached).
///
/// PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds (as prayer_times_service.rs).
pub async fn current(governorate: &str, lat: f64, lon: f64, cache_key: &str) -> laravel::Result<Value> {
  let cached = cache::get::<Value>(cache_key).await?;
  if let Some(cached) = cached.filter(|cached| cached.is_array() || cached.is_object()) {
    return Ok(cached);
  }

  let config = laravel::config();
  let services = config.section::<Services>();
  // PORT NOTE: Guzzle builds the query with `http_build_query`, which prints a float as `(string) $float` does and
  // leaves a null `appid` out. `.query` also leaves a null out (client pending.rs:636).
  // PORT NOTE: PHP `new UpstreamUnavailable('weather', previous: $e)` loses `previous` (upstream_unavailable.rs).
  let url = services.openweather_url.clone();
  let key = services.openweather_key.clone();
  let response = match client::get(url)
    .query(json!({
      "lat": php::float_str(lat),
      "lon": php::float_str(lon),
      "appid": key,
      "units": "metric",
    }))
    .timeout(5.seconds())
    .await
  {
    Ok(response) => response,
    Err(_) => return Err(upstream_unavailable()),
  };

  // PHP `$response->json(..)` is null for a body that is not JSON.
  let body = response.json::<Value>().unwrap_or(Value::Null);
  let temp = if response.successful() {
    body.pointer("/main/temp").cloned().unwrap_or(Value::Null)
  } else {
    Value::Null
  };
  if !php::value_is_numeric(&temp) {
    return Err(upstream_unavailable());
  }

  let description = body.pointer("/weather/0/description").unwrap_or(&Value::Null);
  let icon = body.pointer("/weather/0/icon").unwrap_or(&Value::Null);
  // `(string)` of an array is a PHP warning, which Laravel turns into a 500 before the payload is cached.
  // `php::value_to_string` gives the text "Array" there, so the error is raised here.
  for value in [description, icon] {
    if value.is_array() || value.is_object() {
      return Err(laravel::Error::msg("Array to string conversion"));
    }
  }

  let payload = json!({
    "governorate": governorate,
    "temp": php::float_to_int(php::round(php::value_to_float(&temp), 0)),
    "description": php::value_to_string(description),
    "icon": php::value_to_string(icon),
    "forecast": forecast(lat, lon).await?,
  });

  cache::put(cache_key, &payload, TTL.seconds()).await?;

  Ok(payload)
}

// Open-Meteo, the same provider and url conventions SyriaClimateService
// already uses here: free, no key, and the daily block is exactly the three
// series the widget needs. Every failure path returns [] rather than throwing,
// because this runs inside a request whose primary job is current conditions.
//
// The WMO code is passed through raw. Its Arabic label, and the Arabic of the
// `description` above, live in resources/data/weather.json (`Domain/weather`),
// the same table SyriaClimateService and the environmental aggregator read, so
// display vocabulary stays in one place instead of being split across the
// boundary.
/// `[{date, min, max, code}]`.
async fn forecast(lat: f64, lon: f64) -> laravel::Result<Value> {
  // Keyed by the point, not the label: every custom location is
  // labelled `custom`, and each must get its own forecast.
  let key = format!("weather:v3:forecast:{}:{}", php::float_str(lat), php::float_str(lon));
  let cached = cache::get::<Value>(&key).await?;
  if let Some(cached) = cached.filter(|cached| !cached.is_null()) {
    return Ok(cached);
  }

  let response = match client::get("https://api.open-meteo.com/v1/forecast")
    .query(json!({
      "latitude": php::float_str(lat),
      "longitude": php::float_str(lon),
      "daily": "temperature_2m_max,temperature_2m_min,weather_code",
      "timezone": "auto",
      "forecast_days": FORECAST_DAYS,
    }))
    .timeout(5.seconds())
    .await
  {
    Ok(response) => response,
    Err(_) => return Ok(json!([])),
  };

  if !response.successful() {
    return Ok(json!([]));
  }

  let daily = response
    .json::<Value>()
    .ok()
    .and_then(|body| body.get("daily").cloned())
    .unwrap_or(Value::Null);
  if !(daily.is_array() || daily.is_object()) || !(daily["time"].is_array() || daily["time"].is_object()) {
    return Ok(json!([]));
  }

  // `foreach ($daily['time'] as $i => $date)`: a list gives its indexes, a map its keys.
  let time: Vec<(String, &Value)> = match &daily["time"] {
    Value::Array(items) => items.iter().enumerate().map(|(i, date)| (i.to_string(), date)).collect(),
    Value::Object(map) => map.iter().map(|(i, date)| (i.clone(), date)).collect(),
    _ => Vec::new(),
  };

  let mut days = Vec::new();
  for (i, date) in time {
    let min = offset(&daily["temperature_2m_min"], &i);
    let max = offset(&daily["temperature_2m_max"], &i);
    if min.is_null() || max.is_null() {
      continue;
    }

    // PHP `(string)` of an array is a warning, and `round()` of an array or of a text that is not a number is a
    // TypeError. Both are a 500 with nothing cached, so they are errors here.
    if date.is_array() || date.is_object() {
      return Err(laravel::Error::msg("Array to string conversion"));
    }
    for value in [min, max] {
      if value.is_array() || value.is_object() || value.as_str().is_some_and(|text| !php::is_numeric(text)) {
        return Err(laravel::Error::msg("round(): Argument #1 ($num) must be of type int|float"));
      }
    }

    days.push(json!({
      "date": php::value_to_string(date),
      "min": php::float_to_int(php::round(php::value_to_float(min), 0)),
      "max": php::float_to_int(php::round(php::value_to_float(max), 0)),
      "code": php::value_to_int(offset(&daily["weather_code"], &i)),
    }));
  }

  if days.is_empty() {
    // not cached: a malformed answer must not stick for the whole ttl
    return Ok(json!([]));
  }

  let days = Value::Array(days);
  cache::put(&key, &days, FORECAST_TTL.seconds()).await?;

  Ok(days)
}

/// PHP `$series[$i] ?? null`, with `$i` a key of the `time` list.
///
/// PORT NOTE: PHP also read one byte of a text series (`"abc"[0]`). Here a series that is not a list or a map gives
/// null, so that day is skipped where PHP failed in `round()` with a 500.
fn offset<'a>(series: &'a Value, i: &str) -> &'a Value {
  let value = match series {
    Value::Array(items) => i.parse::<usize>().ok().and_then(|i| items.get(i)),
    Value::Object(map) => map.get(i),
    _ => None,
  };

  value.unwrap_or(&Value::Null)
}

// PORT NOTE: one home for the two `throw new UpstreamUnavailable('weather')` sites, as prayer_times_service.rs has.
fn upstream_unavailable() -> laravel::Error {
  UpstreamUnavailable {
    message: "weather".to_owned(),
  }
  .into()
}

// PORT STATUS
//   source:     app/Services/Weather/WeatherService.php (143 lines)
//   confidence: medium
//   todos:      0
//   notes:      a module of free functions (no state), same forms as the reviewed prayer_times_service.rs; current(&str, f64, f64, &str) returns the payload as a serde_json::Value, and the handler tests `e.is::<UpstreamUnavailable>()` for the 502; forecast returns a Value list; offset and upstream_unavailable are private helpers with no PHP method; `"appid": Option<String>` in json! is null when the key is unset and `.query` drops it; not from verified.md: `.query(json!({..}))` (client pending.rs:338, text_pairs at 636), `response.successful()` (response.rs:52), `response.json::<Value>()` with a fallback (response.rs:112), `i64.seconds()` as a cache lifetime and `cache::put(&str, &Value, ..)` (services.md section 4, as prayer_times_service.rs), `laravel::Error::msg` (core/error.rs:114), `UpstreamUnavailable {..}.into()` (core/error.rs:452); tests/Feature/WeatherTest.php asserts `lat=35.5317` and `lat=52.5&` in the sent URL, which php::float_str gives
