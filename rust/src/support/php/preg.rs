//! The PCRE patterns of the PHP source as patterns of the `regex` crate. `preg` takes the PHP literal as it is,
//! delimiters and flags included, and does the translation that is easy to get wrong by hand:
//!
//! - `$` without the `m` or `D` flag also matches before a final line feed: it becomes `(?:\n?\z)`.
//! - Without the `u` flag `\d`, `\w`, `\s` and `\b` are ASCII: they become `[0-9]`, `[0-9A-Za-z_]`, the six ASCII
//!   spaces and `(?-u:\b)`.
//! - A `{`, a `}`, and a `[`, `&` or `~` inside a class that PCRE reads as plain characters are escaped.
//!
//! `regex` has no lookaround, no backreference, no atomic group and no possessive quantifier. `preg_pattern`
//! answers `Err` for a pattern with one, and `preg` panics: rewrite that pattern by hand with a `PORT NOTE`.
//!
//! Two differences stay. The match of a `$` includes the final line feed, where PCRE only looks at it. And a
//! pattern without the `u` flag works on bytes in PHP and on characters here: `.` and a negated class match one
//! whole character, where PHP matches each of its bytes. For ASCII text the two are equal.
//!
//! Golden values: `tests/fixtures/golden/preg.json`, written by `porting/golden/preg.php`. It has every literal
//! pattern of the PHP app.

use regex::Regex;

/// The ASCII characters of `\d`, `\w` or `\s` in a pattern without the `u` flag, as the inside of a class.
fn ascii_class(letter: char) -> &'static str {
  match letter.to_ascii_lowercase() {
    'd' => "0-9",
    'w' => "0-9A-Za-z_",
    _ => r"\t\n\x0B\x0C\r\x20",
  }
}

/// The offset after a `{n}`, `{n,}` or `{n,m}` that starts at `at`, or `None` when the brace is a plain character.
fn quantifier_end(chars: &[char], at: usize) -> Option<usize> {
  let digits = |from: usize| chars[from..].iter().take_while(|c| c.is_ascii_digit()).count();
  let mut end = at + 1 + digits(at + 1);
  if end == at + 1 {
    return None;
  }
  if chars.get(end) == Some(&',') {
    end += 1;
    end += digits(end);
  }

  (chars.get(end) == Some(&'}')).then_some(end + 1)
}

/// The offset after the `:]` of a POSIX class such as `[:alpha:]` that starts at `at`.
fn posix_end(chars: &[char], at: usize) -> Option<usize> {
  (at + 2..chars.len().saturating_sub(1))
    .find(|&end| chars[end] == ':' && chars[end + 1] == ']')
    .map(|end| end + 2)
}

