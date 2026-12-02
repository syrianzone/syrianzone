//! Dates as Carbon reads and prints them: `Carbon::parse()` for the shapes of text that the app gives it, and
//! `format()` with the format characters of PHP `date()`.
//!
//! Golden values: `tests/fixtures/golden/date.json`, written by `porting/golden/date.php`.

use laravel::time::civil::{Date, DateTime};
use laravel::time::fmt::rfc2822::DateTimeParser;
use laravel::time::tz::{Offset, TimeZone};
use laravel::time::{Timestamp, ZonedDateTime};

use super::text::trim;

// ***** Carbon::parse *****

/// Carbon `Carbon::parse($text)` with the application timezone UTC: the instant that the text names. See
/// `parse_date_in` for the shapes it reads.
pub fn parse_date(text: &str) -> laravel::Result<Timestamp> {
  Ok(parse_date_in(text, "UTC")?.timestamp())
}

/// Carbon `Carbon::parse($text, $zone)`. A text without an offset is a wall clock in `zone`. A text with an offset
/// keeps its own offset, and `zone` is not used, as in Carbon.
///
/// It reads a date as `Y-m-d`, `Y/m/d` or the American `m/d/Y`, with one or two digits for the month and the day.
/// A time may follow `T` or spaces and tabs: `H:i`, `H:i:s`, with an optional fraction. Then an optional `Z`, `UTC`,
/// `GMT`, `+03:00`, `+0300`, `+03` or `+3`. It also reads RFC 2822 (`Mon, 20 Jul 2026 16:07:29 +0000`, the date of
/// a feed). As Carbon does, it counts a day past the end of the month into the next month (February 30 is March 2),
/// reads `24:00` as the next day, and moves an RFC 2822 date forward to the weekday that the text names.
///
/// Any other text is an error, where Carbon reads many more: `tomorrow`, `1 December 2026`, `20261201`, `@1700000000`.
/// An empty text is an error too, and Carbon gives the current time for it.
pub fn parse_date_in(text: &str, zone: &str) -> laravel::Result<ZonedDateTime> {
  let text = trim(text);
  let Some(parts) = scan_iso(text) else {
    return rfc2822(text);
  };

  let zone = match parts.zone {
    Some(Zone::Offset(seconds)) => TimeZone::fixed(Offset::from_seconds(seconds)?),
    Some(Zone::Utc) => TimeZone::UTC,
    None if zone == "UTC" => TimeZone::UTC,
    None => TimeZone::get(zone)?,
  };
  // PHP counts on from the first of the month, which is how February 30 and 24:00 land on a real day.
  let first = DateTime::from(Date::new(parts.year, parts.month, 1)?).to_zoned_datetime(TimeZone::UTC)?;
  let clock = Timestamp::new(first.timestamp().as_second() + parts.seconds, parts.nanosecond)?;

  Ok(clock.to_zoned_datetime(TimeZone::UTC).datetime().to_zoned_datetime(zone)?)
}

/// An RFC 2822 date. timelib moves it forward to the weekday that the text names: `Mon, 01 Dec 2026` is a Tuesday,
/// and Carbon reads it as Monday the 7th.
fn rfc2822(text: &str) -> laravel::Result<ZonedDateTime> {
  let date = DateTimeParser::new().relaxed_weekday(true).parse_zoned_datetime(text)?;
  let named = (1_i8..)
    .zip(DAYS)
    .find(|(_, day)| text.get(..3).is_some_and(|name| day[..3].eq_ignore_ascii_case(name)));
  let Some((named, _)) = named else {
    return Ok(date);
  };
  let ahead = i64::from((named - date.weekday().to_monday_one_offset()).rem_euclid(7));
  let moved = Timestamp::new(date.timestamp().as_second() + ahead * 86400, date.subsec_nanosecond())?;

  Ok(moved.to_zoned_datetime(date.time_zone().clone()))
}

enum Zone {
  /// The text says `UTC`.
  Utc,
  /// The offset from UTC in seconds: `Z` and `GMT` are 0.
  Offset(i32),
}

struct IsoParts {
  year: i16,
  month: i8,
  /// The seconds from the start of the first day of the month to the time that the text names.
  seconds: i64,
  nanosecond: i32,
  zone: Option<Zone>,
}

