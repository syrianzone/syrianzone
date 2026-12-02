//! The string functions of PHP that the Rust standard library does differently. PHP strings are bytes, and a `&str`
//! is UTF-8, so a helper that cuts by bytes drops a character that PHP would cut in half.
//!
//! Golden values: `tests/fixtures/golden/text.json`, written by `porting/golden/text.php`.

use std::cmp::Ordering;

use super::entity_table::ENTITIES;
use super::width_table::WIDE;

// ***** trim *****

/// The bytes that PHP `trim()` strips when no list is given.
const DEFAULT_TRIM: &[u8] = b" \n\r\t\x0B\0";

fn trim_bytes(s: &str, strips: impl Fn(u8) -> bool, left: bool, right: bool) -> &str {
  let bytes = s.as_bytes();
  let (mut start, mut end) = (0, bytes.len());
  if left {
    while start < end && strips(bytes[start]) {
      start += 1;
    }
  }
  if right {
    while end > start && strips(bytes[end - 1]) {
      end -= 1;
    }
  }
  // A cut inside a character leaves broken UTF-8 in PHP. A `&str` cannot hold it, so the half character goes too.
  while start < end && !s.is_char_boundary(start) {
    start += 1;
  }
  while end > start && !s.is_char_boundary(end) {
    end -= 1;
  }

  if start < end { &s[start..end] } else { "" }
}

fn strips_by_default(byte: u8) -> bool {
  DEFAULT_TRIM.contains(&byte)
}

/// PHP `trim($s)`: strips space, tab, line feed, carriage return, NUL and vertical tab. Rust `str::trim` also strips
/// U+00A0 and every other Unicode space, and keeps NUL.
pub fn trim(s: &str) -> &str {
  trim_bytes(s, strips_by_default, true, true)
}

/// PHP `ltrim($s)` with the default list of `trim`.
pub fn ltrim(s: &str) -> &str {
  trim_bytes(s, strips_by_default, true, false)
}

/// PHP `rtrim($s)` with the default list of `trim`.
pub fn rtrim(s: &str) -> &str {
  trim_bytes(s, strips_by_default, false, true)
}

/// Whether Laravel `Str::trim` strips the character: Unicode white space, NUL, and the invisible characters of
/// `Str::INVISIBLE_CHARACTERS`. The golden file has the whole set, found by trying every code point in PHP.
fn str_trim_strips(c: char) -> bool {
  matches!(
    c,
    '\0' | '\t'..='\r' | ' ' | '\u{85}' | '\u{A0}' | '\u{AD}' | '\u{34F}' | '\u{61C}' | '\u{115F}' | '\u{1160}' | '\u{1680}'
      | '\u{17B4}' | '\u{17B5}' | '\u{180E}' | '\u{2000}'..='\u{200F}' | '\u{2028}' | '\u{2029}' | '\u{202F}'
      | '\u{205F}'..='\u{2065}' | '\u{206A}'..='\u{206F}' | '\u{2800}' | '\u{3000}' | '\u{3164}' | '\u{FEFF}' | '\u{FFA0}'
      | '\u{1D159}' | '\u{1D173}'..='\u{1D17A}' | '\u{E0020}'
  )
}

/// Laravel `Str::trim($s)`, which the `TrimStrings` middleware applied to every input string of the PHP app: it
/// strips U+00A0, the zero width space, the byte order mark and the other invisible characters that `trim` keeps.
pub fn str_trim(s: &str) -> &str {
  s.trim_matches(str_trim_strips)
}

/// The bytes of a PHP character list, with its `a..z` ranges, as `php_charmask` reads them.
fn char_mask(chars: &str) -> [bool; 256] {
  let list = chars.as_bytes();
  let mut mask = [false; 256];
  let mut at = 0;
  while at < list.len() {
    let byte = list[at];
    if at + 3 < list.len() && list[at + 1] == b'.' && list[at + 2] == b'.' && list[at + 3] >= byte {
      for member in byte..=list[at + 3] {
        mask[usize::from(member)] = true;
      }
      at += 4;
    } else if at + 1 < list.len() && byte == b'.' && list[at + 1] == b'.' {
      // PHP warns about the bad range and leaves this dot out of the list.
      at += 1;
    } else {
      mask[usize::from(byte)] = true;
      at += 1;
    }
  }

  mask
}