/// The `regex` pattern of a PHP pattern literal such as `/^(\d{4})-(\d{2})$/u`, the first argument of a `preg_*`
/// function. `Err` names the construct that `regex` does not have.
pub fn preg_pattern(pattern: &str) -> Result<String, String> {
  let open = pattern.chars().next().ok_or("an empty pattern")?;
  let close = match open {
    '(' => ')',
    '[' => ']',
    '{' => '}',
    '<' => '>',
    other => other,
  };
  let (body, flags) = pattern[open.len_utf8()..].rsplit_once(close).ok_or("no closing delimiter")?;

  let (mut unicode, mut multiline, mut dollar_end_only) = (false, false, false);
  let mut kept = String::new();
  for flag in flags.chars() {
    match flag {
      'u' => unicode = true,
      'D' => dollar_end_only = true,
      'i' | 'm' | 's' | 'x' | 'U' => {
        kept.push(flag);
        multiline |= flag == 'm';
      }
      other => return Err(format!("the flag {other}")),
    }
  }
  let mut out = if kept.is_empty() { String::new() } else { format!("(?{kept})") };

  let chars: Vec<char> = body.chars().collect();
  let (mut at, mut in_class, mut quantified) = (0, false, false);
  while at < chars.len() {
    let c = chars[at];
    let next = chars.get(at + 1).copied();
    let was_quantified = std::mem::take(&mut quantified);
    match c {
      '\\' => {
        let escaped = next.ok_or("a backslash at the end")?;
        at += 1;
        match escaped {
          'd' | 'w' | 's' if !unicode && in_class => out.push_str(ascii_class(escaped)),
          'd' | 'w' | 's' if !unicode => {
            out.push('[');
            out.push_str(ascii_class(escaped));
            out.push(']');
          }
          'D' | 'W' | 'S' if !unicode && in_class => return Err(format!("\\{escaped} in a class without the u flag")),
          'D' | 'W' | 'S' if !unicode => {
            out.push_str("[^");
            out.push_str(ascii_class(escaped));
            out.push(']');
          }
          'b' | 'B' if !unicode && !in_class => {
            out.push_str("(?-u:\\");
            out.push(escaped);
            out.push(')');
          }
          'Z' if !in_class => out.push_str(r"(?:\n?\z)"),
          'h' => out.push_str(if in_class { r"\t\x20" } else { r"[\t\x20]" }),
          // `regex` reads `\<` and `\>` as word boundaries. PCRE reads them as the characters.
          '<' | '>' => out.push(escaped),
          'x' | 'p' | 'P' => {
            out.push('\\');
            out.push(escaped);
            if chars.get(at + 1) == Some(&'{') {
              while at + 1 < chars.len() && chars[at] != '}' {
                at += 1;
                out.push(chars[at]);
              }
            }
          }
          '0'..='9' | 'R' | 'K' | 'G' | 'X' | 'C' | 'e' | 'g' | 'k' | 'N' | 'Q' | 'E' => return Err(format!("\\{escaped}")),
          other => {
            out.push('\\');
            out.push(other);
          }
        }
      }
      ']' if in_class => {
        in_class = false;
        out.push(']');
      }
      '[' if in_class && next == Some(':') => {
        let stop = posix_end(&chars, at).ok_or("a POSIX class that does not end")?;
        out.extend(&chars[at..stop]);
        at = stop - 1;
      }
      // `regex` reads these as a nested class and as set operators.
      '[' | '&' | '~' if in_class => {
        out.push('\\');
        out.push(c);
      }
      _ if in_class && !unicode && !c.is_ascii() => {
        return Err(format!("{c} in a class without the u flag: PHP matches its bytes"));
      }
      _ if in_class => out.push(c),
      '[' => {
        in_class = true;
        out.push('[');
        if next == Some('^') {
          out.push('^');
          at += 1;
        }
        // A `]` that opens a class is a member of it.
        if chars.get(at + 1) == Some(&']') {
          out.push_str("\\]");
          at += 1;
        }
      }
      '$' if multiline => out.push('$'),
      '$' if dollar_end_only => out.push_str(r"\z"),
      '$' => out.push_str(r"(?:\n?\z)"),
      '(' if next == Some('?') => {
        let third = chars.get(at + 2).copied().unwrap_or(' ');
        let fourth = chars.get(at + 3).copied().unwrap_or(' ');
        let lookaround = matches!(third, '=' | '!') || (third == '<' && matches!(fourth, '=' | '!'));
        let other = matches!(third, '>' | '|' | '#' | '\'' | '&' | 'R') || third.is_ascii_digit() || (third == 'P' && matches!(fourth, '=' | '>'));
        if lookaround || other {
          return Err(format!("(?{third}{fourth}"));
        }
        out.push_str("(?");
        at += 1;
      }
      '*' | '+' | '?' => {
        if was_quantified && c == '+' {
          return Err("a possessive quantifier".to_owned());
        }
        out.push(c);
        quantified = !was_quantified;
      }
      '{' => match quantifier_end(&chars, at) {
        Some(stop) => {
          out.extend(&chars[at..stop]);
          at = stop - 1;
          quantified = true;
        }
        None => out.push_str("\\{"),
      },
      '}' => out.push_str("\\}"),
      other => out.push(other),
    }
    at += 1;
  }
  if in_class {
    return Err("a class that does not end".to_owned());
  }

  Ok(out)
}

