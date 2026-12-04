//! The fourteen Syrian governorates, keyed by the slugs the weather and prayer endpoints use.
//!
//! The table itself lives in `resources/data/governorates.json` (see `resources/data/README.md`); this module is the
//! server-facing projection used by the promise forms, the importer and the editor. The browser reads the same file
//! through `Domain/geography/governorates.ts`.
//!
//! PORT NOTE: every function returns `laravel::Result`, because `facts::governorates` can fail where PHP threw.
//!
//! PORT NOTE: PHP raised an `ErrorException` for a row without `id`, `name_ar` or `option_order`. Indexing a `Value`
//! gives `null` there, which `php::value_to_int` reads as 0 and `php::value_to_string` as `""`, so such a row sorts
//! first and enters `labels` under `""` or with an empty label, and `from_arabic` gives `Some("")`. All 14 rows of
//! governorates.json have the three keys, so this path is a broken deploy in both languages (the same note as
//! `facts.rs`).

use indexmap::IndexMap;
use serde::Serialize;

use crate::support::facts;
use crate::support::php;

/// PORT NOTE: the PHP `array{id: string, label: string}` of one item of `options`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct GovernorateOption {
  pub id: String,
  pub label: String,
}

pub fn slugs() -> laravel::Result<Vec<String>> {
  Ok(labels()?.into_keys().collect())
}

pub fn label(slug: &str) -> laravel::Result<Option<String>> {
  Ok(labels()?.get(slug).cloned())
}

/// Resolve an Arabic name (as typed by a person or found in research data) to its slug, together with every other
/// spelling the shared table accepts.
pub fn from_arabic(name: &str) -> laravel::Result<Option<String>> {
  let row = facts::governorate_by_any_name(name)?;

  Ok(row.map(|row| php::value_to_string(&row["id"])))
}

pub fn options() -> laravel::Result<Vec<GovernorateOption>> {
  let mut out = Vec::new();
  for (slug, label) in labels()? {
    out.push(GovernorateOption { id: slug, label });
  }

  Ok(out)
}

/// slug => Arabic label, in the option order the forms have always shown.
fn labels() -> laravel::Result<IndexMap<String, String>> {
  let mut rows = facts::governorates()?;
  // PORT NOTE: PHP `usort` with `<=>` on the raw `option_order`. The key here is `(int) option_order`, which orders
  // the same only for integers (a 1.5 would tie with 1): governorates.json holds the integers 1 to 14, and Facts.php
  // documents `option_order: int`. `sort_by_key` is stable, as `usort` is in PHP 8, and the `sort_by` form fails
  // clippy (`unnecessary_sort_by`).
  rows.sort_by_key(|row| php::value_to_int(&row["option_order"]));

  let mut out = IndexMap::new();
  for row in rows {
    out.insert(php::value_to_string(&row["id"]), php::value_to_string(&row["name_ar"]));
  }

  Ok(out)
}

// PORT STATUS
//   source:     app/Support/Governorates.php (70 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of sync free functions over facts::governorates and facts::governorate_by_any_name, each returns laravel::Result; slugs Vec<String> (for Rule::one_of and array_intersect callers), label and from_arabic Option<String>, options Vec<GovernorateOption> (Serialize struct id, label); labels is private and rebuilt on each call, as in PHP; a row without id, name_ar or option_order reads as "" or 0 where PHP threw, and the sort key is (int) option_order (both PORT NOTEs, same output on the checked-in file); no Laravel Rust API is used
//   review:     2 fixed, 0 rejected
