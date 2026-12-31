//! Truthiness, casts, rounding and the text of a number, as PHP 8.4 does them with the php.ini of the app
//! (`precision = 14`, `serialize_precision = -1`).
//!
//! Golden values: `tests/fixtures/golden/number.json`, written by `porting/golden/number.php`.

use serde_json::{Number, Value};

use super::text::trim;

// ***** truthiness *****

/// PHP `(bool) $string`, and so `empty()`, `?:` and `if ($s)`: only `""` and `"0"` are false. `"0.0"`, `" "` and
/// `"false"` are true.
pub fn truthy_str(s: &str) -> bool {
  !s.is_empty() && s != "0"
}

/// PHP `(bool) $value` for a decoded JSON value: false for `null`, `false`, `0`, `0.0`, `""`, `"0"` and an empty
/// array. A JSON object is a PHP array here (`json_decode($s, true)`), so an empty object is false too.
pub fn truthy(value: &Value) -> bool {
  match value {
    Value::Null => false,
    Value::Bool(flag) => *flag,
    Value::Number(number) => number.as_f64().is_some_and(|x| x != 0.0),
    Value::String(s) => truthy_str(s),
    Value::Array(items) => !items.is_empty(),
    Value::Object(map) => !map.is_empty(),
  }
}

/// Laravel `blank($string)`: true when `trim()` leaves nothing. `filled($s)` is `!blank_str(s)`. The trim is PHP's,
/// so a string of U+00A0 is not blank.
pub fn blank_str(s: &str) -> bool {
  trim(s).is_empty()
}

/// Laravel `blank($value)` for a decoded JSON value: `null`, a blank string and an empty array are blank. A number
/// and a boolean never are: `blank(0)` and `blank(false)` are false.
pub fn blank(value: &Value) -> bool {
  match value {
    Value::Null => true,
    Value::String(s) => blank_str(s),
    Value::Bool(_) | Value::Number(_) => false,
    Value::Array(items) => items.is_empty(),
    Value::Object(map) => map.is_empty(),
  }
}

// ***** numeric strings *****

/// The whitespace that PHP allows before and after a numeric string.
const NUMERIC_SPACE: &[u8] = b" \t\n\r\x0B\x0C";

struct Numeric<'a> {
  /// The number, without the whitespace around it.
  text: &'a str,
  /// Whether it has a fraction or an exponent.
  float: bool,
  /// Whether nothing but whitespace follows it.
  whole: bool,
}

/// The number that starts a string, as PHP reads it: whitespace, a sign, digits with an optional fraction, an
/// optional exponent. `"12abc"` gives `12`, `"1e"` gives `1`, `"0x1A"` gives `0`.
fn numeric_prefix(s: &str) -> Option<Numeric<'_>> {
  let bytes = s.as_bytes();
  let digits = |from: usize| bytes[from..].iter().take_while(|byte| byte.is_ascii_digit()).count();
  let spaces = |from: usize| bytes[from..].iter().take_while(|byte| NUMERIC_SPACE.contains(byte)).count();

  let start = spaces(0);
  let mut at = start;
  if matches!(bytes.get(at), Some(b'+' | b'-')) {
    at += 1;
  }
  let integer = digits(at);
  at += integer;
  let mut float = false;
  let mut fraction = 0;
  if bytes.get(at) == Some(&b'.') {
    fraction = digits(at + 1);
    if integer + fraction > 0 {
      float = true;
      at += 1 + fraction;
    }
  }
  if integer + fraction == 0 {
    return None;
  }
  if matches!(bytes.get(at), Some(b'e' | b'E')) {
    let mut exponent = at + 1;
    if matches!(bytes.get(exponent), Some(b'+' | b'-')) {
      exponent += 1;
    }
    let count = digits(exponent);
    if count > 0 {
      float = true;
      at = exponent + count;
    }
  }

  Some(Numeric {
    text: &s[start..at],
    float,
    whole: at + spaces(at) == bytes.len(),
  })
}

