//! `json_encode` of PHP 8.4, byte for byte, for the places where the bytes matter: a hash, an ETag, a size limit,
//! a stored text, an MCP reply. `serde_json::to_string` differs in three ways: it does not escape `/` and non-ASCII
//! text, it prints the float `1.0` as `1.0`, and it indents with two spaces.
//!
//! Golden values: `tests/fixtures/golden/json.json`, written by `porting/golden/json.php`.

use std::ops::{BitOr, BitOrAssign};

use serde_json::Value;

use super::number::json_float;

/// The `JSON_*` flags of PHP that the app passes to `json_encode`. Combine them with `|`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct JsonFlags(u8);

impl JsonFlags {
  /// No flag: `/` is `\/` and every non-ASCII character is `\uXXXX`.
  pub const NONE: Self = Self(0);
  /// `JSON_UNESCAPED_SLASHES`: `/` stays `/`.
  pub const UNESCAPED_SLASHES: Self = Self(1);
  /// `JSON_UNESCAPED_UNICODE`: non-ASCII text stays as it is. U+2028 and U+2029 are still escaped.
  pub const UNESCAPED_UNICODE: Self = Self(1 << 1);
  /// `JSON_PRETTY_PRINT`: one value on each line, four spaces of indent, `": "` after a key.
  pub const PRETTY_PRINT: Self = Self(1 << 2);
  /// `JSON_HEX_TAG`: `<` and `>` are `<` and `>`.
  pub const HEX_TAG: Self = Self(1 << 3);
  /// `JSON_HEX_AMP`: `&` is `&`.
  pub const HEX_AMP: Self = Self(1 << 4);
  /// `JSON_HEX_APOS`: `'` is `'`.
  pub const HEX_APOS: Self = Self(1 << 5);
  /// `JSON_HEX_QUOT`: `"` is `"`.
  pub const HEX_QUOT: Self = Self(1 << 6);
  /// The flags of the Blade `@json` directive: `JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT`.
  pub const BLADE: Self = Self(Self::HEX_TAG.0 | Self::HEX_APOS.0 | Self::HEX_AMP.0 | Self::HEX_QUOT.0);

  /// Whether every flag of `flag` is set.
  pub const fn has(self, flag: Self) -> bool {
    self.0 & flag.0 == flag.0
  }
}

impl BitOr for JsonFlags {
  type Output = Self;

  fn bitor(self, other: Self) -> Self {
    Self(self.0 | other.0)
  }
}

impl BitOrAssign for JsonFlags {
  fn bitor_assign(&mut self, other: Self) {
    self.0 |= other.0;
  }
}

/// PHP `json_encode($value, $flags)`. A `Value::Object` is a PHP array with string keys or an object, a
/// `Value::Array` is a list. A float prints as PHP prints it: `1.0` is `1`, `1e25` is `1.0e+25`.
pub fn json_encode(value: &Value, flags: JsonFlags) -> String {
  let mut out = String::new();
  write_value(&mut out, value, flags, 0);

  out
}

fn write_value(out: &mut String, value: &Value, flags: JsonFlags, depth: usize) {
  match value {
    Value::Null => out.push_str("null"),
    Value::Bool(true) => out.push_str("true"),
    Value::Bool(false) => out.push_str("false"),
    Value::Number(number) if number.is_f64() => out.push_str(&json_float(number.as_f64().unwrap_or(0.0))),
    Value::Number(number) => out.push_str(&number.to_string()),
    Value::String(text) => write_string(out, text, flags),
    Value::Array(items) if items.is_empty() => out.push_str("[]"),
    Value::Array(items) => {
      out.push('[');
      for (index, item) in items.iter().enumerate() {
        if index > 0 {
          out.push(',');
        }
        write_line(out, flags, depth + 1);
        write_value(out, item, flags, depth + 1);
      }
      write_line(out, flags, depth);
      out.push(']');
    }
    Value::Object(map) if map.is_empty() => out.push_str("{}"),
    Value::Object(map) => {
      out.push('{');
      for (index, (key, item)) in map.iter().enumerate() {
        if index > 0 {
          out.push(',');
        }
        write_line(out, flags, depth + 1);
        write_string(out, key, flags);
        out.push_str(if flags.has(JsonFlags::PRETTY_PRINT) { ": " } else { ":" });
        write_value(out, item, flags, depth + 1);
      }
      write_line(out, flags, depth);
      out.push('}');
    }
  }
}

fn write_line(out: &mut String, flags: JsonFlags, depth: usize) {
  if flags.has(JsonFlags::PRETTY_PRINT) {
    out.push('\n');
    out.push_str(&"    ".repeat(depth));
  }
}

