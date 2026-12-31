// Server-side proxy for the aladhan timings API, mirroring WeatherController.
// The widget used to call aladhan straight from the browser, which only works
// because that host happens to send a permissive CORS header today. The
// weather worker taught us what happens when a third party's CORS policy is
// load-bearing: it broke on staging and on localhost. Fetching server-side has
// no CORS at all and gives us caching the direct call never had.
//
// Only a fixed governorate list is served: coordinates are never accepted
// from the client, so this cannot become an open proxy and the cache stays
// bounded. The list and its centres are the shared table in
// resources/data/governorates.json, which WeatherController reads too.

// AlAdhan calculation methods. The table is resources/data/prayer.json, which
// Domain/prayer/methods.ts reads too: `methods` is what the pickers offer, and
// `unlisted_method_ids` are ids the endpoint has always accepted (a client
// that stored one keeps it instead of being silently reset). 3 (Muslim World
// League, Fajr 18° / Isha 17°) is the Syrian standard and the default. The
// method is a fiqh choice, never a coder default: the /muslim route exposes
// this list to the user instead of hardcoding a silent HighLatitudeRule (see
// Itqan #720).

use std::f64::consts::PI;

use laravel::cache;
use laravel::http::client;
use laravel::prelude::*;
use laravel::time::civil;
use serde_json::{Map, Value, json};

use crate::config::services::Services;
use crate::exceptions::upstream_unavailable::UpstreamUnavailable;
use crate::http::responses::envelope::Envelope;
use crate::services::prayer::prayer_rules::ShowInput;
use crate::services::prayer::prayer_times_service;
use crate::support::facts;
use crate::support::php;
use crate::support::validation::strict_query::strict_query;

// Only the six the widgets render. Aladhan also returns Imsak, Midnight and
// the night thirds, which nothing on the board uses.
const PRAYERS: [&str; 6] = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"];

const KAABA_LAT: f64 = 21.4225;

const KAABA_LNG: f64 = 39.8262;

// PORT NOTE: the PHP keys are 1 to 12. Index with the month minus 1.
const SYRIAN_MONTHS_AR: [&str; 12] = [
  "كانون الثاني",
  "شباط",
  "آذار",
  "نيسان",
  "أيار",
  "حزيران",
  "تموز",
  "آب",
  "أيلول",
  "تشرين الأول",
  "تشرين الثاني",
  "كانون الأول",
];

const WEEKDAYS_AR: [&str; 7] = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/// Every calculation method id the endpoint accepts.
pub fn methods() -> laravel::Result<Vec<i64>> {
  facts::prayer_method_ids()
}

pub fn default_method() -> laravel::Result<i64> {
  Ok(php::value_to_int(offset(facts::prayer()?, "default_method")?))
}

/// The governorate ids the endpoint accepts.
fn governorate_ids() -> laravel::Result<Vec<&'static Value>> {
  Ok(facts::governorates()?.into_iter().filter_map(|row| row.get("id")).collect())
}

fn coords_for(governorate: &str) -> laravel::Result<(f64, f64)> {
  let Some(row) = facts::governorate(governorate)? else {
    return Err(laravel::Error::msg(format!("Unknown governorate: {governorate}")));
  };

  Ok((php::value_to_float(offset(row, "lat")?), php::value_to_float(offset(row, "lng")?)))
}

// Timings are for a calendar day in Syria, so the day boundary that matters is
// Damascus midnight, not the app timezone or the visitor's clock.
fn timezone() -> laravel::Result<String> {
  Ok(php::value_to_string(&facts::syria()?["timezone"]))
}

/// Remember an upstream failure for ten minutes and report no data.
async fn mark_failed(key: &str) -> laravel::Result<Option<Value>> {
  cache::put(&format!("{key}:failed"), true, 10.minutes()).await?;

  Ok(None)
}

