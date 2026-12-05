use std::sync::LazyLock;

use laravel::console::{Console, command};
use laravel::http::client;
use laravel::prelude::*;
use laravel::time::civil;
use regex::Regex;
use serde_json::{Map, Value, json};

use crate::config::services::Services;
use crate::support::facts;
use crate::support::php;

const WEEKDAYS_AR: [&str; 7] = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/// Fetch Ramadan imsakiya timetable for all Syrian governorates from AlAdhan and write resources/data/imsakiya/{hijriYear}.json
#[command("prayer:imsakiya")]
// TODO(port): UNVERIFIED: `default_value_t` on a positional argument. verified.md 14.7 has it on an option only. The
// macro passes the attribute to clap as it is (macros src/command.rs:196).
pub async fn handle(#[arg(default_value_t = 1448)] hijri_year: i64, console: &mut Console) -> laravel::Result<u8> {
  // PORT NOTE: PHP `(int)` made a junk argument 0, which the range check refused. clap refuses it with exit 2.
  // A negative value such as `-5` never reached the range check in PHP either: Symfony reads it as a short option
  // and fails with exit 1 ("The "-5" option does not exist"). clap reads it the same way and exits 2.
  if !(1400..=1600).contains(&hijri_year) {
    console.error(format!("Invalid Hijri year: {hijri_year}"));

    return Ok(1);
  }

  let method = php::value_to_int(&facts::prayer()?["default_method"]);
  let timezone = &facts::syria()?["timezone"];
  let base_url = calendar_base_url();
  let endpoint = format!("{base_url}/hijriCalendar/{hijri_year}/9");

  let mut governorates_data: Map<String, Value> = Map::new();
  let mut expected_start_date: Value = Value::Null;
  let mut expected_end_date: Value = Value::Null;
  let mut days_count = 0;

  for gov in facts::governorates()? {
    let id = php::value_to_string(&gov["id"]);
    console.info(format!("Fetching Ramadan {hijri_year} timetable for {id}..."));

    // PORT NOTE: Guzzle builds the query with `http_build_query`, which prints a float as `(string) $float` does
    // (36.0 is `36`). The form of prayer_times_service.rs.
    let response = client::get(endpoint.as_str())
      .query(json!({
        "latitude": php::float_str(php::value_to_float(&gov["lat"])),
        "longitude": php::float_str(php::value_to_float(&gov["lng"])),
        "method": method,
        "timezonestring": timezone,
      }))
      .timeout(15.seconds())
      .await?;

    let body = response.json::<Value>().unwrap_or(Value::Null);
    if !response.successful() || body["code"].as_i64() != Some(200) {
      console.error(format!("Failed to fetch imsakiya for {id}: HTTP {}", response.status().as_u16()));

      return Ok(1);
    }

    // PHP `is_array` is true for a JSON list and for a JSON object, and `foreach` walks the values of both.
    let days: Vec<&Value> = match &body["data"] {
      Value::Array(days) => days.iter().collect(),
      Value::Object(days) => days.values().collect(),
      _ => Vec::new(),
    };
    if days.is_empty() {
      console.error(format!("Empty calendar data for {id}"));

      return Ok(1);
    }

    let mut rows: Vec<Value> = Vec::new();
    for day in days {
      let Some(row) = normalize_day(day) else {
        console.error(format!("Malformed day entry for {id}"));

        return Ok(1);
      };
      rows.push(row);
    }

    if expected_start_date.is_null() && !rows.is_empty() {
      expected_start_date = rows[0]["date"].clone();
      expected_end_date = rows[rows.len() - 1]["date"].clone();
      days_count = rows.len();
    }

    // PORT NOTE: PHP stored the rows before this block. The insert moves them, so it comes last.
    governorates_data.insert(id, Value::Array(rows));
  }

  let governorates_count = governorates_data.len();
  let payload = json!({
    "meta": {
      "hijri_year": hijri_year,
      "method": method,
      "source": endpoint,
      "timezone": timezone,
      "generated_at": php::to_iso8601_string(&laravel::now()),
      "expected_start_date": expected_start_date,
      "expected_end_date": expected_end_date,
      "days_count": days_count,
      "day_offset": 0,
      "minute_offset": 0,
      "official_source_url": null,
    },
    "governorates": governorates_data,
  });

  // PORT NOTE: `rust/resources/data` is a link to the `resources/data` of the PHP app (foundation.md section 1),
  // so the file lands where PHP wrote it.
  let dir = laravel::config().app.resource_path("data/imsakiya");
  tokio::fs::create_dir_all(&dir).await?;
  let target = dir.join(format!("{hijri_year}.json"));
  tokio::fs::write(
    &target,
    php::json_encode(
      &payload,
      php::JsonFlags::PRETTY_PRINT | php::JsonFlags::UNESCAPED_UNICODE | php::JsonFlags::UNESCAPED_SLASHES,
    ) + "\n",
  )
  .await?;

  console.info(format!(
    "Wrote {} ({days_count} days × {governorates_count} governorates).",
    target.display()
  ));

  Ok(0)
}

