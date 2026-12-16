//! The public address of a Mishwar place: /mishwar/{id}-{slug}.
//!
//! The id is what the page is looked up by, so a renamed place keeps working
//! and the old slug 301s to the new one. The slug is the place's Arabic name,
//! kept readable: tashkeel and tatweel are dropped, anything that is not a
//! letter or a digit becomes one hyphen.
//!
//! path() returns the percent-encoded form (what goes into hrefs, canonical
//! tags, sitemaps and IndexNow); browsers show it decoded.

use std::sync::LazyLock;

use percent_encoding::percent_decode_str;
use regex::Regex;

use crate::support::php;

/// Longest slug kept, in characters; the id alone is enough to resolve.
const MAX_SLUG_CHARS: usize = 60;

pub fn slug(name: &str) -> String {
  // tashkeel (U+064B to U+065F, U+0670) and tatweel (U+0640)
  static TASHKEEL: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\x{064B}-\x{065F}\x{0670}\x{0640}]/u"));
  static NOT_LETTER_OR_DIGIT: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[^\p{L}\p{N}]+/u"));

  // PORT NOTE: the PHP `?? $name` and `?? $slug` fallbacks cover invalid UTF-8, which a `&str` cannot hold.
  // PORT NOTE: `\p{L}` and `\p{N}` come from the Unicode tables of the `regex` crate, where PHP used those of PCRE2. A
  // character that only one table calls a letter or a digit gives another slug, and with it another canonical URL.
  // tests/fixtures/golden/preg.json checks this pattern against PHP on the 77 shared subjects, not on place names.
  // TODO(port): a golden of `slug` over the place names of the database.
  let slug = php::preg_replace(&TASHKEEL, name, "");
  let slug = php::preg_replace(&NOT_LETTER_OR_DIGIT, &slug, "-");
  let mut slug = slug.trim_matches('-').to_lowercase();

  if slug.chars().count() > MAX_SLUG_CHARS {
    slug = php::mb_substr(&slug, 0, Some(MAX_SLUG_CHARS as i64)).trim_end_matches('-').to_owned();
  }

  slug
}

/// Percent-encoded path, e.g. /mishwar/216-%D9%85%D8%AD%D8%B7%D8%A9-...
pub fn path(id: i64, name: &str) -> String {
  let slug = slug(name);

  format!(
    "/mishwar/{id}{}",
    if slug.is_empty() {
      String::new()
    } else {
      format!("-{}", php::rawurlencode(&slug))
    }
  )
}

/// The id and decoded slug of a /mishwar/{segment} segment, or None when
/// the segment does not start with a place id.
pub fn parse(segment: &str) -> Option<(i64, String)> {
  static SEGMENT: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^([1-9][0-9]{0,9})(?:-(.*))?$/u"));

  // PORT NOTE: `rawurldecode` can give bytes that are not UTF-8. PHP's `preg_match` with `/u` then fails, and the
  // function returns null. The decode error here is that same `None`.
  let segment = percent_decode_str(segment).decode_utf8().ok()?;
  let m = SEGMENT.captures(&segment)?;

  Some((php::to_int(&m[1]), m.get(2).map_or("", |group| group.as_str()).to_owned()))
}

// PORT STATUS
//   source:     app/Services/Places/PlaceUrls.php (58 lines)
//   confidence: high
//   todos:      1
//   notes:      a module of three sync functions; parse returns Option<(i64, String)> for PHP's [int, string]|null; uses php::preg, php::preg_replace, php::mb_substr, php::rawurlencode, php::to_int and percent_encoding::percent_decode_str; slug equality with PHP depends on equal Unicode tables for \p{L} and \p{N}, and no golden covers the place names yet
//   review:     1 fixed, 0 rejected