/// PHP `(int) $string`: the leading number, truncated toward zero. `"12abc"` is 12, `"3.9"` is 3, `"1e3"` is 1000,
/// `"abc"` is 0. A number too large for an integer is the largest integer.
pub fn to_int(s: &str) -> i64 {
  let Some(numeric) = numeric_prefix(s) else {
    return 0;
  };
  if !numeric.float
    && let Ok(integer) = numeric.text.parse::<i64>()
  {
    return integer;
  }
  let float: f64 = numeric.text.parse().unwrap_or(0.0);

  // The cast saturates, as PHP does for a numeric string. PHP gives 0 for an infinite one.
  if float.is_finite() { float as i64 } else { 0 }
}

/// PHP `(float) $string`: the leading number, or 0. `"1e3"` is 1000.0, `".5"` is 0.5, `"abc"` is 0.0.
pub fn to_float(s: &str) -> f64 {
  numeric_prefix(s).and_then(|numeric| numeric.text.parse().ok()).unwrap_or(0.0)
}

/// PHP `is_numeric($string)`: the whole string is a number, with optional whitespace around it. `"1e5"`, `" 1"`,
/// `"1 "` and `".5"` are numeric. `"0x1A"`, `"1,5"`, `""` and Arabic digits are not.
pub fn is_numeric(s: &str) -> bool {
  numeric_prefix(s).is_some_and(|numeric| numeric.whole)
}

// ***** filter_var *****

/// The whitespace that `filter_var` strips before it reads a boolean or an integer.
const FILTER_SPACE: [char; 5] = [' ', '\t', '\n', '\r', '\u{b}'];

/// PHP `filter_var($s, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE)`: `1`, `true`, `on` and `yes` are true, `0`,
/// `false`, `off`, `no` and an empty string are false, in any case and with spaces around. `None` is PHP `null`.
/// Without the flag PHP gives false there: `php::filter_bool(&s).unwrap_or(false)`.
pub fn filter_bool(s: &str) -> Option<bool> {
  match s.trim_matches(FILTER_SPACE).to_ascii_lowercase().as_str() {
    "1" | "true" | "on" | "yes" => Some(true),
    "0" | "false" | "off" | "no" | "" => Some(false),
    _ => None,
  }
}

/// PHP `filter_var($s, FILTER_VALIDATE_INT)`: a decimal integer in its plain form, with an optional sign and spaces
/// around. `None` is PHP `false`: for `05`, `5.0`, `1e3`, `0x1A`, an empty string and a number too large.
pub fn filter_int(s: &str) -> Option<i64> {
  let s = s.trim_matches(FILTER_SPACE);
  let digits = s.strip_prefix(['+', '-']).unwrap_or(s);
  let plain = digits == "0" || (!digits.is_empty() && !digits.starts_with('0') && digits.bytes().all(|byte| byte.is_ascii_digit()));

  if plain { s.parse().ok() } else { None }
}

// ***** casts of a JSON value *****

/// PHP `(int) $float`: truncates toward zero. NaN and the infinities are 0, and a value outside the integer range
/// wraps around (modulo 2^64), where the Rust cast `x as i64` stops at the largest integer.
pub fn float_to_int(x: f64) -> i64 {
  let limit = -(i64::MIN as f64);
  if !x.is_finite() {
    return 0;
  }
  if (-limit..limit).contains(&x) {
    return x as i64;
  }
  let modulus = limit * 2.0;
  let mut wrapped = x.trunc() % modulus;
  if wrapped < 0.0 {
    wrapped += modulus;
  }

  (wrapped as u64) as i64
}

/// PHP `(int) $value` for a decoded JSON value: `null` is 0, `true` is 1, a string goes through `to_int`, and an
/// array is 1 unless it is empty.
pub fn value_to_int(value: &Value) -> i64 {
  match value {
    Value::Null => 0,
    Value::Bool(flag) => i64::from(*flag),
    Value::Number(number) => number.as_i64().unwrap_or_else(|| float_to_int(number.as_f64().unwrap_or(0.0))),
    Value::String(s) => to_int(s),
    Value::Array(items) => i64::from(!items.is_empty()),
    Value::Object(map) => i64::from(!map.is_empty()),
  }
}

