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

// ***** parse_url *****

/// The parts of a URL as PHP `parse_url` returns them. A part that the URL does not have is `None`, which is a
/// missing key of the PHP array. Nothing is decoded, lowercased or converted: `host` of `HTTPS://Example.COM` is
/// `Example.COM`, and an Arabic host or path stays Arabic.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct UrlParts {
  pub scheme: Option<String>,
  pub host: Option<String>,
  pub port: Option<u16>,
  pub user: Option<String>,
  pub pass: Option<String>,
  pub path: Option<String>,
  pub query: Option<String>,
  pub fragment: Option<String>,
}

/// What `parse_url` reads after the scheme.
enum UrlStep {
  /// A port may follow the colon at this offset.
  Port(usize),
  Host,
  Path,
}

/// C `strtol` on the text after the last colon of a host, as a port: spaces, a sign, digits, and anything after.
fn port_number(text: &str) -> Option<u16> {
  let text = text.trim_start_matches([' ', '\t', '\n', '\r', '\u{b}', '\u{c}']);
  let (negative, digits) = match text.strip_prefix('-') {
    Some(digits) => (true, digits),
    None => (false, text.strip_prefix('+').unwrap_or(text)),
  };
  let count = digits.bytes().take_while(u8::is_ascii_digit).count();
  let port: u16 = digits[..count].parse().ok()?;

  (!negative || port == 0).then_some(port)
}

