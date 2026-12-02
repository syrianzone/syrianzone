//! URL encoding as PHP does it. `rawurlencode` is RFC 3986, `urlencode` is the form encoding with `+` for a space.
//!
//! Golden values: `tests/fixtures/golden/hash_url.json`, written by `porting/golden/hash_url.php`.

use serde_json::Value;

use super::number::float_str;

fn percent_encode(s: &str, keeps_tilde: bool, plus_for_space: bool) -> String {
  let mut out = String::with_capacity(s.len());
  for byte in s.bytes() {
    match byte {
      b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => out.push(char::from(byte)),
      b'~' if keeps_tilde => out.push('~'),
      b' ' if plus_for_space => out.push('+'),
      _ => out.push_str(&format!("%{byte:02X}")),
    }
  }

  out
}

/// PHP `rawurlencode($s)`: every byte but letters, digits and `-_.~` becomes `%XX`, with uppercase hex.
pub fn rawurlencode(s: &str) -> String {
  percent_encode(s, true, false)
}

/// PHP `urlencode($s)`: as `rawurlencode`, but a space is `+` and `~` is `%7E`.
pub fn urlencode(s: &str) -> String {
  percent_encode(s, false, true)
}

/// The `$encoding_type` of `http_build_query`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum QueryEncoding {
  /// `PHP_QUERY_RFC1738`, the PHP default: values go through `urlencode`.
  Rfc1738,
  /// `PHP_QUERY_RFC3986`, which Laravel's `Arr::query()` and its paginator use: values go through `rawurlencode`.
  Rfc3986,
}

/// PHP `http_build_query($params, '', '&', $encoding)`. `params` is a JSON object, or a list whose keys are its
/// indexes. A `null` value and an empty array are left out, `true` is `1`, `false` is `0`, a float prints as
/// `float_str` prints it, and a nested value is `key%5Bsub%5D=value`.
pub fn http_build_query(params: &Value, encoding: QueryEncoding) -> String {
  let mut pairs = Vec::new();
  push_pairs(&mut pairs, None, params, encoding);

  pairs.join("&")
}

fn push_pairs(pairs: &mut Vec<String>, prefix: Option<&str>, value: &Value, encoding: QueryEncoding) {
  let encode = |s: &str| match encoding {
    QueryEncoding::Rfc1738 => urlencode(s),
    QueryEncoding::Rfc3986 => rawurlencode(s),
  };
  let mut push = |key: &str, item: &Value| {
    let key = match prefix {
      Some(prefix) => format!("{prefix}%5B{}%5D", encode(key)),
      None => encode(key),
    };
    match item {
      Value::Null => {}
      Value::Array(_) | Value::Object(_) => push_pairs(pairs, Some(&key), item, encoding),
      Value::Bool(flag) => pairs.push(format!("{key}={}", u8::from(*flag))),
      Value::Number(number) if number.is_f64() => pairs.push(format!("{key}={}", encode(&float_str(number.as_f64().unwrap_or(0.0))))),
      Value::Number(number) => pairs.push(format!("{key}={number}")),
      Value::String(text) => pairs.push(format!("{key}={}", encode(text))),
    }
  };

  match value {
    Value::Object(map) => map.iter().for_each(|(key, item)| push(key, item)),
    Value::Array(items) => items.iter().enumerate().for_each(|(index, item)| push(&index.to_string(), item)),
    _ => {}
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/hash_url.json");

  #[test]
  fn every_golden_url_matches_php() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in &cases {
      let args = case["args"].as_array().expect("args");
      let got = match case["fn"].as_str().expect("a function name") {
        "rawurlencode" => rawurlencode(args[0].as_str().expect("a string")),
        "urlencode" => urlencode(args[0].as_str().expect("a string")),
        "http_build_query" => {
          let encoding = if args[1] == "rfc3986" {
            QueryEncoding::Rfc3986
          } else {
            QueryEncoding::Rfc1738
          };
          http_build_query(&args[0], encoding)
        }
        _ => continue,
      };
      assert_eq!(Value::from(got), case["out"], "{} {}", case["fn"], case["args"]);
      checked += 1;
    }
    assert!(checked > 60, "the golden file lost cases: {checked}");
  }
}
