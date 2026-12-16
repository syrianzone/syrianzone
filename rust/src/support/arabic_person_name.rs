//! Arabic person-name normalization, honorific stripping, compound prefix joining, patronymic comparison, and slug
//! generation for Government CVs and cross-module linking.

use std::sync::LazyLock;

use laravel::str::Str;
use regex::Regex;

use crate::support::arabic_search;
use crate::support::php;

/// Normalised names shorter than this never match by containment.
pub const MIN_MATCH_LENGTH: usize = 6;

/// Compound name prefixes joined with the following token during comparison.
const COMPOUNDS: [&str; 18] = [
  "عبد", "ابو", "ابي", "نور", "علاء", "محي", "تقي", "بهاء", "ضياء", "سيف", "صلاح", "جمال", "كمال", "شمس", "عز", "سعد", "فخر", "زين",
];

static PARENTHETICAL: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/\([^)]*\)/u"));
static SPACES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/\s+/u"));
static LEADING: LazyLock<Regex> = LazyLock::new(|| {
  php::preg(
    r"/^(?:(?:الأستاذ|الاستاذ|الدكتورة|الدكتور|دكتورة|دكتور|د\.|المهندسة|المهندس|م\.|القاضي|الشيخ|اللواء|العقيد|العميد|المقدم|الرائد|المستشارة|المستشار|السفيرة|السفير|السيدة|السيد|وزير الطاقة|وزير|معاون|محافظ)(?:\s+|$))+/u",
  )
});

/// Strip parenthetical nicknames and leading honorifics/titles for display or comparison.
/// Anchored to the start so family names like "الشيخ" or "السيد" are preserved.
pub fn clean_name(name: &str) -> String {
  let name = php::preg_replace(&PARENTHETICAL, name, " ");
  let name = php::preg_replace(&SPACES, php::trim(&name), " ");

  let stripped = php::preg_replace(&LEADING, &name, "");

  php::trim(&php::preg_replace(&SPACES, &stripped, " ")).to_owned()
}

// PORT NOTE: PHP ends the honorific with the lookahead `(?=\s|$)`, which `regex` does not have. Here the group
// `(?:\s|$)` consumes that character, and `php::preg` turns this `$` into `(?:\n?\z)`, so the match can also take a
// final line feed. Nothing follows the group in the pattern, so a name matches in both or in neither, and group 1,
// the only part read, is the same. The tests at the end of this file hold the PHP 8.4 values.
static HONORIFIC: LazyLock<Regex> = LazyLock::new(|| {
  php::preg(
    r"/^\s*(الأستاذ الدكتور|الاستاذ الدكتور|الدكتورة|الدكتور|د\.|المهندسة|المهندس|م\.|القاضي|الشيخ|اللواء|العميد|العقيد|السفير|المستشار)(?:\s|$)/u",
  )
});

/// Extract leading honorific from a full name if present.
pub fn extract_honorific(name: &str) -> Option<String> {
  if let Some(m) = HONORIFIC.captures(name) {
    return Some(php::trim(&m[1]).to_owned());
  }

  None
}

/// Fold Arabic text and join split compound names (e.g. "عبد القادر" -> "عبدالقادر")
/// while preserving single spaces between tokens.
pub fn fold_with_compounds(name: &str) -> String {
  let tokens = tokens(name);

  tokens.join(" ")
}

/// Strip honorifics, spaces, dots and spelling variants into a single comparison key.
pub fn normalize_name(name: &str) -> String {
  arabic_search::fold(&clean_name(name)).replace([' ', '.'], "")
}

static WORD_SEPARATORS: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\s.\-]+/u"));

/// Tokenize a cleaned name into folded tokens, joining compound prefixes like `عبد` or `أبو`.
pub fn tokens(name: &str) -> Vec<String> {
  let cleaned = clean_name(name);
  // `array_filter` without a callback also drops "0".
  let raw_words: Vec<&str> = WORD_SEPARATORS.split(php::trim(&cleaned)).filter(|word| php::truthy_str(word)).collect();

  let mut tokens = Vec::new();
  let count = raw_words.len();
  let mut i = 0;
  while i < count {
    let w = arabic_search::fold(raw_words[i]);
    if w.is_empty() {
      i += 1;
      continue;
    }
    if COMPOUNDS.contains(&w.as_str()) && i + 1 < count {
      let next = arabic_search::fold(raw_words[i + 1]);
      // Strip leading "ال" in compounds when comparing if needed, or join directly;
      // joining directly matches "عبدالقادر" and "عبد القادر".
      tokens.push(format!("{w}{next}"));
      i += 1;
    } else {
      tokens.push(w);
    }
    i += 1;
  }

  tokens
}

/// Compare two Arabic person names, accounting for leading titles/prefixes,
/// compound `عبد` variations, optional `ال` on surnames ("عزام الغريب" vs "عزام غريب"),
/// and middle patronymics ("محمد عبد الرحمن تركو" vs "محمد تركو").
pub fn names_match(a: &str, b: &str) -> bool {
  let norm_a = normalize_name(a);
  let norm_b = normalize_name(b);

  if norm_a.chars().count() < MIN_MATCH_LENGTH || norm_b.chars().count() < MIN_MATCH_LENGTH {
    return false;
  }

  if norm_a == norm_b || norm_a.ends_with(norm_b.as_str()) || norm_b.ends_with(norm_a.as_str()) {
    return true;
  }

  let short_a = first_and_last_normalized(a, false);
  let short_b = first_and_last_normalized(b, false);

  if short_a.is_some() && short_a == short_b {
    return true;
  }

  let bare_a = first_and_last_normalized(a, true);
  let bare_b = first_and_last_normalized(b, true);

  bare_a.is_some() && bare_a == bare_b
}