struct Scanner<'a> {
  bytes: &'a [u8],
  at: usize,
}

impl Scanner<'_> {
  fn peek(&self) -> Option<u8> {
    self.bytes.get(self.at).copied()
  }

  fn eat(&mut self, byte: u8) -> bool {
    let found = self.peek() == Some(byte);
    if found {
      self.at += 1;
    }

    found
  }

  /// From `least` to `most` digits, as a number.
  fn digits(&mut self, least: usize, most: usize) -> Option<i32> {
    let count = self.bytes[self.at..].iter().take(most).take_while(|byte| byte.is_ascii_digit()).count();
    if count < least {
      return None;
    }
    let digits = &self.bytes[self.at..self.at + count];
    self.at += count;

    Some(digits.iter().fold(0, |number, digit| number * 10 + i32::from(digit - b'0')))
  }

  fn spaces(&mut self) {
    while matches!(self.peek(), Some(b' ' | b'\t')) {
      self.at += 1;
    }
  }
}

/// The year, the month and the day of `Y-m-d`, `Y/m/d` or `m/d/Y`.
fn scan_date(scan: &mut Scanner<'_>) -> Option<(i32, i32, i32)> {
  if let Some(year) = scan.digits(4, 4) {
    if let Some(separator @ (b'-' | b'/')) = scan.peek() {
      scan.at += 1;
      let month = scan.digits(1, 2)?;
      let day = scan.eat(separator).then(|| scan.digits(1, 2))??;

      return Some((year, month, day));
    }
    scan.at = 0;
  }
  let month = scan.digits(1, 2)?;
  let day = scan.eat(b'/').then(|| scan.digits(1, 2))??;
  let year = scan.eat(b'/').then(|| scan.digits(4, 4))??;

  Some((year, month, day))
}

/// Reads the shapes that `parse_date_in` names. `None` means that the text has another shape, or a number that
/// Carbon refuses: month 13, day 32, hour 25, minute 60.
fn scan_iso(text: &str) -> Option<IsoParts> {
  let mut scan = Scanner {
    bytes: text.as_bytes(),
    at: 0,
  };
  let (year, month, day) = scan_date(&mut scan)?;
  if scan.peek().is_some_and(|byte| byte.is_ascii_digit()) || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
    return None;
  }

  // A time follows `T`, or spaces and tabs. Spaces may also come before an offset, so they count only with a time.
  let (mut hour, mut minute, mut second, mut nanosecond) = (0, 0, 0, 0);
  let start = scan.at;
  let after_t = matches!(scan.peek(), Some(b'T' | b't'));
  if after_t {
    scan.at += 1;
  } else {
    scan.spaces();
  }
  let led = scan.at > start;
  match scan.digits(1, 2) {
    Some(hours) if led && scan.eat(b':') => {
      hour = hours;
      minute = scan.digits(1, 2)?;
      if scan.eat(b':') {
        second = scan.digits(1, 2)?;
        if scan.eat(b'.') {
          let fraction = scan.at;
          while scan.peek().is_some_and(|byte| byte.is_ascii_digit()) {
            scan.at += 1;
          }
          if scan.at == fraction {
            return None;
          }
          // PHP keeps microseconds: six digits, and no rounding of the rest.
          let micros = scan.bytes[fraction..scan.at].iter().chain(b"000000").take(6);
          nanosecond = micros.fold(0, |number, digit| number * 10 + i32::from(digit - b'0')) * 1000;
        }
      }
      if scan.peek().is_some_and(|byte| byte.is_ascii_digit()) {
        return None;
      }
    }
    _ if after_t => return None,
    _ => scan.at = start,
  }
  if hour > 24 || minute > 59 || second > 60 {
    return None;
  }

  scan.spaces();
  let zone = match &text[scan.at..] {
    "" => None,
    "UTC" | "utc" => Some(Zone::Utc),
    "Z" | "z" | "GMT" | "gmt" => Some(Zone::Offset(0)),
    _ => {
      let sign = match scan.peek()? {
        b'+' => 1,
        b'-' => -1,
        _ => return None,
      };
      scan.at += 1;
      let hours = scan.digits(1, 2)?;
      let (mut minutes, mut seconds) = (0, 0);
      if scan.peek().is_some() {
        scan.eat(b':');
        minutes = scan.digits(2, 2)?;
        if scan.peek().is_some() {
          scan.eat(b':');
          seconds = scan.digits(2, 2)?;
        }
      }
      let offset = hours * 3600 + minutes * 60 + seconds;
      if scan.peek().is_some() || minutes > 59 || offset >= 86400 {
        return None;
      }
      Some(Zone::Offset(sign * offset))
    }
  };

  Some(IsoParts {
    year: i16::try_from(year).ok()?,
    month: i8::try_from(month).ok()?,
    seconds: i64::from(day - 1) * 86400 + i64::from(hour) * 3600 + i64::from(minute) * 60 + i64::from(second),
    nanosecond,
    zone,
  })
}