/// PHP `(float) $value` for a decoded JSON value.
pub fn value_to_float(value: &Value) -> f64 {
  match value {
    Value::Null => 0.0,
    Value::Number(number) => number.as_f64().unwrap_or(0.0),
    Value::String(s) => to_float(s),
    other => {
      if truthy(other) {
        1.0
      } else {
        0.0
      }
    }
  }
}

/// PHP `is_numeric($value)` for a decoded JSON value: a number, or a numeric string. `true` is not numeric.
pub fn value_is_numeric(value: &Value) -> bool {
  match value {
    Value::Number(_) => true,
    Value::String(s) => is_numeric(s),
    _ => false,
  }
}

/// PHP `(string) $value` for a decoded JSON value: `null` and `false` are `""`, `true` is `"1"`, a float prints as
/// `float_str` prints it, and an array is `"Array"` (PHP also warns).
pub fn value_to_string(value: &Value) -> String {
  match value {
    Value::Null | Value::Bool(false) => String::new(),
    Value::Bool(true) => "1".to_owned(),
    Value::Number(number) if number.is_f64() => float_str(number.as_f64().unwrap_or(0.0)),
    Value::Number(number) => number.to_string(),
    Value::String(s) => s.clone(),
    Value::Array(_) | Value::Object(_) => "Array".to_owned(),
  }
}

// ***** the text of a float *****

/// The digits of a whole float that has one digit more than `count`, when that last digit is a 5 after an even
/// digit. `zend_dtoa` rounds the exact tie down and, on this path only, keeps the zeros before it:
/// `(string) 100000000000005.0` is `1.0000000000000E+14`, and `(string) 100000000000003.0` is `1.0E+14`.
fn tie_digits(x: f64, count: usize) -> Option<String> {
  let count = u32::try_from(count).ok()?;
  if x.fract() != 0.0 || x < power_of_ten(count) || x >= power_of_ten(count + 1) {
    return None;
  }
  let whole = x as u64;

  (whole % 10 == 5 && (whole / 10).is_multiple_of(2)).then(|| (whole / 10).to_string())
}

/// The significant digits of a finite float other than zero, and where its decimal point is: `0.d1d2.. x 10^point`.
/// `significant` rounds to that many digits. Without it the digits are the shortest that read back as the same float.
fn float_digits(x: f64, significant: Option<usize>) -> (String, i32) {
  if let Some(count) = significant
    && let Some(digits) = tie_digits(x.abs(), count)
  {
    return (digits, i32::try_from(count).unwrap_or(i32::MAX) + 1);
  }
  let text = match significant {
    Some(count) => format!("{:.*e}", count - 1, x.abs()),
    None => format!("{:e}", x.abs()),
  };
  let (mantissa, exponent) = text.split_once('e').unwrap_or((&text, "0"));
  let digits: String = mantissa.chars().filter(char::is_ascii_digit).collect();
  let digits = digits.trim_end_matches('0');
  let point = exponent.parse::<i32>().unwrap_or(0) + 1;

  (if digits.is_empty() { "0".to_owned() } else { digits.to_owned() }, point)
}

/// PHP `php_gcvt`: plain digits while the decimal point stays within `threshold` digits, else `d.ddde+N`.
fn float_text(x: f64, significant: Option<usize>, exponent_mark: char) -> String {
  if x.is_nan() {
    return "NAN".to_owned();
  }
  if x.is_infinite() {
    return if x > 0.0 { "INF" } else { "-INF" }.to_owned();
  }
  let threshold = significant.map_or(17, |count| i32::try_from(count).unwrap_or(i32::MAX));
  let (digits, point) = if x == 0.0 { ("0".to_owned(), 1) } else { float_digits(x, significant) };

  let mut out = String::new();
  if x.is_sign_negative() {
    out.push('-');
  }
  if point < -3 || point > threshold {
    let exponent = point - 1;
    out.push_str(&digits[..1]);
    out.push('.');
    out.push_str(if digits.len() > 1 { &digits[1..] } else { "0" });
    out.push(exponent_mark);
    out.push(if exponent < 0 { '-' } else { '+' });
    out.push_str(&exponent.unsigned_abs().to_string());
  } else if point < 0 {
    out.push_str("0.");
    out.push_str(&"0".repeat(point.unsigned_abs() as usize));
    out.push_str(&digits);
  } else {
    let point = point.unsigned_abs() as usize;
    if digits.len() <= point {
      out.push_str(&digits);
      out.push_str(&"0".repeat(point - digits.len()));
    } else {
      out.push_str(if point == 0 { "0" } else { &digits[..point] });
      out.push('.');
      out.push_str(&digits[point..]);
    }
  }

  out
}