/// PHP `trim($s, $chars)`. The list is read as bytes, as PHP reads it: an Arabic letter in it is two bytes, and each
/// of them is stripped alone. For a list of ASCII characters `s.trim_matches(..)` gives the same result.
pub fn trim_chars<'a>(s: &'a str, chars: &str) -> &'a str {
  let mask = char_mask(chars);
  trim_bytes(s, |byte| mask[usize::from(byte)], true, true)
}

/// PHP `ltrim($s, $chars)`, with the list read as bytes.
pub fn ltrim_chars<'a>(s: &'a str, chars: &str) -> &'a str {
  let mask = char_mask(chars);
  trim_bytes(s, |byte| mask[usize::from(byte)], true, false)
}

/// PHP `rtrim($s, $chars)`, with the list read as bytes.
pub fn rtrim_chars<'a>(s: &'a str, chars: &str) -> &'a str {
  let mask = char_mask(chars);
  trim_bytes(s, |byte| mask[usize::from(byte)], false, true)
}

// ***** substr *****

/// The range that PHP `substr` and `mb_substr` take from a string of `len` units, or `None` for the empty string.
fn php_range(len: usize, start: i64, length: Option<i64>) -> Option<(usize, usize)> {
  let len = i64::try_from(len).unwrap_or(i64::MAX);
  let start = if start < 0 { (len + start).max(0) } else { start };
  if start > len {
    return None;
  }
  let count = match length {
    None => len - start,
    Some(length) if length < 0 => (len - start + length).max(0),
    Some(length) => length.min(len - start),
  };

  Some((usize::try_from(start).ok()?, usize::try_from(start + count).ok()?))
}

/// PHP `substr($s, $start, $length)`: byte offsets, a negative `start` or `length` counts from the end, and nothing
/// is an error. `&s[a..b]` panics where this returns a shorter string.
pub fn substr(s: &str, start: i64, length: Option<i64>) -> &str {
  let Some((mut from, mut to)) = php_range(s.len(), start, length) else {
    return "";
  };
  // PHP returns the bytes of half a character. Here the half character is left out.
  while from < to && !s.is_char_boundary(from) {
    from += 1;
  }
  while to > from && !s.is_char_boundary(to) {
    to -= 1;
  }

  if from < to { &s[from..to] } else { "" }
}

/// PHP `mb_substr($s, $start, $length)`: character offsets, a negative `start` or `length` counts from the end.
pub fn mb_substr(s: &str, start: i64, length: Option<i64>) -> String {
  match php_range(s.chars().count(), start, length) {
    Some((from, to)) => s.chars().skip(from).take(to - from).collect(),
    None => String::new(),
  }
}

/// PHP `mb_strrpos($haystack, $needle)`: the character offset of the last match. `str::rfind` gives a byte offset.
pub fn mb_strrpos(haystack: &str, needle: &str) -> Option<usize> {
  haystack.rfind(needle).map(|at| haystack[..at].chars().count())
}

// ***** width *****

fn char_width(c: char) -> usize {
  let code = u32::from(c);
  let wide = WIDE
    .binary_search_by(|&(first, last)| {
      if last < code {
        Ordering::Less
      } else if first > code {
        Ordering::Greater
      } else {
        Ordering::Equal
      }
    })
    .is_ok();

  if wide { 2 } else { 1 }
}

/// PHP `mb_strwidth($s)`: a wide character (CJK, most emoji) counts 2, every other character 1.
pub fn mb_strwidth(s: &str) -> usize {
  s.chars().map(char_width).sum()
}

/// PHP `mb_strimwidth($s, 0, $width, $marker)`: a string wider than `width` is cut so that it fits with the marker
/// at its end. The marker counts toward the width.
pub fn mb_strimwidth(s: &str, width: usize, marker: &str) -> String {
  if mb_strwidth(s) <= width {
    return s.to_owned();
  }
  let budget = width.saturating_sub(mb_strwidth(marker));
  let mut used = 0;
  let mut out = String::new();
  for c in s.chars() {
    if used + char_width(c) > budget {
      break;
    }
    used += char_width(c);
    out.push(c);
  }
  out.push_str(marker);

  out
}

// ***** padding and case *****

/// The side that `str_pad` fills: PHP `STR_PAD_LEFT`, `STR_PAD_RIGHT` (the PHP default) and `STR_PAD_BOTH`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pad {
  Left,
  Right,
  Both,
}