/// Cached daily prayer timings for one Syrian governorate (used by both the
/// JSON API and server-rendered /muslim/prayer/{city} pages). Returns None on
/// transient upstream failure so SSR pages still render gracefully.
///
/// `{governorate, latitude, longitude, method, timings, hijri}`.
///
/// PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds (foundation.md section 5).
pub async fn timings_for_governorate(governorate: &str, method: Option<i64>) -> laravel::Result<Option<Value>> {
  if !governorate_ids()?.iter().any(|id| id.as_str() == Some(governorate)) {
    return Ok(None);
  }

  let resolved_method = match method {
    Some(method) => method,
    None => default_method()?,
  };
  let today = laravel::now().in_tz(&timezone()?)?;
  let key = format!("prayer:{governorate}:{resolved_method}:{}", php::date_format(&today, "Y-m-d"));

  let cached = cache::get::<Value>(&key).await?;
  if let Some(cached) = cached.filter(|cached| cached.is_array() || cached.is_object()) {
    return Ok(Some(cached));
  }

  // A recent failure is remembered briefly so an upstream outage does not
  // make every page view wait for the timeout again.
  if cache::has(&format!("{key}:failed")).await? {
    return Ok(None);
  }

  let (lat, lon) = coords_for(governorate)?;

  let config = laravel::config();
  let url = format!(
    "{}/{}",
    config.section::<Services>().prayer_url.trim_end_matches('/'),
    php::date_format(&today, "d-m-Y")
  );
  // PORT NOTE: Guzzle builds the query with `http_build_query`, which prints a float as `(string) $float` does
  // (prayer_times_service.rs has the PHP probe).
  let response = match client::get(url)
    .query(json!({
      "latitude": php::float_str(lat),
      "longitude": php::float_str(lon),
      "method": resolved_method,
    }))
    .timeout(5.seconds())
    .await
  {
    Ok(response) => response,
    Err(_) => return mark_failed(&key).await,
  };

  // PHP `$response->json(..)` is null for a body that is not JSON.
  let body = response.json::<Value>().unwrap_or(Value::Null);
  if !response.successful() || body["code"].as_i64() != Some(200) {
    return mark_failed(&key).await;
  }

  let timings = body.pointer("/data/timings").unwrap_or(&Value::Null);
  if !(timings.is_array() || timings.is_object()) {
    return mark_failed(&key).await;
  }

  let mut normalized = Map::new();
  for prayer in PRAYERS {
    if !timings[prayer].is_null() {
      // `(string)` of an array is a PHP warning, which Laravel turns into a 500.
      if timings[prayer].is_array() || timings[prayer].is_object() {
        return Err(laravel::Error::msg("Array to string conversion"));
      }
      // PORT NOTE: when byte 5 is inside a character, PHP keeps the half character. `php::substr` leaves it out. The
      // loop of monthly_calendar_for_governorate does the same, and there PHP cached the cut text to the end of the
      // month.
      let time = php::value_to_string(&timings[prayer]);
      normalized.insert(prayer.to_owned(), Value::from(php::substr(&time, 0, Some(5))));
    }
  }

  if normalized.is_empty() {
    return mark_failed(&key).await;
  }

  let payload = json!({
    "governorate": governorate,
    "latitude": php::num(lat),
    "longitude": php::num(lon),
    "method": resolved_method,
    "timings": normalized,
    "hijri": parse_hijri(body.pointer("/data/date/hijri").unwrap_or(&Value::Null))?,
  });

  let ttl = today.end_of_day()?.timestamp().as_second() - today.timestamp().as_second() + 1;
  cache::put(&key, &payload, ttl.seconds()).await?;

  Ok(Some(payload))
}