/// A PHP pattern literal as a `Regex`: the first argument of `preg_match`, `preg_replace`, `preg_split` and
/// `preg_match_all`. `static DATE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^(\d{4})-(\d{2})-(\d{2})$/"));`
///
/// Write the value of the PHP string: `'/^\d+$/'` is `r"/^\d+$/"`, and `'/\\\\/'` is `r"/\\/"`.
///
/// # Panics
///
/// When `regex` cannot express the pattern (`preg_pattern` says why). Every pattern is a literal, so a test that
/// runs the code once finds it.
pub fn preg(pattern: &str) -> Regex {
  let translated = preg_pattern(pattern).unwrap_or_else(|reason| panic!("php::preg cannot translate {pattern}: {reason}"));

  Regex::new(&translated).unwrap_or_else(|error| panic!("php::preg made {translated} of {pattern}: {error}"))
}

/// PHP `preg_replace($pattern, $replacement, $subject)` for a `Regex` of `preg`: every match is replaced, and the
/// replacement has the PHP syntax, `$1`, `${1}` and `\1`. A `$` before anything else is a plain character.
/// `php::preg_replace(&SPACES, &name, " ")`.
pub fn preg_replace(regex: &Regex, subject: &str, replacement: &str) -> String {
  let chars: Vec<char> = replacement.chars().collect();
  // The count of digits of a group number at an offset: PHP reads one or two.
  let digits = |from: usize| chars.iter().skip(from).take(2).take_while(|c| c.is_ascii_digit()).count();
  let mut out = String::new();
  let mut at = 0;
  while at < chars.len() {
    let braced = chars.get(at + 1) == Some(&'{') && digits(at + 2) > 0 && chars.get(at + 2 + digits(at + 2)) == Some(&'}');
    match chars[at] {
      '$' | '\\' if digits(at + 1) > 0 => {
        let count = digits(at + 1);
        out.push_str("${");
        out.extend(&chars[at + 1..at + 1 + count]);
        out.push('}');
        at += count;
      }
      '$' if braced => {
        let count = digits(at + 2);
        out.push_str("${");
        out.extend(&chars[at + 2..at + 2 + count]);
        out.push('}');
        at += count + 2;
      }
      '\\' if chars.get(at + 1) == Some(&'\\') => {
        out.push('\\');
        at += 1;
      }
      '$' => out.push_str("$$"),
      other => out.push(other),
    }
    at += 1;
  }

  regex.replace_all(subject, out.as_str()).into_owned()
}

#[cfg(test)]
mod tests {
  use serde_json::{Value, json};

  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/preg.json");

  /// Without the `u` flag a negated class matches each byte of a character, so PHP makes one replacement for each
  /// byte and `regex` one for the character. The app replaces with an empty text, which is the same in both.
  const COUNTS_BYTES: [&str; 2] = [r"/[^a-z0-9\-]/", r"/[^a-zA-Z0-9_\-\/]/"];