/// PHP `(string) $float`, and a float in `"{$x}"`, `implode` or `http_build_query`: 14 significant digits
/// (`precision = 14`), `1.0E+15` from fifteen digits before the point. `0.1 + 0.2` prints `0.3` and `36.0` prints
/// `36`, where Rust prints `0.30000000000000004` and `36`.
pub fn float_str(x: f64) -> String {
  float_text(x, Some(14), 'E')
}

/// The float that a PHP float becomes on its way into the database. Laravel binds a float as text (`PDO::PARAM_STR`),
/// and that text is `(string) $float`: 14 significant digits. `33.51380712345678` is stored as `33.513807123457`.
/// Pass every computed float through it before a `create!`, an `update!` or a query writes it to a column.
pub fn db_float(x: f64) -> f64 {
  if x.is_finite() { float_str(x).parse().unwrap_or(x) } else { x }
}

/// The text of a float in `json_encode`: the shortest digits that read back as the same float
/// (`serialize_precision = -1`), `1.0e+25` from eighteen digits before the point, and no `.0` on a whole number.
pub(super) fn json_float(x: f64) -> String {
  float_text(x, None, 'e')
}

/// A JSON number that prints as PHP prints the float: a whole float becomes an integer, so `36.0` is `36` and not
/// `36.0`. For a computed value in a `json!` map or a response struct. NaN and the infinities become `null`.
///
/// Two values print with other bytes than PHP's and parse as the same number: the negative zero (`-0.0`, PHP `-0`)
/// and a whole float from 9e15 (`1e16`, PHP `10000000000000000`).
pub fn num(x: f64) -> Value {
  let negative_zero = x == 0.0 && x.is_sign_negative();
  if x.is_finite() && x.fract() == 0.0 && x.abs() < 9.0e15 && !negative_zero {
    Value::from(x as i64)
  } else {
    Number::from_f64(x).map_or(Value::Null, Value::Number)
  }
}

/// A JSON value with every float that has no fraction as an integer, at any depth: `{"n":1.0}` becomes `{"n":1}`,
/// which is how PHP `json_encode` prints it.
pub fn whole_floats_as_integers(value: Value) -> Value {
  match value {
    Value::Number(number) if number.is_f64() => num(number.as_f64().unwrap_or(0.0)),
    Value::Array(items) => Value::Array(items.into_iter().map(whole_floats_as_integers).collect()),
    Value::Object(map) => Value::Object(map.into_iter().map(|(key, item)| (key, whole_floats_as_integers(item))).collect()),
    other => other,
  }
}

// ***** round and number_format *****

const POWERS_OF_TEN: [f64; 23] = [
  1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19, 1e20, 1e21, 1e22,
];

fn power_of_ten(power: u32) -> f64 {
  POWERS_OF_TEN
    .get(power as usize)
    .copied()
    .unwrap_or_else(|| 10_f64.powf(f64::from(power)))
}