/// Cached monthly prayer timetable for the current Gregorian month in Syria
/// time. Returns None on upstream failure so pages degrade gracefully to today.
///
/// `{year, month, month_ar, days}`, and each day is `{date, gregorian_day, weekday_ar, hijri_day, hijri_month,
/// hijri_year, timings}`.
pub async fn monthly_calendar_for_governorate(governorate: &str, method: Option<i64>) -> laravel::Result<Option<Value>> {
  if !governorate_ids()?.iter().any(|id| id.as_str() == Some(governorate)) {
    return Ok(None);
  }

  let resolved_method = match method {
    Some(method) => method,
    None => default_method()?,
  };
  let today = laravel::now().in_tz(&timezone()?)?;
  let year = i64::from(today.year());
  let month = i64::from(today.month());
  let key = format!("prayer:calendar:{governorate}:{resolved_method}:{}", php::date_format(&today, "Y-m"));

  let cached = cache::get::<Value>(&key).await?;
  if let Some(cached) = cached.filter(|cached| cached.is_array() || cached.is_object()) {
    return Ok(Some(cached));
  }

  // A recent failure is remembered briefly so an upstream outage does not
  // make every page view wait for the timeout again.
  if cache::has(&format!("{key}:failed")).await? {
    return Ok(None);
  }

  let (lat, lon) = coords_for(governorate)?;

  let response = match client::get(format!("{}/calendar/{year}/{month}", calendar_base_url()))
    .query(json!({
      "latitude": php::float_str(lat),
      "longitude": php::float_str(lon),
      "method": resolved_method,
    }))
    .timeout(6.seconds())
    .await
  {
    Ok(response) => response,
    Err(_) => return mark_failed(&key).await,
  };

  let body = response.json::<Value>().unwrap_or(Value::Null);
  if !response.successful() || body["code"].as_i64() != Some(200) {
    return mark_failed(&key).await;
  }

  // A PHP array is a JSON list or a JSON object, and `foreach` reads the values of both.
  let raw_days: Vec<&Value> = match &body["data"] {
    Value::Array(list) => list.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  };
  if raw_days.is_empty() {
    return mark_failed(&key).await;
  }

  let mut days: Vec<Value> = Vec::new();
  for entry in raw_days {
    if !(entry.is_array() || entry.is_object()) {
      continue;
    }
    let timings = &entry["timings"];
    let greg_date = &entry["date"]["gregorian"]["date"];
    let (true, Some(greg_date)) = (timings.is_array() || timings.is_object(), greg_date.as_str()) else {
      continue;
    };

    let Some(parsed) = create_from_format_d_m_y(greg_date) else {
      continue;
    };

    let mut normalized = Map::new();
    for prayer in PRAYERS {
      if !timings[prayer].is_null() {
        // `(string)` of an array is a PHP warning, which Laravel turns into a 500.
        if timings[prayer].is_array() || timings[prayer].is_object() {
          return Err(laravel::Error::msg("Array to string conversion"));
        }
        // PORT NOTE: `php::substr` leaves out a half character that PHP keeps (see timings_for_governorate).
        let time = php::value_to_string(&timings[prayer]);
        normalized.insert(prayer.to_owned(), Value::from(php::substr(&time, 0, Some(5))));
      }
    }

    if normalized.is_empty() {
      continue;
    }

    let hijri = parse_hijri(&entry["date"]["hijri"])?;
    days.push(json!({
      "date": php::date_format(&parsed, "Y-m-d"),
      "gregorian_day": i64::from(parsed.day()),
      "weekday_ar": WEEKDAYS_AR[usize::from(parsed.weekday().to_sunday_zero_offset().unsigned_abs())],
      "hijri_day": hijri["day"].as_str().unwrap_or_default(),
      "hijri_month": hijri["month"].as_str().unwrap_or_default(),
      "hijri_year": hijri["year"].as_str().unwrap_or_default(),
      "timings": normalized,
    }));
  }

  if days.is_empty() {
    return mark_failed(&key).await;
  }

  let payload = json!({
    "year": year,
    "month": month,
    "month_ar": month_ar(month),
    "days": days,
  });

  let ttl = today.last_of_month()?.end_of_day()?.timestamp().as_second() - today.timestamp().as_second() + 1;
  cache::put(&key, &payload, ttl.seconds()).await?;

  Ok(Some(payload))
}