/// `bytes` bytes of `pad`, repeated. A character that would be cut in half is left out.
fn pad_fill(pad: &str, bytes: usize) -> String {
  let mut fill = pad.repeat(bytes / pad.len() + 1);
  let mut end = bytes;
  while !fill.is_char_boundary(end) {
    end -= 1;
  }
  fill.truncate(end);

  fill
}

/// PHP `str_pad($s, $length, $pad, $side)`. `length` is in bytes, as in PHP, where `format!("{s:0>5}")` counts
/// characters. With `Pad::Both` the extra byte goes right. An empty `pad` returns the string as it is: PHP throws.
pub fn str_pad(s: &str, length: usize, pad: &str, side: Pad) -> String {
  let missing = length.saturating_sub(s.len());
  if missing == 0 || pad.is_empty() {
    return s.to_owned();
  }
  let (left, right) = match side {
    Pad::Left => (missing, 0),
    Pad::Right => (0, missing),
    Pad::Both => (missing / 2, missing - missing / 2),
  };

  format!("{}{s}{}", pad_fill(pad, left), pad_fill(pad, right))
}

/// PHP `ucfirst($s)`: makes the first byte uppercase when it is an ASCII letter. `é` and Arabic stay as they are,
/// where the framework's `upper_first()` changes `é` to `É`.
pub fn ucfirst(s: &str) -> String {
  let mut out = s.to_owned();
  if let Some(first) = out.get_mut(..1) {
    first.make_ascii_uppercase();
  }

  out
}

/// PHP `addcslashes($s, $chars)` for a plain list of ASCII characters: a backslash goes before each of them. The app
/// uses it to escape `%`, `_` and `\` in a LIKE pattern.
pub fn addcslashes(s: &str, chars: &str) -> String {
  let mut out = String::with_capacity(s.len());
  for c in s.chars() {
    if chars.contains(c) {
      out.push('\\');
    }
    out.push(c);
  }

  out
}

// ***** HTML *****

fn is_c_space(byte: u8) -> bool {
  matches!(byte, b' ' | b'\t' | b'\n' | 0x0B | 0x0C | b'\r')
}

/// PHP `strip_tags($s)`, without allowed tags. A port of `php_strip_tags_ex`, byte for byte: `<` before whitespace is
/// text, a quote inside a tag hides `>`, an unclosed tag swallows the rest, and comments and `<? ?>` blocks go.
pub fn strip_tags(s: &str) -> String {
  let buf = s.as_bytes();
  // The byte `back` places before `at`, or NUL before the start. PHP reads the NUL that ends its string the same way.
  let before = |at: usize, back: usize| if at >= back { buf[at - back] } else { 0 };
  let mut out = Vec::with_capacity(buf.len());
  let (mut state, mut depth, mut in_quote, mut last, mut braces, mut is_xml) = (0_u8, 0_u32, 0_u8, 0_u8, 0_i32, false);

  for (at, &byte) in buf.iter().enumerate() {
    let next = buf.get(at + 1).copied().unwrap_or(0);
    match state {
      // Text.
      0 => match byte {
        0 => {}
        b'<' if in_quote != 0 => {}
        b'<' if is_c_space(next) => out.push(byte),
        b'<' => {
          last = b'<';
          state = 1;
        }
        b'>' if depth > 0 => depth -= 1,
        b'>' if in_quote != 0 => {}
        _ => out.push(byte),
      },
      // Inside a tag.
      1 => match byte {
        b'<' if in_quote == 0 && !is_c_space(next) => depth += 1,
        b'>' if depth > 0 => depth -= 1,
        b'>' if in_quote == 0 => {
          last = b'>';
          if !(is_xml && before(at, 1) == b'-') {
            in_quote = 0;
            state = 0;
            is_xml = false;
          }
        }
        b'"' | b'\'' if at != 0 && (in_quote == 0 || byte == in_quote) => {
          in_quote = if in_quote == 0 { byte } else { 0 };
        }
        b'!' if at >= 1 && before(at, 1) == b'<' => {
          state = 3;
          last = byte;
        }
        b'?' if at >= 1 && before(at, 1) == b'<' => {
          braces = 0;
          state = 2;
        }
        _ => {}
      },
      // Inside `<? .. ?>`.
      2 => match byte {
        b'(' if last != b'"' && last != b'\'' => {
          last = b'(';
          braces += 1;
        }
        b')' if last != b'"' && last != b'\'' => {
          last = b')';
          braces -= 1;
        }
        b'>' if depth > 0 => depth -= 1,
        b'>' if in_quote == 0 && braces == 0 && at >= 1 && last != b'"' && before(at, 1) == b'?' => {
          in_quote = 0;
          state = 0;
        }
        b'"' | b'\'' if at >= 1 && before(at, 1) != b'\\' => {
          if last == byte {
            last = 0;
          } else if last != b'\\' {
            last = byte;
          }
          if in_quote == 0 || byte == in_quote {
            in_quote = if in_quote == 0 { byte } else { 0 };
          }
        }
        // `<?xml` is markup, not PHP.
        b'l' | b'L' if at > 4 && buf[at - 4..at].eq_ignore_ascii_case(b"<?xm") => {
          state = 1;
          is_xml = true;
        }
        _ => {}
      },
      // Inside `<! .. >`.
      3 => match byte {
        b'>' if depth > 0 => depth -= 1,
        b'>' if in_quote == 0 => state = 0,
        b'"' | b'\'' if at != 0 && before(at, 1) != b'\\' && (in_quote == 0 || byte == in_quote) => {
          in_quote = if in_quote == 0 { byte } else { 0 };
        }
        b'-' if at >= 2 && before(at, 1) == b'-' && before(at, 2) == b'!' => state = 4,
        b'E' | b'e' if at > 6 && buf[at - 6..at].eq_ignore_ascii_case(b"doctyp") => state = 1,
        _ => {}
      },
      // Inside a comment.
      _ => {
        if byte == b'>' && in_quote == 0 && at >= 2 && before(at, 1) == b'-' && before(at, 2) == b'-' {
          state = 0;
        }
      }
    }
  }

  // Tags start and end at ASCII bytes, so what stays is whole characters.
  String::from_utf8_lossy(&out).into_owned()
}