/// PHP `round($value, $places)`: half away from zero, on the decimal number that PHP shows for the float. A port of
/// `_php_math_round` of PHP 8.4. `round(0.285, 2)` is 0.29 and `round(1.005, 2)` is 1.01, where
/// `(x * 100.0).round() / 100.0` gives 0.28 and 1.0. A negative `places` rounds left of the point.
pub fn round(value: f64, places: i32) -> f64 {
  if !value.is_finite() || value == 0.0 {
    return value;
  }
  let exponent = power_of_ten(places.unsigned_abs());
  let scale = |x: f64| if places > 0 { x * exponent } else { x / exponent };
  let unscale = |x: f64| if places > 0 { x / exponent } else { x * exponent };

  // The integral part, toward zero. When one more unit gives back the value, the multiplication lost it: 0.285 *
  // 100 is 28.499999999999996, and 29 / 100 is 0.285 again.
  let (mut integral, next) = if value >= 0.0 {
    let floor = scale(value).floor();
    (floor, floor + 1.0)
  } else {
    let ceil = scale(value).ceil();
    (ceil, ceil - 1.0)
  };
  if unscale(next) == value {
    integral = next;
  }
  // Beyond the precision of a float there is nothing to round.
  if integral.abs() >= 1e16 {
    return value;
  }
  // Round up when the value reaches the float that is nearest to the decimal midpoint.
  let midpoint = unscale(integral + 0.5_f64.copysign(integral));
  if value.abs() >= midpoint.abs() {
    integral += 1.0_f64.copysign(integral);
  }
  if places.unsigned_abs() < 23 {
    return unscale(integral);
  }

  // PHP goes through text this far from the point, and its text of a negative zero has no sign.
  let integral = if integral == 0.0 { 0.0 } else { integral };
  format!("{integral:.6}e{}", -i64::from(places))
    .parse()
    .ok()
    .filter(|rounded: &f64| rounded.is_finite())
    .unwrap_or(value)
}

/// PHP `number_format($value, $decimals, $point, $separator)`. PHP's defaults are `"."` and `","`. The value is
/// rounded as `round` rounds it, so `number_format(0.285, 2)` is `0.29`, and a value that rounds to zero has no
/// minus sign.
pub fn number_format(value: f64, decimals: usize, point: &str, separator: &str) -> String {
  if value.is_nan() {
    return "nan".to_owned();
  }
  // PHP takes the sign off first, so both infinities print the same.
  if value.is_infinite() {
    return "inf".to_owned();
  }
  let limit = -(i64::MIN as f64);
  // PHP prints a float from 2^52 up as the integer it is, without rounding it.
  let (negative, digits) = if value.abs() >= 4_503_599_627_370_496.0 && (-limit..limit).contains(&value) {
    let mut digits = (value as i64).unsigned_abs().to_string();
    if decimals > 0 {
      digits.push('.');
      digits.push_str(&"0".repeat(decimals));
    }
    (value < 0.0, digits)
  } else {
    let rounded = round(value, i32::try_from(decimals).unwrap_or(i32::MAX));
    (rounded < 0.0, format!("{:.*}", decimals, rounded.abs()))
  };

  let (integer, fraction) = digits.split_once('.').unwrap_or((&digits, ""));
  let mut out = String::new();
  if negative {
    out.push('-');
  }
  for (index, digit) in integer.chars().enumerate() {
    if index > 0 && (integer.len() - index).is_multiple_of(3) {
      out.push_str(separator);
    }
    out.push(digit);
  }
  if decimals > 0 {
    out.push_str(point);
    out.push_str(fraction);
  }

  out
}

#[cfg(test)]
mod tests {
  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/number.json");

  fn text(value: &Value) -> &str {
    value.as_str().expect("a string argument")
  }

  /// A float argument: a JSON number, or the string `INF`, `-INF` or `NAN`.
  fn float(value: &Value) -> f64 {
    match value.as_str() {
      Some("INF") => f64::INFINITY,
      Some("-INF") => f64::NEG_INFINITY,
      Some("NAN") => f64::NAN,
      _ => value.as_f64().expect("a float argument"),
    }
  }

  /// A float as the golden file holds it: a JSON number, or the string `INF`, `-INF` or `NAN`.
  fn float_value(x: f64) -> Value {
    if x.is_nan() {
      Value::from("NAN")
    } else if x.is_infinite() {
      Value::from(if x > 0.0 { "INF" } else { "-INF" })
    } else {
      Value::from(x)
    }
  }

  /// Two JSON numbers are the same number, also when one is `2` and the other `2.0`. Two integers compare exactly.
  fn same(got: &Value, want: &Value) -> bool {
    if let (Some(got), Some(want)) = (got.as_i64(), want.as_i64()) {
      return got == want;
    }
    match (got.as_f64(), want.as_f64()) {
      (Some(got), Some(want)) => got == want && got.is_sign_negative() == want.is_sign_negative(),
      _ => got == want,
    }
  }