/// Qibla bearing from true north toward the Kaaba (21.4225, 39.8262).
///
/// `{degrees, direction_ar, description_ar}`, or None.
// PORT NOTE: the first test of the direction keeps the PHP form, which clippy wants as a range.
#[allow(clippy::manual_range_contains)]
pub fn qibla_for_governorate(governorate: &str) -> laravel::Result<Option<Value>> {
  let Some(gov) = facts::governorate(governorate)? else {
    return Ok(None);
  };

  let lat1 = deg2rad(php::value_to_float(offset(gov, "lat")?));
  let lon1 = deg2rad(php::value_to_float(offset(gov, "lng")?));
  let lat2 = deg2rad(KAABA_LAT);
  let lon2 = deg2rad(KAABA_LNG);
  let d_lon = lon2 - lon1;

  let y = d_lon.sin() * lat2.cos();
  let x = lat1.cos() * lat2.sin() - lat1.sin() * lat2.cos() * d_lon.cos();
  let bearing = (rad2deg(y.atan2(x)) + 360.0) % 360.0;
  let degrees = php::round(bearing, 1);

  let direction = if bearing >= 337.5 || bearing < 22.5 {
    "الشمال"
  } else if bearing < 67.5 {
    "الشمال الشرقي"
  } else if bearing < 112.5 {
    "الشرق"
  } else if bearing < 157.5 {
    "الجنوب الشرقي"
  } else if bearing < 202.5 {
    "الجنوب"
  } else if bearing < 247.5 {
    "الجنوب الغربي"
  } else if bearing < 292.5 {
    "الغرب"
  } else {
    "الشمال الغربي"
  };

  let formatted_degrees = php::number_format(degrees, 1, ".", "");
  let name_ar = php::value_to_string(offset(gov, "name_ar")?);
  let description = format!("يتجه القبلة في {name_ar} بزاوية {formatted_degrees}° من الشمال الحقيقي باتجاه {direction} نحو الكعبة المشرفة.");

  Ok(Some(json!({
    "degrees": php::num(degrees),
    "direction_ar": direction,
    "description_ar": description,
  })))
}

/// Today's date in Asia/Damascus for SSR consistency.
///
/// `{iso, gregorian_ar}`.
pub fn today_syria_info() -> laravel::Result<Value> {
  let today = laravel::now().in_tz(&timezone()?)?;
  let weekday = WEEKDAYS_AR[usize::from(today.weekday().to_sunday_zero_offset().unsigned_abs())];
  let month = month_ar(i64::from(today.month()));

  Ok(json!({
    "iso": php::date_format(&today, "Y-m-d"),
    "gregorian_ar": format!("{weekday}، {} {month} {}", php::date_format(&today, "j"), php::date_format(&today, "Y")),
  }))
}

fn calendar_base_url() -> String {
  let config = laravel::config();
  let services = config.section::<Services>();
  let timings_url = services.prayer_url.trim_end_matches('/');

  match timings_url.strip_suffix("/timings") {
    Some(base) => base.to_owned(),
    None => "https://api.aladhan.com/v1".to_owned(),
  }
}

