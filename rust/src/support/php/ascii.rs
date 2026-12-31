//! `Str::ascii()` and `Str::slug()` of Laravel. PHP transliterates with voku/portable-ascii, and stored slugs and
//! URLs hold its spelling (`دمشق` is `dmshk`). The framework's `ascii()` uses another table and its `slug()` keeps
//! Arabic letters, so neither can replace these two.
//!
//! Golden values: `tests/fixtures/golden/ascii.json`, written by `porting/golden/ascii.php`.

use super::ascii_table::ASCII;

fn is_printable_ascii(s: &str) -> bool {
  s.bytes().all(|byte| (0x20..=0x7E).contains(&byte))
}

/// PHP `strtr($s, $map)` with the table: at each position the longest key wins, and a replacement is not read again.
fn transliterate(s: &str) -> String {
  let mut out = String::with_capacity(s.len());
  let mut rest = s;
  while let Some(c) = rest.chars().next() {
    let first = &rest[..c.len_utf8()];
    let from = ASCII.partition_point(|(key, _)| *key < first);
    let longest = ASCII[from..]
      .iter()
      .take_while(|(key, _)| key.starts_with(first))
      .filter(|(key, _)| rest.starts_with(*key))
      .max_by_key(|(key, _)| key.len());
    match longest {
      Some((key, replacement)) => {
        out.push_str(replacement);
        rest = &rest[key.len()..];
      }
      None => {
        out.push(c);
        rest = &rest[first.len()..];
      }
    }
  }

  out
}

/// Laravel `Str::ascii($s)`: `ASCII::to_ascii($s, 'en')` of voku/portable-ascii. A character with a spelling in the
/// table is replaced (`ش` is `sh`, `é` is `e`, `ß` is `ss`), and every other non-ASCII character is removed: `ة`,
/// `ى`, the Arabic diacritics, U+00A0, CJK, emoji. A tab or a line break becomes a space.
pub fn ascii(s: &str) -> String {
  if is_printable_ascii(s) {
    return s.to_owned();
  }
  let replaced = transliterate(s);
  if is_printable_ascii(&replaced) {
    return replaced;
  }

  // What the library keeps besides printable ASCII are the bytes 0x10 and 0x13: its pattern names them by mistake.
  replaced
    .replace("\r\n", " ")
    .replace(['\n', '\r', '\t'], " ")
    .chars()
    .filter(|&c| matches!(c, ' '..='~' | '\u{10}' | '\u{13}'))
    .collect()
}

/// Laravel `Str::slug($s)`: `ascii`, lowercase, `@` as `at`, and one `-` for each run of other characters between
/// words. `Str::slug('حلب Aleppo')` is `hlb-aleppo`. The result is empty for a text with no letter that the table
/// knows: PHP code then falls back with `?:`.
pub fn str_slug(s: &str) -> String {
  str_slug_with(s, "-")
}

/// Laravel `Str::slug($s, $separator)` with `-` or `_` as the separator.
pub fn str_slug_with(s: &str, separator: &str) -> String {
  let flip = if separator == "-" { '_' } else { '-' };
  let mut slug = String::new();
  // A separator is due before the next word.
  let mut gap = false;
  for c in ascii(s).chars() {
    if c == flip || separator.contains(c) || matches!(c, ' ' | '\t' | '\n' | '\r' | '\u{b}' | '\u{c}') {
      gap = true;
    } else if c == '@' {
      if !slug.is_empty() {
        slug.push_str(separator);
      }
      slug.push_str("at");
      gap = true;
    } else if c.is_ascii_alphanumeric() {
      if gap && !slug.is_empty() {
        slug.push_str(separator);
      }
      slug.push(c.to_ascii_lowercase());
      gap = false;
    }
  }

  slug
}

#[cfg(test)]
mod tests {
  use laravel::str::Str;
  use serde_json::Value;

  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/ascii.json");

  fn cases() -> Vec<Value> {
    serde_json::from_str(GOLDEN).expect("the golden file is JSON")
  }

  fn arg(case: &Value, index: usize) -> &str {
    case["args"][index].as_str().expect("a string argument")
  }

  #[test]
  fn the_table_is_sorted_for_the_search() {
    assert!(ASCII.windows(2).all(|pair| pair[0].0 < pair[1].0));
  }

