//! Small Arabic wording helpers shared by the preview resolvers.

use std::sync::LazyLock;

use regex::Regex;

use crate::support::php::{self, PhpDate};

/// Levantine month names, as used in Syria and across the site.
const MONTHS: [&str; 12] = [
  "كانون الثاني",
  "شباط",
  "آذار",
  "نيسان",
  "أيار",
  "حزيران",
  "تموز",
  "آب",
  "أيلول",
  "تشرين الأول",
  "تشرين الثاني",
  "كانون الأول",
];

/// The forms of a counted noun: one after 1 and whole hundreds (خط), two for exactly 2 (خطّان), few for 3-10 (خطوط),
/// many for 11-99 (خطاً).
///
/// PORT NOTE: PHP passes an array with the keys `one`, `two`, `few`, `many`.
#[derive(Debug, Clone, Copy)]
pub struct CountedForms<'a> {
  pub one: &'a str,
  pub two: &'a str,
  pub few: &'a str,
  pub many: &'a str,
}

/// "10 أيلول 2025", with Western digits like the rest of the site.
pub fn date(date: &impl PhpDate) -> String {
  let date = date.zoned();

  format!("{} {} {}", date.day(), MONTHS[(date.month() - 1) as usize], date.year())
}

/// The form of a counted noun that follows a number written in digits.
pub fn counted(count: i64, forms: &CountedForms<'_>) -> String {
  let rest = count % 100;

  if count == 2 {
    forms.two.to_owned()
  } else if (3..=10).contains(&rest) {
    forms.few.to_owned()
  } else if rest >= 11 {
    forms.many.to_owned()
  } else {
    forms.one.to_owned()
  }
}

// PORT NOTE: the PHP pattern is `/\s+/u`. PCRE2 counts U+180E as a space and the `\s` of `regex` does not: it is the
// only code point where the two differ (checked on PHP 8.4 with PCRE2 10.44).
static SPACES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\s\x{180E}]+/u"));

/// One line of plain text, trimmed to a length that suits a description.
///
/// PORT NOTE: PHP defaults `limit` to 160. A caller that leaves it out passes 160.
pub fn excerpt(text: Option<&str>, limit: i64) -> String {
  let text = php::preg_replace(&SPACES, text.unwrap_or(""), " ");
  let text = php::trim(&text);

  if i64::try_from(text.chars().count()).unwrap_or(i64::MAX) <= limit {
    text.to_owned()
  } else {
    format!("{}…", php::rtrim(&php::mb_substr(text, 0, Some(limit - 1))))
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Arabic.php (49 lines)
//   confidence: high
//   todos:      0
//   notes:      date takes any php::PhpDate (Timestamp, ZonedDateTime, civil::Date); counted takes &CountedForms in place of the PHP array; excerpt has no default limit; the SPACES pattern adds U+180E to `\s` to match PCRE2
//   review:     1 fixed, 0 rejected
