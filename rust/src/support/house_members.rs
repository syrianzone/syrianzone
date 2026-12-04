//! Cached loader for the 2026 Syrian People's Assembly roster snapshot
//! (`database/seeders/data/house_members_2026.csv`).
//!
//! Memoised once per process like `Facts`, so member detail pages, preview
//! resolvers and the sitemap share one canonical source of truth.
//!
//! PORT NOTE: PHP rebuilt the memo each request under FPM. Rust keeps it for the process, so a changed CSV file is
//! seen only after a restart. Every reader returns `laravel::Result`, because `all` can fail where PHP threw.

use std::collections::HashMap;
use std::sync::{LazyLock, OnceLock};

use regex::Regex;
use serde::Serialize;

use crate::support::facts;
use crate::support::php;

pub const OMRAN_SOURCE_URL: &str = "https://omrandirasat.org/maps/%D9%85%D8%AE%D8%B7%D8%B7-%D8%AA%D9%81%D8%A7%D8%B9%D9%84%D9%8A-%D9%85%D8%AC%D9%84%D8%B3-%D8%A7%D9%84%D8%B4%D8%B9%D8%A8-%D8%A7%D9%84%D8%B3%D9%88%D8%B1%D9%8A-2026/";

/// PORT NOTE: the PHP statics `$rows` and `$byNumber`, set together at the end of `all`.
struct Roster {
  rows: Vec<HouseMember>,
  by_number: HashMap<String, HouseMember>,
}

static ROSTER: OnceLock<Roster> = OnceLock::new();

static MEMBER_NUMBER: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^[0-9]+$/"));

/// PORT NOTE: the PHP array shape of one roster row, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct HouseMember {
  pub name_ar: String,
  pub governorate_ar: String,
  pub governorate_display_ar: String,
  pub governorate_id: Option<String>,
  pub district: String,
  pub town: String,
  pub gender: String,
  pub birth_year: String,
  pub age: String,
  pub selection_method: String,
  pub category: String,
  pub status: String,
  pub member_number: String,
  pub management_position: String,
  pub facebook_url: String,
  pub twitter_url: String,
  pub source_url: String,
}

/// PORT NOTE: the PHP array shape of one `same_governorate` row.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct HouseMemberPeer {
  pub member_number: String,
  pub name_ar: String,
  pub district: String,
  pub management_position: String,
  pub selection_method: String,
}

pub fn all() -> laravel::Result<&'static [HouseMember]> {
  Ok(&roster()?.rows)
}