  #[test]
  fn ascii_and_slug_match_laravel() {
    let mut checked = 0;
    for case in &cases() {
      let got = match case["fn"].as_str().expect("a function name") {
        "ascii" => ascii(arg(case, 0)),
        "str_slug" => str_slug(arg(case, 0)),
        "str_slug_with" => str_slug_with(arg(case, 0), arg(case, 1)),
        _ => continue,
      };
      assert_eq!(Value::from(got), case["out"], "{} {}", case["fn"], case["args"]);
      checked += 1;
    }
    assert!(checked > 200, "the golden file lost cases: {checked}");
  }

  /// The rows of the module table in `php.rs` that name a method of the standard library or of the framework.
  #[test]
  fn the_std_and_framework_forms_match_php() {
    let mut checked = 0;
    for case in &cases() {
      let got = match case["fn"].as_str().expect("a function name") {
        "mb_strtolower" => arg(case, 0).to_lowercase(),
        "mb_strtoupper" => arg(case, 0).to_uppercase(),
        "strtolower" => arg(case, 0).to_ascii_lowercase(),
        "strtoupper" => arg(case, 0).to_ascii_uppercase(),
        "snake" => arg(case, 0).snake(),
        "after" => arg(case, 0).after(arg(case, 1)).to_owned(),
        "before" => arg(case, 0).before(arg(case, 1)).to_owned(),
        "before_last" => arg(case, 0).before_last(arg(case, 1)).to_owned(),
        // Str::replaceFirst() leaves the subject alone for an empty search. `replacen` would insert at the start.
        "replace_first" if arg(case, 1).is_empty() => arg(case, 0).to_owned(),
        "replace_first" => arg(case, 0).replacen(arg(case, 1), arg(case, 2), 1),
        _ => continue,
      };
      assert_eq!(Value::from(got), case["out"], "{} {}", case["fn"], case["args"]);
      checked += 1;
    }
    assert!(checked > 90, "the golden file lost cases: {checked}");
  }

  /// `Str::title()` is `mb_convert_case(MB_CASE_TITLE)`. The framework's `title()` agrees on words of letters, and
  /// differs in the two cases that this test pins: a letter after a digit, and a letter after a dot.
  #[test]
  fn the_framework_title_differs_after_a_digit_and_a_dot() {
    for case in cases().iter().filter(|case| case["fn"] == "title") {
      let php = case["out"].as_str().expect("a title");
      match arg(case, 0) {
        "1st place" => assert_eq!((php, "1st place".title().as_str()), ("1St Place", "1st Place")),
        "a.b c" => assert_eq!((php, "a.b c".title().as_str()), ("A.b C", "A.B C")),
        text => assert_eq!(text.title(), php, "Str::title({text:?})"),
      }
    }
  }

  /// `to_lowercase` and `to_uppercase` against `mb_strtolower` and `mb_strtoupper` of PHP 8.4, for every character
  /// of Unicode on its own. The golden record lists the characters that PHP changes. Rust has newer Unicode tables
  /// than PHP 8.4 (Unicode 16), so letters that got a case pair later differ: 97 code points with Rust 1.99, all of
  /// them outside the scripts the app writes.
  #[test]
  fn case_mapping_matches_mbstring() {
    let all = cases();
    let table = all.iter().find(|case| case["fn"] == "case_table").expect("the case table");
    let mut php = std::collections::HashMap::new();
    for line in table["out"].as_str().expect("a table").lines() {
      let mut parts = line.split(' ');
      let code = u32::from_str_radix(parts.next().expect("a code point"), 16).expect("hex");
      php.insert(code, (parts.next().expect("lower").to_owned(), parts.next().expect("upper").to_owned()));
    }
    assert!(php.len() > 2500, "the case table lost rows: {}", php.len());

    let mut differences = Vec::new();
    for c in (0..=0x10FFFF_u32).filter_map(char::from_u32) {
      let same = c.to_string();
      let (lower, upper) = php
        .get(&u32::from(c))
        .map_or((same.as_str(), same.as_str()), |(lower, upper)| (lower.as_str(), upper.as_str()));
      if c.to_lowercase().to_string() != lower || c.to_uppercase().to_string() != upper {
        differences.push(u32::from(c));
      }
    }
    assert!(differences.len() < 200, "{} differences: {differences:x?}", differences.len());
    // Latin with its common extensions, Greek, Cyrillic and Arabic.
    let app_scripts = [
      0..=0x24F,
      0x370..=0x52F,
      0x600..=0x6FF,
      0x750..=0x77F,
      0x1E00..=0x1FFF,
      0xFB50..=0xFDFF,
      0xFE70..=0xFEFF,
    ];
    differences.retain(|code| app_scripts.iter().any(|block| block.contains(code)));
    assert!(differences.is_empty(), "{differences:x?}");
  }
}