// ***** format *****

/// A value that `date_format` prints: a `ZonedDateTime` in its own zone, and a `Timestamp`, a `civil::DateTime` or a
/// `civil::Date` in UTC, which is the application timezone of the PHP app.
pub trait PhpDate {
  /// The value as a date and time in a zone.
  fn zoned(&self) -> ZonedDateTime;
}

impl PhpDate for ZonedDateTime {
  fn zoned(&self) -> ZonedDateTime {
    self.clone()
  }
}

impl PhpDate for Timestamp {
  fn zoned(&self) -> ZonedDateTime {
    self.to_zoned_datetime(TimeZone::UTC)
  }
}

impl PhpDate for DateTime {
  fn zoned(&self) -> ZonedDateTime {
    self.to_zoned_datetime(TimeZone::UTC).expect("UTC has every civil time")
  }
}

impl PhpDate for Date {
  fn zoned(&self) -> ZonedDateTime {
    DateTime::from(*self).zoned()
  }
}

const DAYS: [&str; 7] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS: [&str; 12] = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/// The offset as `+03:00`, or `+0300` without the colon.
fn offset_text(seconds: i32, colon: bool) -> String {
  let sign = if seconds < 0 { '-' } else { '+' };
  let minutes = seconds.unsigned_abs() / 60;

  format!("{sign}{:02}{}{:02}", minutes / 60, if colon { ":" } else { "" }, minutes % 60)
}

