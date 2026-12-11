//! A JSON column holding a keyed map: always a JSON object when the model is serialised (`{}` when empty, never
//! `[]`). See `crate::support::json_map`.
//!
//! PORT NOTE: Laravel Rust has no `CastsAttributes`. These functions keep the PHP bodies for code that calls the
//! cast by hand. The `$model`, `$key` and `$attributes` parameters are gone: no PHP body reads them.
//!
//! A `Value` here is a PHP value. `Value::String` is the raw column text, as PHP `get` receives it from the driver.
//! `Value::Array` and `Value::Object` are a PHP array. Do not pass the column as the framework decoded it: a stored
//! JSON string would be decoded a second time, where PHP gives null.
//!
//! TODO(port): a model does not go through this module. It declares the column as `Option<serde_json::Value>`, the
//! framework decodes and encodes it, and `#[serde(serialize_with = "eloquent::json_map")]` prints it. That path
//! differs from this cast, and the model units (`GovApp.links`, `OfficialEntity.socials`) must settle each point:
//! - a stored JSON scalar (`5`, `"x"`, `true`) reads as `Some(scalar)` and prints as it is, where `get` gives null;
//! - invalid JSON in an SQLite text column is a read error, where `get` gives null;
//! - a write of `Some(Value::Null)` stores the JSON text `null`, where `set` stores SQL NULL;
//! - the framework writes with serde_json: an empty map is `{}` where PHP stores `[]`, a map keyed `"0".."n-1"`
//!   stays an object where PHP stores a list, a whole float keeps `.0`, and U+2028 is not escaped;
//! - `eloquent::json_map` changes the top level only: a nested `{}` prints `{}` where PHP prints `[]`, and a float
//!   prints its stored text;
//! - verified.md 11.3 reads an `Option<Value>` JSON column only for a plain object. The read of a stored `[]`, of a
//!   stored list and of SQL NULL is not verified on MySQL (JSON column) and on SQLite (text column).
//!
//! PORT NOTE: the decoder and the encoder are not PHP's at the limits. serde_json stops at 128 levels and PHP at
//! 512, so `get` gives `None` from 128 to 512 levels. PHP decodes an integer above 2^63 as a float, serde_json keeps
//! its digits. `php::json_encode` has no depth limit and cannot fail, so the `(string) false` of a failed
//! `json_encode` (the empty text) has no port.

use serde_json::Value;

use crate::support::{json_map, php};

pub fn get(value: Option<Value>) -> Option<Value> {
  let value = value?;

  let decoded = if value.is_array() || value.is_object() {
    Some(value)
  } else {
    // `(string) $value` of a number or a bool decodes to a scalar, which the next line drops, so only a string
    // can give a map.
    value.as_str().and_then(|text| serde_json::from_str::<Value>(text).ok())
  };

  decoded.filter(|decoded| decoded.is_array() || decoded.is_object()).map(php_array)
}

pub fn set(value: Option<&Value>) -> Option<String> {
  // PHP `$value === null`: a PHP null reaches Rust as `None` or as `Value::Null`.
  value.filter(|value| !value.is_null()).map(|value| {
    php::json_encode(
      &php_array(value.clone()),
      php::JsonFlags::UNESCAPED_UNICODE | php::JsonFlags::UNESCAPED_SLASHES,
    )
  })
}

pub fn serialize(value: Value) -> Value {
  if value.is_array() || value.is_object() {
    // PHP holds floats and prints `1.0` as `1`. A `Value` keeps the stored text of a number, so normalize here.
    php::whole_floats_as_integers(json_map::of(php_array(value)))
  } else {
    value
  }
}

/// PORT NOTE: no PHP source. `json_decode($text, true)` gives PHP arrays, and a PHP array whose keys are
/// `0..n-1` in order is a list, also the empty one: `{}` is `[]` and `{"0":"a"}` is `["a"]`, at every depth.
/// A `Value::Object` keeps the difference, so this function removes it.
fn php_array(value: Value) -> Value {
  match value {
    Value::Array(items) => Value::Array(items.into_iter().map(php_array).collect()),
    Value::Object(map) => {
      if map.keys().enumerate().all(|(index, key)| *key == index.to_string()) {
        Value::Array(map.into_iter().map(|(_, item)| php_array(item)).collect())
      } else {
        Value::Object(map.into_iter().map(|(key, item)| (key, php_array(item))).collect())
      }
    }
    other => other,
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  // (column text, `set(get(text))`, the JSON of `serialize(get(text))`), from the PHP bodies on PHP 8.4.24.
  const PHP: &[(&str, Option<&str>, &str)] = &[
    ("{}", Some("[]"), "{}"),
    ("[]", Some("[]"), "{}"),
    (r#"{"0":"a","1":"b"}"#, Some(r#"["a","b"]"#), r#"{"0":"a","1":"b"}"#),
    (r#"{"1":"b","0":"a"}"#, Some(r#"{"1":"b","0":"a"}"#), r#"{"1":"b","0":"a"}"#),
    (r#"{"1":"a"}"#, Some(r#"{"1":"a"}"#), r#"{"1":"a"}"#),
    (r#"{"00":1}"#, Some(r#"{"00":1}"#), r#"{"00":1}"#),
    (r#"{"k":{}}"#, Some(r#"{"k":[]}"#), r#"{"k":[]}"#),
    (r#"{"k":{"0":"a"}}"#, Some(r#"{"k":["a"]}"#), r#"{"k":["a"]}"#),
    (r#"{"0":"a","x":{"0":{"0":1}}}"#, Some(r#"{"0":"a","x":[[1]]}"#), r#"{"0":"a","x":[[1]]}"#),
    (r#"{"n":1.0,"m":1.50}"#, Some(r#"{"n":1,"m":1.5}"#), r#"{"n":1,"m":1.5}"#),
    (r#"{"a":"دمشق/x"}"#, Some(r#"{"a":"دمشق/x"}"#), r#"{"a":"دمشق/x"}"#),
    ("5", None, "null"),
    (r#""x""#, None, "null"),
    (r#""{\"a\":1}""#, None, "null"),
    ("not json", None, "null"),
  ];

  #[test]
  fn the_cast_stores_and_prints_what_php_does() {
    for (text, stored, wire) in PHP {
      let value = get(Some(Value::from(*text)));
      assert_eq!(set(value.as_ref()).as_deref(), *stored, "set(get({text}))");
      assert_eq!(serialize(value.unwrap_or(Value::Null)).to_string(), *wire, "serialize(get({text}))");
    }
  }

  #[test]
  fn a_null_stays_null() {
    assert_eq!(get(None), None);
    assert_eq!(set(None), None);
    assert_eq!(set(Some(&Value::Null)), None);
    assert_eq!(serialize(Value::Null), Value::Null);
  }
}

// PORT STATUS
//   source:     app/Casts/AsJsonMap.php (48 lines)
//   confidence: medium
//   todos:      1
//   notes:      free functions, no cast trait in 0.1.3; nothing calls them yet. Models use eloquent::json_map on the field, and the TODO lists where that path differs from this cast
//   review:     11 fixed, 0 rejected