pub async fn show(request: Request) -> laravel::Result<Response> {
  // PHP built the rule array from both fact files for every request, so a file that does not load is a 500 before
  // the rules run (prayer_rules.rs).
  facts::governorates()?;
  facts::prayer_method_ids()?;
  // TODO(port): `strict_query` checks the trimmed query and then decodes the raw one (strict_query.rs:48). A value
  // with a U+200B or a U+FEFF at its end passes the rules and decodes to `None`: `method` then becomes the default
  // method without a word, and `latitude`, `longitude` or `governorate` answer the 422 below, where PHP used the
  // trimmed value. The fix is in strict_query: decode from the normalized input.
  let validated: ShowInput = strict_query(&request).await?;

  let method = match validated.method {
    Some(method) => method,
    None => default_method()?,
  };
  let today = laravel::now().in_tz(&timezone()?)?;

  // Custom coordinates (diaspora / custom city): unlike weather, prayer is
  // deliberately NOT clamped to the Syria bbox, the user may be anywhere.
  // Rounded to 1 decimal (about 11 km, under half a minute of prayer time)
  // before keying so nearby points share one cache entry and the key space
  // stays bounded (no open-proxy cache blowup).
  let governorate: String;
  let key: String;
  let lat: f64;
  let lon: f64;
  if let (Some(latitude), Some(longitude)) = (validated.latitude, validated.longitude) {
    lat = php::round(latitude, 1) + 0.0;
    lon = php::round(longitude, 1) + 0.0;
    governorate = "custom".to_owned();
    key = format!(
      "prayer:v2:custom:{}:{}:{method}:{}",
      php::float_str(lat),
      php::float_str(lon),
      php::date_format(&today, "Y-m-d")
    );
  } else {
    let Some(given) = validated.governorate.filter(|given| php::truthy_str(given)) else {
      return Ok(Json(json!({ "message": "المحافظة مطلوبة أو إحداثيات صالحة" })).with_status(422));
    };
    governorate = given;
    // the date is part of the key, so the entry rolls over at Damascus midnight
    // on its own instead of relying on a ttl landing on the boundary
    key = format!("prayer:v2:{governorate}:{method}:{}", php::date_format(&today, "Y-m-d"));
    (lat, lon) = coords_for(&governorate)?;
  }

  let payload = match prayer_times_service::today(&governorate, lat, lon, method, &key, &today).await {
    Ok(payload) => payload,
    Err(error) if error.is::<UpstreamUnavailable>() => {
      return Ok(Json(json!({ "message": "تعذر تحميل المواقيت" })).with_status(502));
    }
    Err(error) => return Err(error),
  };

  // The timings are for one Damascus day. No HTTP cache may keep them past
  // midnight, or a client that reloads at midnight gets yesterday's times.
  let max_age = 300_i64.min(today.end_of_day()?.timestamp().as_second() - today.timestamp().as_second() + 1);

  // Symfony sorts the directives: PHP sent `max-age=N, public` (DECISIONS.md, wire format).
  Ok(Envelope::make(payload).with_header("cache-control", format!("max-age={max_age}, public")))
}

/// `{day, month, year}`, or null.
fn parse_hijri(hijri: &Value) -> laravel::Result<Value> {
  if !(hijri.is_array() || hijri.is_object()) || hijri["day"].is_null() || hijri["year"].is_null() || hijri["month"]["ar"].is_null() {
    return Ok(Value::Null);
  }

  // `(string)` of an array is a PHP warning, which Laravel turns into a 500. `php::value_to_string` gives the text
  // "Array" there, so the error is raised here (the same as prayer_times_service.rs).
  for value in [&hijri["day"], &hijri["month"]["ar"], &hijri["year"]] {
    if value.is_array() || value.is_object() {
      return Err(laravel::Error::msg("Array to string conversion"));
    }
  }

  Ok(json!({
    "day": php::value_to_string(&hijri["day"]),
    "month": php::value_to_string(&hijri["month"]["ar"]),
    "year": php::value_to_string(&hijri["year"]),
  }))
}

// PORT NOTE: no PHP source. `self::SYRIAN_MONTHS_AR[$month] ?? ''` for the 1-based PHP key, at its two sites.
fn month_ar(month: i64) -> &'static str {
  usize::try_from(month - 1)
    .ok()
    .and_then(|index| SYRIAN_MONTHS_AR.get(index))
    .copied()
    .unwrap_or_default()
}