/// Whether the character is written as `\uXXXX`: a control character, or a non-ASCII character unless
/// `JSON_UNESCAPED_UNICODE` is set. PHP escapes the two line separators also with that flag.
fn escapes(c: char, flags: JsonFlags) -> bool {
  if c.is_ascii() {
    return c < ' ';
  }

  !flags.has(JsonFlags::UNESCAPED_UNICODE) || matches!(c, '\u{2028}' | '\u{2029}')
}

fn write_string(out: &mut String, text: &str, flags: JsonFlags) {
  out.push('"');
  for c in text.chars() {
    match c {
      '"' if flags.has(JsonFlags::HEX_QUOT) => out.push_str("\\u0022"),
      '"' => out.push_str("\\\""),
      '\\' => out.push_str("\\\\"),
      '/' if !flags.has(JsonFlags::UNESCAPED_SLASHES) => out.push_str("\\/"),
      '\u{8}' => out.push_str("\\b"),
      '\u{c}' => out.push_str("\\f"),
      '\n' => out.push_str("\\n"),
      '\r' => out.push_str("\\r"),
      '\t' => out.push_str("\\t"),
      '<' if flags.has(JsonFlags::HEX_TAG) => out.push_str("\\u003C"),
      '>' if flags.has(JsonFlags::HEX_TAG) => out.push_str("\\u003E"),
      '&' if flags.has(JsonFlags::HEX_AMP) => out.push_str("\\u0026"),
      '\'' if flags.has(JsonFlags::HEX_APOS) => out.push_str("\\u0027"),
      c if escapes(c, flags) => {
        let mut units = [0_u16; 2];
        for unit in c.encode_utf16(&mut units) {
          out.push_str(&format!("\\u{unit:04x}"));
        }
      }
      c => out.push(c),
    }
  }
  out.push('"');
}

#[cfg(test)]
mod tests {
  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/json.json");

  fn flags_of(names: &Value) -> JsonFlags {
    let mut flags = JsonFlags::NONE;
    for name in names.as_array().expect("a list of flag names") {
      flags |= match name.as_str().expect("a flag name") {
        "UNESCAPED_SLASHES" => JsonFlags::UNESCAPED_SLASHES,
        "UNESCAPED_UNICODE" => JsonFlags::UNESCAPED_UNICODE,
        "PRETTY_PRINT" => JsonFlags::PRETTY_PRINT,
        "HEX_TAG" => JsonFlags::HEX_TAG,
        "HEX_AMP" => JsonFlags::HEX_AMP,
        "HEX_APOS" => JsonFlags::HEX_APOS,
        "HEX_QUOT" => JsonFlags::HEX_QUOT,
        other => panic!("no flag named {other}"),
      };
    }

    flags
  }

  #[test]
  fn every_golden_case_matches_php() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    for case in &cases {
      let args = case["args"].as_array().expect("args");
      let got = json_encode(&args[0], flags_of(&args[1]));
      assert_eq!(Value::from(got), case["out"], "json_encode with {}", args[1]);
    }
    assert!(cases.len() > 500, "the golden file lost cases: {}", cases.len());
  }

  #[test]
  fn flags_combine() {
    let flags = JsonFlags::UNESCAPED_UNICODE | JsonFlags::UNESCAPED_SLASHES;
    assert!(flags.has(JsonFlags::UNESCAPED_UNICODE) && flags.has(JsonFlags::UNESCAPED_SLASHES));
    assert!(!flags.has(JsonFlags::PRETTY_PRINT));
    assert_eq!(JsonFlags::default(), JsonFlags::NONE);
    assert_eq!(
      JsonFlags::BLADE,
      JsonFlags::HEX_TAG | JsonFlags::HEX_APOS | JsonFlags::HEX_AMP | JsonFlags::HEX_QUOT
    );
    // The golden call of php-to-rust.md section 13.
    let value = serde_json::json!({ "q": "دمشق/حلب", "n": 1.0, "v": [0.5] });
    assert_eq!(
      json_encode(&value, JsonFlags::NONE),
      r#"{"q":"\u062f\u0645\u0634\u0642\/\u062d\u0644\u0628","n":1,"v":[0.5]}"#
    );
    assert_eq!(json_encode(&value, JsonFlags::UNESCAPED_UNICODE), r#"{"q":"دمشق\/حلب","n":1,"v":[0.5]}"#);
    assert_eq!(json_encode(&value, flags), r#"{"q":"دمشق/حلب","n":1,"v":[0.5]}"#);
  }
}