/// First and last compound-aware tokens concatenated, or `None` when fewer than 2 tokens.
///
/// PORT NOTE: PHP defaults `$stripSurnameAl` to false. Rust has no default argument, so each caller passes it.
pub fn first_and_last_normalized(name: &str, strip_surname_al: bool) -> Option<String> {
  let tokens = tokens(name);
  if tokens.len() < 2 {
    return None;
  }

  let first = &tokens[0];
  let mut last = tokens[tokens.len() - 1].clone();
  if strip_surname_al && last.starts_with("ال") && last.chars().count() > 4 {
    last = php::mb_substr(&last, 2, None);
  }

  let combined = format!("{first}{last}");

  if combined.chars().count() >= MIN_MATCH_LENGTH {
    Some(combined)
  } else {
    None
  }
}

/// Generate a clean ASCII URL slug from an English or Arabic name/title.
///
/// PORT NOTE: PHP defaults `$fallbackPrefix` to 'official'. Rust has no default argument, so each caller passes it.
pub fn slug(text: &str, fallback_prefix: &str) -> String {
  let text = php::trim(text);
  if text.is_empty() {
    return format!("{fallback_prefix}-{}", laravel::str::random(6).to_lowercase());
  }

  let transliterated = transliterate_arabic_to_latin(text);
  let slug = php::str_slug(&transliterated);

  if !slug.is_empty() {
    php::mb_substr(&slug, 0, Some(150))
  } else {
    format!("{fallback_prefix}-{}", laravel::str::random(6).to_lowercase())
  }
}

static DIACRITICS: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\x{064B}-\x{065F}\x{0670}\x{0640}]/u"));

/// Basic Arabic-to-Latin transliteration for slug generation when no English name is given.
fn transliterate_arabic_to_latin(text: &str) -> String {
  let map = [
    ("أ", "a"),
    ("إ", "i"),
    ("آ", "a"),
    ("ٱ", "a"),
    ("ا", "a"),
    ("ب", "b"),
    ("ت", "t"),
    ("ث", "th"),
    ("ج", "j"),
    ("ح", "h"),
    ("خ", "kh"),
    ("د", "d"),
    ("ذ", "dh"),
    ("ر", "r"),
    ("ز", "z"),
    ("س", "s"),
    ("ش", "sh"),
    ("ص", "s"),
    ("ض", "d"),
    ("ط", "t"),
    ("ظ", "z"),
    ("ع", "a"),
    ("غ", "gh"),
    ("ف", "f"),
    ("ق", "q"),
    ("ك", "k"),
    ("ل", "l"),
    ("م", "m"),
    ("ن", "n"),
    ("ه", "h"),
    ("ة", "a"),
    ("و", "w"),
    ("ؤ", "u"),
    ("ي", "y"),
    ("ى", "a"),
    ("ئ", "i"),
    ("ء", ""),
  ];

  let clean = php::preg_replace(&DIACRITICS, text, "");

  // `strtr` with an array: one pass, longest key first.
  clean.swap(&map)
}

// The expected values are what PHP 8.4 printed for the same calls (sz-php-cli).
#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn extract_honorific_reads_what_the_php_lookahead_read() {
    let cases = [
      ("الشيخ", Some("الشيخ")),
      ("الشيخ\n", Some("الشيخ")),
      ("الشيخة فاطمة", None),
      ("  د. أحمد", Some("د.")),
      ("الأستاذ الدكتور سامر", Some("الأستاذ الدكتور")),
      ("محمد الشيخ", None),
      ("الدكتورة\tهند", Some("الدكتورة")),
    ];
    for (name, honorific) in cases {
      assert_eq!(extract_honorific(name).as_deref(), honorific, "extract_honorific({name:?})");
    }
  }

  #[test]
  fn normalize_name_drops_titles_spaces_and_dots() {
    assert_eq!(normalize_name("الدكتور م. أحمد (أبو علي) الشيخ"), "احمدالشيخ");
    assert_eq!(normalize_name("د. عبد القادر  الحسن"), "عبدالقادرالحسن");
    assert_eq!(normalize_name("السيد"), "");
  }

  #[test]
  fn compounds_join_and_the_surname_al_is_optional() {
    assert_eq!(fold_with_compounds("الدكتور م. أحمد (أبو علي) الشيخ"), "احمد الشيخ");
    assert_eq!(fold_with_compounds("د. عبد القادر  الحسن"), "عبدالقادر الحسن");
    assert!(names_match("د. عبد القادر  الحسن", "عبدالقادر حسن"));
    assert!(!names_match("الدكتور م. أحمد (أبو علي) الشيخ", "عبدالقادر حسن"));
  }
}

// PORT STATUS
//   source:     app/Support/ArabicPersonName.php (186 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free functions; tokens returns Vec<String>, extract_honorific and first_and_last_normalized return Option<String>; first_and_last_normalized and slug take the PHP default as an explicit argument (no Rust caller yet, and every PHP caller of slug passes it); the honorific lookahead is a consuming group (PORT NOTE); strtr is Str::swap (needs laravel::str::Str); the unit tests hold PHP 8.4 values of extract_honorific, normalize_name, fold_with_compounds and names_match
//   review:     0 fixed, 0 rejected (earlier run: 2 fixed, 1 rejected)