/// PHP `$date->format($format)`, and so `date($format, $timestamp)`: the format characters of PHP, a backslash
/// before a literal character, English names. `date_format(&post.created_at, "Y-m-d")`.
pub fn date_format(value: &impl PhpDate, format: &str) -> String {
  let date = value.zoned();
  let weekday = date.weekday();
  let day_name = DAYS[usize::from(weekday.to_monday_one_offset().unsigned_abs()) - 1];
  let month_name = MONTHS[usize::from(date.month().unsigned_abs()) - 1];
  let week = date.iso_week_date();
  let hour12 = if date.hour() % 12 == 0 { 12 } else { date.hour() % 12 };
  let offset = date.offset().seconds();
  let seconds = date.timestamp().as_second();
  let micros = date.subsec_nanosecond() / 1000;

  let mut out = String::new();
  let mut chars = format.chars();
  while let Some(c) = chars.next() {
    match c {
      '\\' => out.extend(chars.next()),
      'd' => out.push_str(&format!("{:02}", date.day())),
      'D' => out.push_str(&day_name[..3]),
      'j' => out.push_str(&date.day().to_string()),
      'l' => out.push_str(day_name),
      'N' => out.push_str(&weekday.to_monday_one_offset().to_string()),
      'S' => out.push_str(match (date.day() % 10, date.day() % 100) {
        (_, 11..=13) => "th",
        (1, _) => "st",
        (2, _) => "nd",
        (3, _) => "rd",
        _ => "th",
      }),
      'w' => out.push_str(&weekday.to_sunday_zero_offset().to_string()),
      'z' => out.push_str(&(date.day_of_year() - 1).to_string()),
      'W' => out.push_str(&format!("{:02}", week.week())),
      'F' => out.push_str(month_name),
      'm' => out.push_str(&format!("{:02}", date.month())),
      'M' => out.push_str(&month_name[..3]),
      'n' => out.push_str(&date.month().to_string()),
      't' => out.push_str(&date.days_in_month().to_string()),
      'L' => out.push(if date.in_leap_year() { '1' } else { '0' }),
      'o' => out.push_str(&week.year().to_string()),
      'Y' | 'x' => out.push_str(&format!("{}{:04}", if date.year() < 0 { "-" } else { "" }, date.year().unsigned_abs())),
      'X' => out.push_str(&format!("{}{:04}", if date.year() < 0 { '-' } else { '+' }, date.year().unsigned_abs())),
      'y' => out.push_str(&format!("{:02}", date.year().rem_euclid(100))),
      'a' => out.push_str(if date.hour() < 12 { "am" } else { "pm" }),
      'A' => out.push_str(if date.hour() < 12 { "AM" } else { "PM" }),
      // Swatch beats: thousandths of a day, counted from midnight at UTC+1.
      'B' => out.push_str(&format!("{:03}", (seconds.rem_euclid(86400) + 3600) * 10 / 864 % 1000)),
      'g' => out.push_str(&hour12.to_string()),
      'G' => out.push_str(&date.hour().to_string()),
      'h' => out.push_str(&format!("{hour12:02}")),
      'H' => out.push_str(&format!("{:02}", date.hour())),
      'i' => out.push_str(&format!("{:02}", date.minute())),
      's' => out.push_str(&format!("{:02}", date.second())),
      'u' => out.push_str(&format!("{micros:06}")),
      'v' => out.push_str(&format!("{:03}", micros / 1000)),
      'e' => match date.time_zone().iana_name() {
        Some(name) => out.push_str(name),
        None => out.push_str(&offset_text(offset, true)),
      },
      'I' => out.push(if date.time_zone().to_offset_info(date.timestamp()).dst().is_dst() {
        '1'
      } else {
        '0'
      }),
      'O' => out.push_str(&offset_text(offset, false)),
      'P' => out.push_str(&offset_text(offset, true)),
      'p' if offset == 0 => out.push('Z'),
      'p' => out.push_str(&offset_text(offset, true)),
      'T' => match date.time_zone().iana_name() {
        Some(_) => out.push_str(date.time_zone().to_offset_info(date.timestamp()).abbreviation()),
        None => out.push_str(&format!("GMT{}", offset_text(offset, false))),
      },
      'Z' => out.push_str(&offset.to_string()),
      'c' => out.push_str(&date_format(&date, "Y-m-d\\TH:i:sP")),
      'r' => out.push_str(&date_format(&date, "D, d M Y H:i:s O")),
      'U' => out.push_str(&seconds.to_string()),
      other => out.push(other),
    }
  }

  out
}

/// Carbon `->toIso8601String()`: `2026-12-01T10:20:30+00:00`. A `Timestamp` prints in UTC.
pub fn to_iso8601_string(value: &impl PhpDate) -> String {
  date_format(value, "Y-m-d\\TH:i:sP")
}

/// Carbon `->toAtomString()` and `->format(DATE_ATOM)`: the same text as `to_iso8601_string`.
pub fn to_atom_string(value: &impl PhpDate) -> String {
  to_iso8601_string(value)
}

/// Carbon `->toDateString()` and `->format('Y-m-d')`: `2026-12-01`.
pub fn to_date_string(value: &impl PhpDate) -> String {
  date_format(value, "Y-m-d")
}

/// Carbon `->toDateTimeString()`: `2026-12-01 10:20:30`.
pub fn to_date_time_string(value: &impl PhpDate) -> String {
  date_format(value, "Y-m-d H:i:s")
}

/// Carbon `->toJSON()`, which is what Eloquent prints for a date: UTC with six fraction digits and `Z`,
/// `2026-12-01T10:20:30.000000Z`.
pub fn to_json(value: &impl PhpDate) -> String {
  date_format(&value.zoned().with_time_zone(TimeZone::UTC), "Y-m-d\\TH:i:s.u\\Z")
}

#[cfg(test)]
mod tests {
  use serde_json::Value;

  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/date.json");

  fn arg(case: &Value, index: usize) -> &str {
    case["args"][index].as_str().expect("a string argument")
  }