fn escape(s: &str, apostrophe: &str) -> String {
  let mut out = String::with_capacity(s.len());
  for c in s.chars() {
    match c {
      '&' => out.push_str("&amp;"),
      '<' => out.push_str("&lt;"),
      '>' => out.push_str("&gt;"),
      '"' => out.push_str("&quot;"),
      '\'' => out.push_str(apostrophe),
      other => out.push(other),
    }
  }

  out
}

/// Laravel `e($s)`, which is `htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')`: `&`, `<`, `>`, `"` and
/// `'` become entities, and `'` is `&#039;`. An entity in the input is escaped again.
pub fn e(s: &str) -> String {
  escape(s, "&#039;")
}

/// PHP `htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8')`, the escape of the sitemap writers: as `e`, with
/// `&apos;` for `'`.
pub fn xml_escape(s: &str) -> String {
  escape(s, "&apos;")
}

/// Whether HTML 5 allows the code point as a numeric entity, as PHP `unicode_cp_is_allowed` decides it.
fn numeric_entity_allowed(code: u32) -> bool {
  let plain = matches!(code, 0x20..=0x7E | 0x09 | 0x0A | 0x0C | 0xA0..=0xD7FF);
  let upper = (0xE000..=0x10FFFF).contains(&code) && (code & 0xFFFF) < 0xFFFE && !(0xFDD0..=0xFDEF).contains(&code);

  plain || upper
}

/// Decodes the entity that starts `tail`, the text after an `&`. Returns the bytes it takes, with its `;`.
fn decode_entity(tail: &str, out: &mut String) -> Option<usize> {
  if let Some(number) = tail.strip_prefix('#') {
    let (digits, radix) = match number.strip_prefix(['x', 'X']) {
      // PHP parses the digits with strtol(.., 16), which also takes one `0x` before them.
      Some(hex) => match hex.as_bytes() {
        [b'0', b'x' | b'X', digit, ..] if digit.is_ascii_hexdigit() => (&hex[2..], 16),
        _ => (hex, 16),
      },
      None => (number, 10),
    };
    let count = digits.find(|c: char| !c.is_digit(radix)).unwrap_or(digits.len());
    if count == 0 || !digits[count..].starts_with(';') {
      return None;
    }
    let code = u32::from_str_radix(&digits[..count], radix).ok()?;
    let c = char::from_u32(code).filter(|_| numeric_entity_allowed(code))?;
    out.push(c);

    return Some(tail.len() - digits.len() + count + 1);
  }

  let count = tail.find(|c: char| !c.is_ascii_alphanumeric()).unwrap_or(tail.len());
  if count == 0 || !tail[count..].starts_with(';') {
    return None;
  }
  let name = &tail[..count];
  let found = ENTITIES.binary_search_by(|(entity, _)| (*entity).cmp(name)).ok()?;
  out.push_str(ENTITIES[found].1);

  Some(count + 1)
}