  #[test]
  fn every_pattern_of_the_app_answers_as_pcre_answers() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let subjects: Vec<&str> = cases[0]["out"]
      .as_array()
      .expect("the subjects")
      .iter()
      .map(|subject| subject.as_str().expect("a subject"))
      .collect();
    let mut unsupported = Vec::new();
    let mut checked = 0;
    for case in &cases[1..] {
      let pattern = case["args"][0].as_str().expect("a pattern");
      if let Err(reason) = preg_pattern(pattern) {
        if case["fn"] == "preg_match" {
          unsupported.push(format!("{pattern}: {reason}"));
        }
        continue;
      }
      let regex = preg(pattern);
      let answers = case["out"].as_array().expect("one answer for each subject");
      assert_eq!(answers.len(), subjects.len());
      for (subject, want) in subjects.iter().zip(answers) {
        if want == "BYTES" || (COUNTS_BYTES.contains(&pattern) && !subject.is_ascii()) {
          continue;
        }
        let got = match case["fn"].as_str().expect("a function name") {
          "preg_match" => json!(
            regex
              .captures(subject)
              .map(|found| found.iter().map(|group| group.map(|group| group.as_str())).collect::<Vec<_>>())
          ),
          "preg_replace" => json!(preg_replace(&regex, subject, case["args"][1].as_str().expect("a replacement"))),
          _ => json!(regex.split(subject).collect::<Vec<_>>()),
        };
        // The match of a `$` includes the final line feed, where PCRE only looks at it.
        let same = got == *want
          || match (&got, want) {
            (Value::Array(got), Value::Array(want)) if !got.is_empty() && !want.is_empty() => {
              got[1..] == want[1..] && got[0].as_str().and_then(|whole| whole.strip_suffix('\n')) == want[0].as_str()
            }
            (Value::String(got), Value::String(want)) => want.strip_suffix('\n') == Some(got.as_str()),
            _ => false,
          };
        assert!(same, "{} {pattern} on {subject:?}: got {got}, PHP gives {want}", case["fn"]);
        checked += 1;
      }
    }
    // The four literal patterns with a lookahead or a backreference.
    assert_eq!(unsupported.len(), 4, "{unsupported:#?}");
    assert!(checked > 6500, "the golden file lost cases: {checked}");
  }

  #[test]
  fn a_pattern_is_translated_for_the_regex_crate() {
    assert_eq!(preg_pattern("/^a$/").as_deref(), Ok(r"^a(?:\n?\z)"));
    assert_eq!(preg_pattern("/^a$/D").as_deref(), Ok(r"^a\z"));
    assert_eq!(preg_pattern("/^a$/m").as_deref(), Ok("(?m)^a$"));
    assert_eq!(preg_pattern(r"/^-?\d+$/").as_deref(), Ok(r"^-?[0-9]+(?:\n?\z)"));
    assert_eq!(preg_pattern(r"/^[\w.-]+\s/").as_deref(), Ok(r"^[0-9A-Za-z_.-]+[\t\n\x0B\x0C\r\x20]"));
    assert_eq!(preg_pattern(r"/\d+\b/u").as_deref(), Ok(r"\d+\b"));
    assert_eq!(preg_pattern("#^https?://#i").as_deref(), Ok("(?i)^https?://"));
    assert_eq!(
      preg_pattern(r"/[\x{064B}-\x{065F}]{2,}x{y}/u").as_deref(),
      Ok(r"[\x{064B}-\x{065F}]{2,}x\{y\}")
    );
    assert_eq!(preg_pattern("/[]a[&]/").as_deref(), Ok(r"[\]a\[\&]"));
    for unsupported in [
      "/a(?=b)/",
      "/a(?!b)/",
      "/(?<=a)b/",
      r"/(a)\1/",
      "/a++/",
      "/(?>a)/",
      "/a/e",
      "a",
      r"/[\D]/",
      "/[؟]/",
    ] {
      assert!(preg_pattern(unsupported).is_err(), "{unsupported} must not translate");
    }
  }

  #[test]
  fn a_translated_pattern_matches_what_pcre_matches() {
    // PHP: preg_match('/^a$/', "a\n") is 1, and with the D flag it is 0.
    assert!(preg("/^a$/").is_match("a\n"));
    assert!(!preg("/^a$/D").is_match("a\n"));
    // PHP: without the u flag `\d` is an ASCII digit. With it, an Arabic-Indic digit matches.
    assert!(!preg(r"/^\d+$/").is_match("١٢٣"));
    assert!(preg(r"/^\d+$/u").is_match("١٢٣"));
    assert!(preg(r"/^\w+$/u").is_match("دمشق"));
  }

  #[test]
  fn a_replacement_has_the_php_syntax() {
    let regex = preg(r"/(\d+)-(\d+)/");
    assert_eq!(preg_replace(&regex, "a 12-34 b", r"$2-\1"), "a 34-12 b");
    // PHP 8.4: preg_replace('/(\d+)-(\d+)/', '${1} costs $5 and $', '12-34') is "12 costs  and $".
    assert_eq!(preg_replace(&regex, "12-34", "${1} costs $5 and $"), "12 costs  and $");
    assert_eq!(preg_replace(&regex, "a 12-34 b", r"$2-\\1"), r"a 34-\1 b");
    assert_eq!(preg_replace(&preg(r"/\s+/u"), "a \u{A0} b\tc", " "), "a b c");
  }
}