// PORT NOTE: no PHP source. PHP `$array[$key]` with no `??`: a missing key was a warning that Laravel raised as an
// `ErrorException`, a 500. A JSON `null` is a key that exists. The same helper is in support/seo/pages.rs.
fn offset(array: &'static Value, key: &str) -> laravel::Result<&'static Value> {
  array
    .get(key)
    .ok_or_else(|| laravel::Error::msg(format!("Undefined array key \"{key}\"")))
}

// PORT NOTE: no PHP source. `Carbon::createFromFormat('d-m-Y', ..)` as PHP 8.4.24 parses it (probed): one or two
// ASCII digits, `-`, one or two digits, `-`, one to four digits, and nothing before or after. PHP checks no range.
// The month rolls over first and the day second: `31-02-2026` is March 3, `00-12-2026` is November 30,
// `01-13-2026` is January 1 of 2027 and `99-99-2026` is June 7 of 2034. `None` is where Carbon threw. jiff has no
// year above 9999, so `99-99-9999` is `None` here and PHP kept it as the year 10007. PHP also kept the current time
// of day, which nothing reads.
fn create_from_format_d_m_y(text: &str) -> Option<civil::Date> {
  let digits = |part: &str, max: usize| -> Option<i64> {
    if part.is_empty() || part.len() > max || !part.bytes().all(|byte| byte.is_ascii_digit()) {
      return None;
    }
    part.parse().ok()
  };

  let mut parts = text.split('-');
  let (Some(day), Some(month), Some(year), None) = (parts.next(), parts.next(), parts.next(), parts.next()) else {
    return None;
  };
  let day = digits(day, 2)?;
  let month = digits(month, 2)?;
  let year = i16::try_from(digits(year, 4)?).ok()?;

  civil::Date::new(year, 1, 1)
    .ok()?
    .checked_add((month - 1).months())
    .ok()?
    .checked_add((day - 1).days())
    .ok()
}

// PORT NOTE: PHP `deg2rad` is `(deg / 180) * M_PI` and `rad2deg` is `(rad / M_PI) * 180`. `f64::to_radians` and
// `f64::to_degrees` multiply by one constant and can differ in the last bit.
fn deg2rad(degrees: f64) -> f64 {
  (degrees / 180.0) * PI
}

fn rad2deg(radians: f64) -> f64 {
  (radians / PI) * 180.0
}

// PORT STATUS
//   source:     app/Http/Controllers/PrayerController.php (444 lines)
//   confidence: medium
//   todos:      1
//   notes:      a module of free functions; show(request: Request) reads ShowInput with strict_query and calls the free fn prayer_times_service::today (no Inject); the four static methods return a serde_json::Value payload in laravel::Result<Option<Value>> (today_syria_info: Result<Value>), so their later callers (the /muslim pages) await timings_for_governorate and monthly_calendar_for_governorate; month_ar, offset, create_from_format_d_m_y, deg2rad and rad2deg are private helpers with no PHP source; offset(..) takes the `&'static Value` that facts::prayer() and facts::governorate() return; not from verified.md: cache::has/get::<Value>/put(&str key, bool or &Value, Span) (cache.rs:347, 360, 399), client `.query(json!({..}))`, `response.successful()`, `response.json::<Value>()` (as prayer_times_service.rs), `error.is::<UpstreamUnavailable>()` (core error.rs:227), `Envelope.with_header(..)` through IntoResponse (http into_response.rs:111) with a String value, `civil::Date::new(i16, i8, i8)` and `.checked_add(n.months())` / `.checked_add(n.days())` with an i64 through ToSpan of the prelude (jiff civil/date.rs:246, 1342, span.rs:3778), `#[allow(clippy::manual_range_contains)]` on qibla_for_governorate (not confirmed that the lint fires on this operand order), the TODO in show() waits for strict_query to decode the normalized input, `.weekday().to_sunday_zero_offset()`, `.last_of_month()?.end_of_day()?`, `(lat, lon) = ..` destructuring assignment into deferred `let`s
//   review:     5 fixed, 0 rejected