/// PHP `html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8')`: every named entity of HTML 5 and the numeric
/// entities that HTML 5 allows. An entity needs its `;`, and what does not decode stays as it is.
pub fn html_entity_decode(s: &str) -> String {
  let mut out = String::with_capacity(s.len());
  let mut rest = s;
  while let Some(at) = rest.find('&') {
    out.push_str(&rest[..at]);
    let tail = &rest[at + 1..];
    match decode_entity(tail, &mut out) {
      Some(used) => rest = &tail[used..],
      None => {
        out.push('&');
        rest = tail;
      }
    }
  }
  out.push_str(rest);

  out
}

#[cfg(test)]
mod tests {
  use serde_json::Value;

  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/text.json");

  fn text(value: &Value) -> &str {
    value.as_str().expect("a string argument")
  }

  fn int(value: &Value) -> i64 {
    value.as_i64().expect("an integer argument")
  }

  /// What a helper returns where PHP returned bytes that are not UTF-8: the same bytes without the broken characters.
  fn valid_part(hex: &str) -> String {
    let bytes: Vec<u8> = (0..hex.len())
      .step_by(2)
      .map(|at| u8::from_str_radix(&hex[at..at + 2], 16).expect("hex"))
      .collect();

    String::from_utf8_lossy(&bytes).replace('\u{FFFD}', "")
  }

  #[test]
  fn every_golden_case_matches_php() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in &cases {
      let args = case["args"].as_array().expect("args");
      let got = match text(&case["fn"]) {
        "trim" => Value::from(trim(text(&args[0]))),
        "str_trim" => Value::from(str_trim(text(&args[0]))),
        "str_trim_set" => {
          let stripped = |code: &u32| char::from_u32(*code).is_some_and(str_trim_strips);
          Value::from((0..=0x0010_FFFF_u32).filter(stripped).collect::<Vec<u32>>())
        }
        "ltrim" => Value::from(ltrim(text(&args[0]))),
        "rtrim" => Value::from(rtrim(text(&args[0]))),
        "trim_chars" => Value::from(trim_chars(text(&args[0]), text(&args[1]))),
        "ltrim_chars" => Value::from(ltrim_chars(text(&args[0]), text(&args[1]))),
        "rtrim_chars" => Value::from(rtrim_chars(text(&args[0]), text(&args[1]))),
        "substr" => Value::from(substr(text(&args[0]), int(&args[1]), args[2].as_i64())),
        "mb_substr" => Value::from(mb_substr(text(&args[0]), int(&args[1]), args[2].as_i64())),
        "mb_strimwidth" => {
          let width = usize::try_from(int(&args[1])).expect("a width");
          Value::from(mb_strimwidth(text(&args[0]), width, text(&args[2])))
        }
        "mb_strrpos" => mb_strrpos(text(&args[0]), text(&args[1])).map_or(Value::Null, Value::from),
        "str_pad" => {
          let side = match text(&args[3]) {
            "left" => Pad::Left,
            "right" => Pad::Right,
            _ => Pad::Both,
          };
          let length = usize::try_from(int(&args[1])).expect("a length");
          Value::from(str_pad(text(&args[0]), length, text(&args[2]), side))
        }
        "ucfirst" => Value::from(ucfirst(text(&args[0]))),
        "addcslashes" => Value::from(addcslashes(text(&args[0]), text(&args[1]))),
        "strip_tags" => Value::from(strip_tags(text(&args[0]))),
        "e" => Value::from(e(text(&args[0]))),
        "xml_escape" => Value::from(xml_escape(text(&args[0]))),
        "html_entity_decode" => Value::from(html_entity_decode(text(&args[0]))),
        other => panic!("no helper for the golden function {other}"),
      };
      let want = match case.get("out_hex") {
        Some(hex) => Value::from(valid_part(text(hex))),
        None => case["out"].clone(),
      };
      assert_eq!(got, want, "{} {}", case["fn"], case["args"]);
      checked += 1;
    }
    assert_eq!(checked, cases.len());
    assert!(checked > 2000, "the golden file lost cases: {checked}");
  }

  #[test]
  fn the_tables_are_sorted_for_binary_search() {
    assert!(ENTITIES.windows(2).all(|pair| pair[0].0 < pair[1].0));
    assert!(WIDE.windows(2).all(|pair| pair[0].1 < pair[1].0));
  }
}