  #[test]
  fn every_golden_case_matches_php() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in &cases {
      let args = case["args"].as_array().expect("args");
      let got = match text(&case["fn"]) {
        "truthy_str" => Value::from(truthy_str(text(&args[0]))),
        "blank_str" => Value::from(blank_str(text(&args[0]))),
        "to_int" => Value::from(to_int(text(&args[0]))),
        "to_float" => float_value(to_float(text(&args[0]))),
        "is_numeric" => Value::from(is_numeric(text(&args[0]))),
        "filter_bool" => Value::from(filter_bool(text(&args[0]))),
        "filter_int" => Value::from(filter_int(text(&args[0]))),
        "truthy" => Value::from(truthy(&args[0])),
        "blank" => Value::from(blank(&args[0])),
        "value_to_int" => Value::from(value_to_int(&args[0])),
        "value_to_float" => float_value(value_to_float(&args[0])),
        "value_is_numeric" => Value::from(value_is_numeric(&args[0])),
        "value_to_string" => Value::from(value_to_string(&args[0])),
        "float_str" => Value::from(float_str(float(&args[0]))),
        "json_float" => Value::from(json_float(float(&args[0]))),
        "round" => {
          let places = i32::try_from(args[1].as_i64().expect("places")).expect("places");
          float_value(round(float(&args[0]), places))
        }
        "number_format" => {
          let decimals = usize::try_from(args[1].as_i64().expect("decimals")).expect("decimals");
          Value::from(number_format(float(&args[0]), decimals, text(&args[2]), text(&args[3])))
        }
        other => panic!("no helper for the golden function {other}"),
      };
      assert!(
        same(&got, &case["out"]),
        "{} {}: got {got}, PHP gives {}",
        case["fn"],
        case["args"],
        case["out"]
      );
      checked += 1;
    }
    assert_eq!(checked, cases.len());
    assert!(checked > 3600, "the golden file lost cases: {checked}");
  }

  #[test]
  fn a_whole_float_becomes_a_json_integer() {
    assert_eq!(num(36.0).to_string(), "36");
    assert_eq!(num(-3.0).to_string(), "-3");
    assert_eq!(num(36.2).to_string(), "36.2");
    assert_eq!(num(0.0).to_string(), "0");
    // PHP prints `-0`. serde_json prints `-0.0`, which parses as the same number.
    assert_eq!(num(-0.0).to_string(), "-0.0");
    assert_eq!(num(1e16).as_f64(), Some(1e16));
    assert!(num(1e16).is_f64());
    // serde_json writes the exponent its own way. `php::json_encode` writes PHP's `1.0e+25`.
    assert_eq!(num(1e25).to_string(), "1e+25");
    assert_eq!(num(f64::NAN), Value::Null);
    assert_eq!(
      serde_json::json!({ "lat": num(36.0), "lng": num(33.5) }).to_string(),
      r#"{"lat":36,"lng":33.5}"#
    );
    let nested = serde_json::json!({ "n": 1.0, "list": [1, 2.5, 3.0], "text": "1.0" });
    assert_eq!(whole_floats_as_integers(nested).to_string(), r#"{"n":1,"list":[1,2.5,3],"text":"1.0"}"#);
  }

  #[test]
  fn a_float_outside_the_integer_range_wraps_as_in_php() {
    // PHP 8.4: var_dump((int) 1e19, (int) -1e19, (int) NAN, (int) INF) is -8446744073709551616, 8446744073709551616, 0, 0.
    assert_eq!(float_to_int(1e19), -8_446_744_073_709_551_616);
    assert_eq!(float_to_int(-1e19), 8_446_744_073_709_551_616);
    assert_eq!(float_to_int(3.9), 3);
    assert_eq!(float_to_int(-3.9), -3);
    assert_eq!(float_to_int(f64::NAN), 0);
    assert_eq!(float_to_int(f64::INFINITY), 0);
  }
}
