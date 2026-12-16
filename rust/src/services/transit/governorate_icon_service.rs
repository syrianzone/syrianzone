//! Governorate outline icons for the public transit API.
//!
//! The outlines are authored as individual SVG files under
//! resources/js/Pages/Transit/_data/governorates/, and the landing CityCard
//! imports them for the browser via import.meta.glob. The API needs the same
//! shapes, so instead of a second hand-maintained copy they are reduced once to
//! `{viewBox, path}` in resources/data/governorate-icons.json, enough for a
//! client to draw the icon with fill=currentColor, and read from the shared fact
//! store here, so no PHP code reads the frontend tree.
//! tests/Feature/GovernorateIconFactsTest.php fails when the two copies drift.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};

use laravel::container::singleton;
use serde_json::Value;

use crate::support::facts;
use crate::support::php;

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a non-static property (DECISIONS.md, Structure).
/// PHP built one object for each resolution, so its memo lived for one request. This one lives for the process. The
/// facts it holds are static, so the answers are the same.
#[derive(Debug, Default)]
pub struct GovernorateIconService {
  resolved: Mutex<HashMap<String, Option<&'static Value>>>,
}

// TODO(port): a `#[singleton]` function without arguments is not in verified.md. The framework's own test has the
// form (laravel-rust-0.1.3/tests/container_discovery.rs:57) for a unit struct, as safe_remote_image_fetcher.rs uses
// it. A singleton that holds a `Mutex` was not compiled either (docs/container.md names a `Mutex` for shared state).
#[singleton]
async fn governorate_icon_service() -> laravel::Result<GovernorateIconService> {
  Ok(GovernorateIconService::default())
}

impl GovernorateIconService {
  /// `None` when no outline exists for the id. The value has `viewBox` and `path`.
  pub fn for_city(&self, city_id: &str) -> laravel::Result<Option<&'static Value>> {
    if let Some(resolved) = self.resolved.lock().unwrap_or_else(PoisonError::into_inner).get(city_id) {
      return Ok(*resolved);
    }

    // City ids, the spellings the importer and admin UI use, and the outline
    // key all come from the shared governorate table; CityCard.tsx resolves
    // the browser side of the same mapping from it.
    let row = facts::governorate_by_any_name(city_id)?;
    let file = match row.and_then(|row| row.get("transit_svg")).filter(|transit_svg| !transit_svg.is_null()) {
      Some(transit_svg) => php::value_to_string(transit_svg),
      None => city_id.to_owned(),
    };

    let icon = facts::governorate_icon(&file)?;
    self
      .resolved
      .lock()
      .unwrap_or_else(PoisonError::into_inner)
      .insert(city_id.to_owned(), icon);

    Ok(icon)
  }
}

// PORT STATUS
//   source:     app/Services/Transit/GovernorateIconService.php (41 lines)
//   confidence: medium
//   todos:      1
//   notes:      #[singleton] struct taken as Inject<GovernorateIconService>; for_city is sync and returns laravel::Result<Option<&'static Value>> (the facts row with viewBox and path); the memo is a std Mutex that is never held across an await and lives for the process (the facts are &'static, loaded once); the zero-argument #[singleton] fn is from the framework test, not verified.md, and the Mutex-holding singleton was never compiled
//   review:     1 fixed, 2 rejected
