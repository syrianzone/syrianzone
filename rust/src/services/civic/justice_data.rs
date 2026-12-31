//! Transitional justice (/justice): the former regime's people the Ministry of
//! Interior announced as detained, counted by rank, with the named individuals
//! and the regime's chain of command marked against that list.
//!
//! The content is `resources/data/justice.json`, which the web page imports
//! too. Photos are site paths in the file and absolute URLs here.
//!
//! PORT NOTE: the PHP class has no state and no test swaps it, so it is a module of free functions (DECISIONS.md).
//! The array shapes of the PHP docblock are the structs below, keys in the PHP order.

use std::collections::HashSet;

use serde::Serialize;
use serde_json::Value;

use crate::support::facts;
use crate::support::php;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct JusticeAll {
  pub meta: JusticeMeta,
  pub ranks: Vec<JusticeRank>,
  pub individuals: Vec<JusticeIndividual>,
  pub hierarchy: JusticeHierarchy,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct JusticeMeta {
  pub source: String,
  pub source_handle: String,
  pub source_url: String,
  pub as_of: String,
  pub total_detainees: i64,
  pub ranked_total: i64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct JusticeRank {
  pub name_ar: String,
  pub count: i64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct JusticeIndividual {
  pub name: String,
  pub role: String,
  pub photo_url: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct JusticeHierarchy {
  pub source: String,
  pub source_url: String,
  pub root: JusticeMember,
  pub groups: Vec<JusticeGroup>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct JusticeMember {
  pub name: String,
  pub role: Option<String>,
  pub photo_url: Option<String>,
  pub detained: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct JusticeGroup {
  pub title: String,
  pub members: Vec<JusticeMember>,
}

pub fn all() -> laravel::Result<JusticeAll> {
  let facts = facts::json("justice")?;
  // array_flip(array_column(.., 'name')): only the keys are read, so a set. `array_column` skips a row without the key.
  let detained: HashSet<String> = list(&facts["individuals"])?
    .iter()
    .filter_map(|p| p.get("name"))
    .map(php::value_to_string)
    .collect();

  let member = |m: &Value| -> JusticeMember {
    JusticeMember {
      name: php::value_to_string(&m["name"]),
      role: isset(&m["role"]).then(|| php::value_to_string(&m["role"])),
      photo_url: photo_url(photo(m).as_deref()),
      // PORT NOTE: `isset($detained[$m['name']])` with the name as an array key. A key that is not a string (a
      // number, null) compares here by its `(string)` text, which is the same match for every name of the file.
      detained: detained.contains(&php::value_to_string(&m["name"])),
    }
  };

  Ok(JusticeAll {
    meta: JusticeMeta {
      source: php::value_to_string(&facts["meta"]["source"]),
      source_handle: php::value_to_string(&facts["meta"]["sourceHandle"]),
      source_url: php::value_to_string(&facts["meta"]["sourceUrl"]),
      as_of: php::value_to_string(&facts["meta"]["asOf"]),
      total_detainees: php::value_to_int(&facts["meta"]["totalDetainees"]),
      ranked_total: php::value_to_int(&facts["meta"]["rankedTotal"]),
    },
    ranks: list(&facts["ranks"])?
      .iter()
      .map(|r| JusticeRank {
        name_ar: php::value_to_string(&r["ar"]),
        count: php::value_to_int(&r["count"]),
      })
      .collect(),
    individuals: list(&facts["individuals"])?
      .iter()
      .map(|p| JusticeIndividual {
        name: php::value_to_string(&p["name"]),
        role: php::value_to_string(&p["role"]),
        photo_url: photo_url(photo(p).as_deref()),
      })
      .collect(),
    hierarchy: JusticeHierarchy {
      source: php::value_to_string(&facts["hierarchy"]["source"]),
      source_url: php::value_to_string(&facts["hierarchy"]["sourceUrl"]),
      root: member(&facts["hierarchy"]["root"]),
      groups: list(&facts["hierarchy"]["groups"])?
        .iter()
        .map(|g| -> laravel::Result<JusticeGroup> {
          Ok(JusticeGroup {
            title: php::value_to_string(&g["title"]),
            members: list(&g["members"])?.iter().map(&member).collect(),
          })
        })
        .collect::<laravel::Result<Vec<JusticeGroup>>>()?,
    },
  })
}

// PORT NOTE: `laravel::url::to` panics outside an application context (http/routing/url.rs:78), as in
// `SiteSetting::normalize_icon_url`. Inside one and outside a request (a console command) it starts with `APP_URL`,
// as PHP `url()` did.
fn photo_url(path: Option<&str>) -> Option<String> {
  match path {
    None | Some("") => None,
    Some(path) => Some(laravel::url::to(path)),
  }
}

/// PHP `$m['photo'] ?? null`, passed to a `?string` parameter: a missing key and a null are null, and a scalar is
/// its `(string)` text.
fn photo(m: &Value) -> Option<String> {
  isset(&m["photo"]).then(|| php::value_to_string(&m["photo"]))
}

/// PHP `isset($m['key'])` for `&m["key"]`: indexing a `Value` gives null for a missing key.
fn isset(value: &Value) -> bool {
  !value.is_null()
}

// PORT NOTE: `array_map` and `array_column` raised a TypeError (a 500) for a value that is not an array. A JSON object
// is an error here too, where PHP mapped it and kept its keys: every list of justice.json is a JSON list.
fn list(value: &Value) -> laravel::Result<&Vec<Value>> {
  value
    .as_array()
    .ok_or_else(|| laravel::Error::msg("array_map(): Argument #2 ($array) must be of type array"))
}

// PORT STATUS
//   source:     app/Services/Civic/JusticeData.php (74 lines)
//   confidence: high
//   todos:      0
//   notes:      a stateless class, so a module: justice_data::all() is sync and returns laravel::Result<JusticeAll> (facts::json can fail), a Serialize struct with the PHP keys in order for Envelope::make; casts are php::value_to_string and php::value_to_int on the &'static Value of facts::json; the detained lookup is a HashSet of names; a list that is not a JSON array is an Err (PORT NOTE); the `member` closure is borrowed with .map(&member) for the groups; not from verified.md: laravel::url::to(path) (core.md, compiled in models/site_setting.rs, green), laravel::Error::msg (used in models/compass_figure.rs); url::to panics outside an application context, and uses APP_URL inside one without a request.
//   review:     1 fixed, 0 rejected