/// PHP `parse_url($url)`: a port of `php_url_parse_ex2`. `None` is PHP `false`. `parse_url($url, PHP_URL_HOST)` is
/// `php::parse_url(&url).and_then(|parts| parts.host)`.
///
/// It is not the `url` crate: a URL without a scheme (`example.com/path`, `//cdn.x.y/p.png`, `/path?x=1`) parses, a
/// backslash is not a slash, and nothing is checked. A control character in a part becomes `_`, as in PHP.
pub fn parse_url(url: &str) -> Option<UrlParts> {
  let bytes = url.as_bytes();
  let end = bytes.len();
  // Every offset is next to an ASCII delimiter, so a slice never cuts a character.
  let part = |from: usize, to: usize| -> String { url[from..to].chars().map(|c| if c.is_ascii_control() { '_' } else { c }).collect() };
  let find = |byte: u8, from: usize, to: usize| bytes[from..to].iter().position(|found| *found == byte).map(|at| from + at);
  let rfind = |byte: u8, from: usize, to: usize| bytes[from..to].iter().rposition(|found| *found == byte).map(|at| from + at);
  let slashes = |at: usize| bytes[at..].starts_with(b"//");
  let mut parts = UrlParts::default();
  let mut start = 0;

  let step = match find(b':', 0, end) {
    Some(0) => UrlStep::Port(0),
    Some(colon)
      if !bytes[..colon]
        .iter()
        .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'.' | b'-')) =>
    {
      let query = bytes.iter().position(|byte| matches!(byte, b'?' | b'#')).unwrap_or(end);
      if colon + 1 < end && colon < query {
        UrlStep::Port(colon)
      } else if slashes(0) {
        start = 2;
        UrlStep::Host
      } else {
        UrlStep::Path
      }
    }
    Some(colon) if colon + 1 == end => {
      parts.scheme = Some(part(0, colon));

      return Some(parts);
    }
    Some(colon) if bytes[colon + 1] != b'/' => {
      // `a.com:80` is a host and a port. `mailto:a@b.c` is a scheme and a path.
      let digits = bytes[colon + 1..].iter().take_while(|byte| byte.is_ascii_digit()).count();
      let after = colon + 1 + digits;
      if digits < 6 && (after == end || bytes[after] == b'/') {
        UrlStep::Port(colon)
      } else {
        parts.scheme = Some(part(0, colon));
        start = colon + 1;
        UrlStep::Path
      }
    }
    Some(colon) => {
      let scheme = part(0, colon);
      let file = scheme.eq_ignore_ascii_case("file");
      parts.scheme = Some(scheme);
      if bytes.get(colon + 2) != Some(&b'/') {
        start = colon + 1;
        UrlStep::Path
      } else if file && bytes.get(colon + 3) == Some(&b'/') {
        // `file:///c:/dir` keeps the drive letter in the path.
        start = if bytes.get(colon + 5) == Some(&b':') { colon + 4 } else { colon + 3 };
        UrlStep::Path
      } else {
        start = colon + 3;
        UrlStep::Host
      }
    }
    None if slashes(0) => {
      start = 2;
      UrlStep::Host
    }
    None => UrlStep::Path,
  };

  let step = match step {
    UrlStep::Port(colon) => {
      let digits = bytes[colon + 1..].iter().take(6).take_while(|byte| byte.is_ascii_digit()).count();
      let after = colon + 1 + digits;
      if (1..6).contains(&digits) && (after == end || bytes[after] == b'/') {
        parts.port = Some(url[colon + 1..after].parse().ok()?);
        if slashes(start) {
          start += 2;
        }
        UrlStep::Host
      } else if digits == 0 && after == end {
        return None;
      } else if slashes(start) {
        start += 2;
        UrlStep::Host
      } else {
        UrlStep::Path
      }
    }
    other => other,
  };

  if matches!(step, UrlStep::Host) {
    let stop = bytes[start..]
      .iter()
      .position(|byte| matches!(byte, b'/' | b'?' | b'#'))
      .map_or(end, |at| start + at);
    if let Some(at) = rfind(b'@', start, stop) {
      match find(b':', start, at) {
        Some(colon) => {
          parts.user = Some(part(start, colon));
          parts.pass = Some(part(colon + 1, at));
        }
        None => parts.user = Some(part(start, at)),
      }
      start = at + 1;
    }
    // An IPv6 address in brackets has colons that are not a port.
    let bracketed = stop > start && bytes[start] == b'[' && bytes[stop - 1] == b']';
    let host_end = match rfind(b':', start, stop).filter(|_| !bracketed) {
      Some(colon) => {
        if parts.port.unwrap_or(0) == 0 {
          let port = &url[colon + 1..stop];
          if port.len() > 5 {
            return None;
          }
          if !port.is_empty() {
            parts.port = Some(port_number(port)?);
          }
        }
        colon
      }
      None => stop,
    };
    if host_end <= start {
      return None;
    }
    parts.host = Some(part(start, host_end));
    if stop == end {
      return Some(parts);
    }
    start = stop;
  }

  let mut stop = end;
  if let Some(hash) = find(b'#', start, stop) {
    parts.fragment = Some(part(hash + 1, stop));
    stop = hash;
  }
  if let Some(mark) = find(b'?', start, stop) {
    parts.query = Some(part(mark + 1, stop));
    stop = mark;
  }
  if start < stop || start == end {
    parts.path = Some(part(start, stop));
  }

  Some(parts)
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

  /// The parts as the PHP array, in its key order.
  fn parts_json(parts: UrlParts) -> Value {
    let mut map = serde_json::Map::new();
    let mut put = |key: &str, value: Option<Value>| {
      if let Some(value) = value {
        map.insert(key.to_owned(), value);
      }
    };
    put("scheme", parts.scheme.map(Value::from));
    put("host", parts.host.map(Value::from));
    put("port", parts.port.map(Value::from));
    put("user", parts.user.map(Value::from));
    put("pass", parts.pass.map(Value::from));
    put("path", parts.path.map(Value::from));
    put("query", parts.query.map(Value::from));
    put("fragment", parts.fragment.map(Value::from));

    Value::Object(map)
  }

  #[test]
  fn a_url_splits_as_php_splits_it() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in cases.iter().filter(|case| case["fn"] == "parse_url") {
      let url = case["args"][0].as_str().expect("a url");
      assert_eq!(parse_url(url).map_or(Value::Null, parts_json), case["out"], "parse_url({url:?})");
      checked += 1;
    }
    assert!(checked > 120, "the golden file lost cases: {checked}");
  }

  #[test]
  fn a_url_keeps_its_text_where_the_url_crate_changes_it() {
    let parts = parse_url("HTTPS://سوريا.sy:8443/مسار عام?x=1#top").expect("a url");
    assert_eq!(parts.scheme.as_deref(), Some("HTTPS"));
    assert_eq!(parts.host.as_deref(), Some("سوريا.sy"));
    assert_eq!(parts.port, Some(8443));
    assert_eq!(parts.path.as_deref(), Some("/مسار عام"));
    assert_eq!(parts.query.as_deref(), Some("x=1"));
    assert_eq!(parts.fragment.as_deref(), Some("top"));
    assert_eq!(parse_url("//cdn.x.y/p.png").and_then(|parts| parts.host).as_deref(), Some("cdn.x.y"));
    assert_eq!(parse_url("http:///path"), None);
  }
}