/// PORT NOTE: the body of PHP `all()`. It is apart because `find` reads `$byNumber`, which `all()` cannot return.
///
/// PERF(port): a blocking `std::fs::read` on the first call, and the whole file in memory, where PHP read line by
/// line with `fgetcsv`.
fn roster() -> laravel::Result<&'static Roster> {
  if let Some(roster) = ROSTER.get() {
    return Ok(roster);
  }

  let path = laravel::config()
    .app
    .base_path
    .join("database")
    .join("seeders/data/house_members_2026.csv");
  let Ok(bytes) = std::fs::read(&path) else {
    return Err(laravel::Error::msg(format!("Missing house members snapshot: {}", path.display())));
  };

  // PORT NOTE: PHP read bytes. A byte sequence that is not UTF-8 becomes U+FFFD here. The checked-in file is UTF-8.
  let text = String::from_utf8_lossy(&bytes);
  let mut lines = php::csv_rows(&text).into_iter();

  // PORT NOTE: `fgetcsv` gives `[null]` for an empty first line and `csv_rows` gives `[""]`. Neither is `[]`, so
  // only an empty file is malformed, in both.
  let header = lines.next().unwrap_or_default();
  if header.is_empty() {
    return Err(laravel::Error::msg(format!("Malformed house members CSV header: {}", path.display())));
  }

  let mut rows = Vec::new();
  let mut by_number = HashMap::new();
  for line in lines {
    if line.len() < header.len() {
      continue;
    }
    // PHP `array_combine($header, array_slice($line, 0, count($header)))`, then `$raw[$key] ?? ''`: the last
    // column with that name wins, and a name that the header does not have is ''.
    let raw = |key: &str| header.iter().rposition(|name| name == key).map_or("", |at| line[at].as_str());
    let member_number = php::trim(raw("member_number")).to_owned();
    if member_number.is_empty() {
      continue;
    }

    let gov_raw = php::trim(raw("governorate_ar")).to_owned();
    let gov = if gov_raw.is_empty() {
      None
    } else {
      facts::governorate_by_any_name(&gov_raw)?
    };

    let status = php::trim(raw("status"));
    let record = HouseMember {
      name_ar: php::trim(raw("name_ar")).to_owned(),
      governorate_ar: gov_raw.clone(),
      governorate_display_ar: match gov {
        Some(gov) => php::value_to_string(&gov["name_ar"]),
        None => gov_raw,
      },
      governorate_id: gov.map(|gov| php::value_to_string(&gov["id"])),
      district: php::trim(raw("district")).to_owned(),
      town: php::trim(raw("town")).to_owned(),
      gender: php::trim(raw("gender")).to_owned(),
      birth_year: php::trim(raw("birth_year")).to_owned(),
      age: php::trim(raw("age")).to_owned(),
      selection_method: php::trim(raw("selection_method")).to_owned(),
      category: php::trim(raw("category")).to_owned(),
      status: if php::truthy_str(status) {
        status.to_owned()
      } else {
        "active".to_owned()
      },
      member_number: member_number.clone(),
      management_position: php::trim(raw("management_position")).to_owned(),
      facebook_url: php::trim(raw("facebook_url")).to_owned(),
      twitter_url: php::trim(raw("twitter_url")).to_owned(),
      source_url: php::trim(raw("source_url")).to_owned(),
    };

    rows.push(record.clone());
    by_number.insert(member_number, record);
  }

  Ok(ROSTER.get_or_init(|| Roster { rows, by_number }))
}

pub fn find(member_number: &str) -> laravel::Result<Option<&'static HouseMember>> {
  if !MEMBER_NUMBER.is_match(member_number) {
    return Ok(None);
  }

  // PORT NOTE: PHP made the key "7" the integer 7 and kept "07" a string, and a lookup did the same, so the map of
  // strings finds the same rows.
  Ok(roster()?.by_number.get(member_number))
}

/// Other members representing the same governorate, ordered by Arabic name.
pub fn same_governorate(member_number: &str, governorate_ar: &str) -> laravel::Result<Vec<HouseMemberPeer>> {
  let mut peers = Vec::new();
  for row in all()? {
    if row.member_number == member_number {
      continue;
    }
    if row.governorate_ar != governorate_ar {
      continue;
    }
    peers.push(HouseMemberPeer {
      member_number: row.member_number.clone(),
      name_ar: row.name_ar.clone(),
      district: row.district.clone(),
      management_position: row.management_position.clone(),
      selection_method: row.selection_method.clone(),
    });
  }

  peers.sort_by(|a, b| a.name_ar.cmp(&b.name_ar));

  Ok(peers)
}

pub fn source_url() -> &'static str {
  OMRAN_SOURCE_URL
}

// PORT STATUS
//   source:     app/Support/HouseMembers.php (179 lines)
//   confidence: medium
//   todos:      0
//   notes:      a row is the Serialize struct HouseMember (not a Value); all returns laravel::Result<&'static [HouseMember]>, find Option<&'static HouseMember>, same_governorate Vec<HouseMemberPeer>; the CSV is read through the link rust/database/seeders/data (a symlink in git, not in the list of DECISIONS.md line 102; a release image must follow it) from config.app.base_path, so the first call must be inside the application; the roster memo lives for the process; the raw closure has no return annotation on purpose (it borrows line and header, not key)
//   review:     0 fixed, 1 rejected