fn calendar_base_url() -> String {
  let config = laravel::config();
  let timings_url = config.section::<Services>().prayer_url.trim_end_matches('/');

  match timings_url.strip_suffix("/timings") {
    Some(base_url) => base_url.to_owned(),
    None => "https://api.aladhan.com/v1".to_owned(),
  }
}

/// The row `{hijri_day, date, weekday_ar, imsak, fajr, sunrise, dhuhr, asr, maghrib, isha}`, or None.
fn normalize_day(day: &Value) -> Option<Value> {
  if !day.is_object() && !day.is_array() {
    return None;
  }

  let timings = &day["timings"];
  let gregorian_date = &day["date"]["gregorian"]["date"];
  let hijri_day = &day["date"]["hijri"]["day"];

  if (!timings.is_object() && !timings.is_array()) || hijri_day.is_null() {
    return None;
  }
  let gregorian_date = gregorian_date.as_str()?;

  let parsed_date = create_from_format_d_m_y(gregorian_date)?;

  let imsak = strip_time(&timings["Imsak"]);
  let fajr = strip_time(&timings["Fajr"]);
  let sunrise = strip_time(&timings["Sunrise"]);
  let dhuhr = strip_time(&timings["Dhuhr"]);
  let asr = strip_time(&timings["Asr"]);
  let maghrib = strip_time(&timings["Maghrib"]);
  let isha = strip_time(&timings["Isha"]);

  let (Some(imsak), Some(fajr), Some(sunrise), Some(dhuhr), Some(asr), Some(maghrib), Some(isha)) = (imsak, fajr, sunrise, dhuhr, asr, maghrib, isha)
  else {
    return None;
  };

  Some(json!({
    "hijri_day": php::value_to_int(hijri_day),
    "date": php::date_format(&parsed_date, "Y-m-d"),
    "weekday_ar": WEEKDAYS_AR[usize::from(parsed_date.weekday().to_sunday_zero_offset().unsigned_abs())],
    "imsak": imsak,
    "fajr": fajr,
    "sunrise": sunrise,
    "dhuhr": dhuhr,
    "asr": asr,
    "maghrib": maghrib,
    "isha": isha,
  }))
}

fn strip_time(value: &Value) -> Option<String> {
  static TIME: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/(\d{2}:\d{2})/"));

  let value = value.as_str()?;

  let found = TIME.captures(php::trim(value))?;

  found.get(1).map(|group| group.as_str().to_owned())
}

// PORT NOTE: no PHP source. `Carbon::createFromFormat('d-m-Y', ..)` as PHP 8.4 parses it: one or two ASCII digits,
// `-`, one or two digits, `-`, one to four digits, and nothing before or after. PHP checks no range, the month rolls
// over first and the day second (`31-02-2026` is March 3). `None` is where Carbon threw. A copy of the private helper
// of http/handlers/prayer.rs, which has the probe notes.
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

// PORT STATUS
//   source:     app/Console/Commands/PrayerImsakiya.php (190 lines)
//   confidence: medium
//   todos:      1
//   notes:      handle returns laravel::Result<u8>; a day row and the payload are serde_json::Value built with json! (preserve_order keeps the PHP key order), governorates is a Map keyed by the governorate id; the file is written with php::json_encode (PRETTY_PRINT, UNESCAPED_UNICODE, UNESCAPED_SLASHES) plus a line feed, byte for byte as PHP; calls the real facts::prayer(), syria(), governorates() and Services.prayer_url; a connection error of the client goes out through `?` as PHP's uncaught ConnectionException; create_from_format_d_m_y is a copy of the private helper of http/handlers/prayer.rs (a shared helper would remove the copy); not from verified.md, all as prayer_times_service.rs and handlers/prayer.rs: client .query(json!({..})) with a &Value inside, response.json::<Value>(), civil::Date::new, checked_add with ToSpan, weekday().to_sunday_zero_offset(), laravel::config().app.resource_path; tokio::fs::create_dir_all and write with `?` (io::Error into laravel::Error); junk argument exits 2 where PHP printed "Invalid Hijri year: 0"; a negative argument is an unknown option for clap (exit 2) and for Symfony (exit 1)
//   review:     1 fixed, 0 rejected