  /// The instant of a golden case in the zone of the case: a name, or an offset such as `+05:30`.
  fn in_zone(case: &Value) -> ZonedDateTime {
    let instant: Timestamp = arg(case, 0).parse().expect("an instant");
    let zone = arg(case, 1);
    let zone = match zone.strip_prefix(['+', '-']) {
      Some(clock) => {
        let (hours, minutes) = clock.split_once(':').expect("an offset");
        let seconds = hours.parse::<i32>().expect("hours") * 3600 + minutes.parse::<i32>().expect("minutes") * 60;
        TimeZone::fixed(Offset::from_seconds(if zone.starts_with('-') { -seconds } else { seconds }).expect("an offset"))
      }
      None => TimeZone::get(zone).expect("a time zone"),
    };

    instant.to_zoned_datetime(zone)
  }

  #[test]
  fn every_golden_date_matches_carbon() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in &cases {
      let name = case["fn"].as_str().expect("a function name");
      let got = match name {
        "parse_date" | "parse_date_in" => {
          let parsed = if name == "parse_date" {
            parse_date_in(arg(case, 0), "UTC")
          } else {
            parse_date_in(arg(case, 0), arg(case, 1))
          };
          let parsed = parsed.unwrap_or_else(|error| panic!("{name} {}: {error}", case["args"]));
          if name == "parse_date" {
            let instant = parse_date(arg(case, 0)).expect("the same text parses again");
            assert_eq!(instant, parsed.timestamp());
          }
          serde_json::json!({
            "timestamp": parsed.timestamp().as_second(),
            "micro": parsed.subsec_nanosecond() / 1000,
            "local": to_iso8601_string(&parsed),
          })
        }
        "parse_date_error" => {
          assert!(parse_date(arg(case, 0)).is_err(), "{} must not parse", case["args"]);
          Value::Null
        }
        "parse_date_format" => {
          let parsed = parse_date_in(arg(case, 0), case["args"][1].as_str().unwrap_or("UTC")).expect("a date");
          Value::from(date_format(&parsed, arg(case, 2)))
        }
        "date_format" => Value::from(date_format(&in_zone(case), arg(case, 2))),
        "to_iso8601_string" => Value::from(to_iso8601_string(&in_zone(case))),
        "to_atom_string" => Value::from(to_atom_string(&in_zone(case))),
        "to_date_string" => Value::from(to_date_string(&in_zone(case))),
        "to_date_time_string" => Value::from(to_date_time_string(&in_zone(case))),
        "to_json" => Value::from(to_json(&in_zone(case))),
        "timestamp" => Value::from(in_zone(case).timestamp().as_second()),
        other => panic!("no helper for the golden function {other}"),
      };
      assert_eq!(got, case["out"], "{name} {}", case["args"]);
      checked += 1;
    }
    assert_eq!(checked, cases.len());
    assert!(checked > 1250, "the golden file lost cases: {checked}");
  }

  #[test]
  fn a_timestamp_and_a_civil_date_print_in_utc() {
    let instant: Timestamp = "2026-12-01T10:20:30.5Z".parse().expect("an instant");
    assert_eq!(date_format(&instant, "Y-m-d H:i:s"), "2026-12-01 10:20:30");
    assert_eq!(to_iso8601_string(&instant), "2026-12-01T10:20:30+00:00");
    assert_eq!(to_json(&instant), "2026-12-01T10:20:30.500000Z");

    let day: Date = "2026-01-31".parse().expect("a date");
    assert_eq!(date_format(&day, "d-m-Y"), "31-01-2026");
    assert_eq!(to_json(&day), "2026-01-31T00:00:00.000000Z");

    let clock: DateTime = "2026-02-01T09:30:00".parse().expect("a date and time");
    assert_eq!(to_date_time_string(&clock), "2026-02-01 09:30:00");
  }

  #[test]
  fn a_text_that_only_carbon_reads_is_an_error() {
    // Carbon gives the current time for an empty text and reads the others. A caller that can meet one handles it
    // before the call.
    for text in ["", "tomorrow", "1 December 2026", "20261201", "@1700000000", "2026-12-01T", "10:30"] {
      assert!(parse_date(text).is_err(), "{text:?} must not parse");
    }
  }
}
