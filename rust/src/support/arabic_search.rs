//! The one fold behind every Arabic text comparison in the app.
//!
//! People type the same word four ways: «أحمد» / «احمد», «صلاة» / «صلاه», «مؤسسة» / «موسسه», with or without
//! diacritics and tatweel. Folding both the query and the stored text to one spelling is what makes a search find it.
//!
//! Callers: the stored `*_fold` search columns (`SearchFold`, filled by `FoldsSearchColumns`), `Facts::normalizeName()`
//! and `SpeakerDirectory::normalizeName()`. The browser folds with the same rules in `resources/js/Lib/arabic.ts`, and
//! `resources/data/search-fold.json` holds the cases both language tests assert, so the two cannot drift unnoticed.

use std::sync::LazyLock;

use regex::Regex;

use crate::support::php;

/// Latin transliteration letters, folded to the letter they stand for.
const LATIN: [(&str, &str); 11] = [
  ("ḥ", "h"),
  ("ẖ", "h"),
  ("ḫ", "h"),
  ("ḩ", "h"),
  ("ş", "s"),
  ("ṣ", "s"),
  ("ţ", "t"),
  ("ṭ", "t"),
  ("ā", "a"),
  ("ū", "u"),
  ("ī", "i"),
];

static DIACRITICS: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\x{064B}-\x{065F}\x{0670}\x{0640}]/u"));
// PORT NOTE: the PHP literal has the characters U+2010 to U+2015 in the class. They are escaped here because the
// style bans en and em dashes in source files. The pattern value is the same.
static DASHES: LazyLock<Regex> = LazyLock::new(|| php::preg("/[\\-\u{2010}\u{2011}\u{2012}\u{2013}\u{2014}\u{2015}]/u"));
static SPACES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/\s+/u"));

/// Fold `text` to its comparison form: lowercase, no diacritics or tatweel, one spelling per letter, Latin
/// transliteration without its diacritics, and single spaces. An empty or whitespace-only string folds to "".
///
/// PORT NOTE: two accepted differences from PHP reach the stored `*_fold` columns. PCRE `\s` under `/u` matches
/// U+180E and the Rust `\s` does not, so PHP folds it to a space and Rust keeps it (crates.md section 5). And
/// `to_lowercase` knows 97 newer case pairs than `mb_strtolower`, all outside the Latin, Greek, Cyrillic and Arabic
/// blocks (foundation.md section 11).
pub fn fold(text: &str) -> String {
  let mut folded = php::trim(text).to_lowercase();
  if folded.is_empty() {
    return String::new();
  }

  // Arabic diacritics and tatweel carry no identity here.
  folded = php::preg_replace(&DIACRITICS, &folded, "");
  // The same letter typed with a different hamza, ta marbuta or alef maqsura: أ إ آ ٱ to ا, ة to ه, ى to ي, ؤ to و,
  // ئ to ي.
  for (search, replace) in [
    ("أ", "ا"),
    ("إ", "ا"),
    ("آ", "ا"),
    ("ٱ", "ا"),
    ("ة", "ه"),
    ("ى", "ي"),
    ("ؤ", "و"),
    ("ئ", "ي"),
  ] {
    folded = folded.replace(search, replace);
  }
  // Latin transliteration: the apostrophe and the dash are separators.
  for search in ["'", "`", "’", "‘"] {
    folded = folded.replace(search, "");
  }
  folded = php::preg_replace(&DASHES, &folded, " ");
  for (search, replace) in LATIN {
    folded = folded.replace(search, replace);
  }

  php::preg_replace(&SPACES, &folded, " ")
}

// PORT STATUS
//   source:     app/Support/ArabicSearch.php (69 lines)
//   confidence: high
//   todos:      0
//   notes:      str_replace with two arrays is a loop of replace calls in the PHP order; the three patterns are in the preg golden set; U+180E and the newer case pairs differ (PORT NOTE on fold)
//   review:     1 fixed, 0 rejected
