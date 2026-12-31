//! A user's device settings in the types the contract documents.
//!
//! The settings endpoint validates loosely typed input (`"1"` is a boolean, `"33.51"` a number), so values are cast
//! here before they are stored, and again when they are read, which brings rows saved before the cast to the same
//! types. Keys the API doesn't know pass through unchanged.
//!
//! PORT NOTE: a PHP `array` is a `serde_json::Value` that is a JSON object or a JSON list here, and `is_array` is
//! true for both. `normalize` and `present` take a `Value`, because a client can store the settings as a list
//! (`{"settings":[true]}` passes the `array` rule). PHP raised a `TypeError` for any other value, and Rust passes it
//! through unchanged.

use serde_json::{Map, Value};

use crate::support::json_map;
use crate::support::php;

const BOOLEANS: [&str; 5] = ["showWeather", "showPrayerTimes", "showEvents", "useCustomCoords", "muslimUseCustomCoords"];

const FLOATS: [&str; 4] = ["customLat", "customLon", "muslimLat", "muslimLon"];

const INTEGERS: [&str; 6] = [
  "muslimMethod",
  "quranLastPage",
  "quranLastJuz",
  "quranPageAt",
  "quranRadioBytes",
  "quranRadioSeconds",
];

pub fn normalize(mut settings: Value) -> Value {
  // PORT NOTE: the keys of a list are integers, and the strict `in_array` matches none of the names, so PHP left
  // every item of a list as it was.
  if let Value::Object(map) = &mut settings {
    for (key, value) in map {
      if value.is_null() {
        continue;
      }

      *value = match key.as_str() {
        key if BOOLEANS.contains(&key) => filter_bool(value).map_or(Value::Null, Value::Bool),
        // `php::num`: PHP prints a whole float without a fraction, in the stored JSON and in the response.
        // PORT NOTE: numeric text past the float range (`"1e999"`) is `null` here, because `php::num` gives `null` for
        // an infinite float. PHP kept INF, and `json_encode` then failed. The write path stops it with
        // `numeric|between` (AccountRules.php:197), so only a row stored before those rules can hold one.
        key if FLOATS.contains(&key) => {
          if php::value_is_numeric(value) {
            php::num(php::value_to_float(value))
          } else {
            Value::Null
          }
        }
        key if INTEGERS.contains(&key) => {
          if php::value_is_numeric(value) {
            Value::from(php::value_to_int(value))
          } else {
            Value::Null
          }
        }
        "prayerLog" => {
          if is_array(value) {
            prayer_log(value.take())
          } else {
            Value::Null
          }
        }
        _ => continue,
      };
    }
  }

  settings
}

/// The settings for a response: normalized, with every keyed map (the settings, the prayer log and each of its days)
/// a JSON object.
pub fn present(settings: Value) -> Value {
  let mut settings = normalize(settings);

  // PORT NOTE: the map is built before the `if`, because the loop borrows `settings` and the assignment changes it.
  let days = match settings.get("prayerLog") {
    Some(prayer_log) if is_array(prayer_log) => {
      let mut days = Map::new();
      for (day, prayers) in entries(prayer_log) {
        days.insert(day, if is_array(prayers) { json_map::of(prayers.clone()) } else { Value::Null });
      }
      Some(days)
    }
    _ => None,
  };
  if let (Some(days), Value::Object(settings)) = (days, &mut settings) {
    settings.insert("prayerLog".to_owned(), json_map::of(Value::Object(days)));
  }

  json_map::of(settings)
}

fn prayer_log(mut log: Value) -> Value {
  for prayers in values_mut(&mut log) {
    if !is_array(prayers) {
      *prayers = Value::Null;

      continue;
    }
    for done in values_mut(prayers) {
      *done = Value::Bool(filter_bool(done).unwrap_or(false));
    }
  }

  log
}

// ***** PHP idioms over a decoded JSON value (no PHP source) *****

/// PHP `is_array` for a decoded JSON value: a list or a map.
fn is_array(value: &Value) -> bool {
  value.is_array() || value.is_object()
}

/// PHP `filter_var($value, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE)` for a decoded JSON value. A bool passes
/// as it is, an array fails, and a number goes through its text (checked on PHP 8.4: `1.0` is true, `2` is null).
/// Without the flag PHP gives false for `None`.
fn filter_bool(value: &Value) -> Option<bool> {
  match value {
    Value::Bool(flag) => Some(*flag),
    Value::Array(_) | Value::Object(_) => None,
    other => php::filter_bool(&php::value_to_string(other)),
  }
}

/// The `$key => $value` pairs of a PHP `foreach`. The key of a list item is its position.
fn entries(value: &Value) -> Vec<(String, &Value)> {
  match value {
    Value::Array(items) => items.iter().enumerate().map(|(index, item)| (index.to_string(), item)).collect(),
    Value::Object(map) => map.iter().map(|(key, item)| (key.clone(), item)).collect(),
    _ => Vec::new(),
  }
}

/// The values of a PHP array, to change in place. The keys and their order stay.
fn values_mut(value: &mut Value) -> Box<dyn Iterator<Item = &mut Value> + '_> {
  match value {
    Value::Array(items) => Box::new(items.iter_mut()),
    Value::Object(map) => Box::new(map.values_mut()),
    _ => Box::new(std::iter::empty()),
  }
}

// PORT STATUS
//   source:     app/Support/UserSettings.php (88 lines)
//   confidence: high
//   todos:      0
//   notes:      normalize takes and returns a serde_json::Value (an object, or a list that passes unchanged); present takes a Value and returns an object, also for a list ({"0":..}); a float goes through php::num, so an infinite float is null (PORT NOTE)
//   review:     1 fixed, 0 rejected (earlier run: 0 fixed, 0 rejected)
