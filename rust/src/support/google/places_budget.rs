//! The site-wide ceiling on paid Google Places calls.
//!
//! The endpoints that reach Google are open to guests and throttled per IP
//! only, so without a shared ceiling a handful of addresses could spend the
//! whole quota. Every caller asks `allow()` right before its request and skips
//! the request when the answer is no.
//!
//! PORT NOTE: a module of free functions (DECISIONS, Structure and names). PHP injected the class into PoiSearch and
//! PlaceGeocoder, and it has no state.

use laravel::cache;
use laravel::prelude::*;

use crate::config::services::Services;
use crate::support::php;

/// Counts one call against this minute and today, and says whether it may
/// go out. A refused call is not counted against the day.
pub async fn allow() -> laravel::Result<bool> {
  let now = laravel::now();

  let (budget_per_minute, budget_per_day) = {
    let config = laravel::config();
    let services = config.section::<Services>();

    (services.google_places_budget_per_minute, services.google_places_budget_per_day)
  };

  Ok(
    take(&format!("minute:{}", php::date_format(&now, "YmdHi")), 120, budget_per_minute).await?
      && take(&format!("day:{}", php::date_format(&now, "Ymd")), 2 * 86400, budget_per_day).await?,
  )
}

async fn take(window: &str, ttl: i64, limit: i64) -> laravel::Result<bool> {
  if limit <= 0 {
    return Ok(false);
  }

  let key = format!("google-places:budget:{window}");

  // add() then increment() is atomic on every cache store: two requests
  // can never both read the same count.
  cache::add(&key, 0, ttl.seconds()).await?;
  let used = cache::increment(&key, 1).await?;

  // A store that cannot count fails closed: the quota is paid.
  // PORT NOTE: `increment` gives `None` where PHP gave `false` (the `discard` store, a key that expired between the
  // two calls). A stored value that is not an integer is an `Err` here; PHP answered false on some stores.
  Ok(used.is_some_and(|used| used <= limit))
}

// PORT STATUS
//   source:     app/Support/Google/PlacesBudget.php (45 lines)
//   confidence: high
//   todos:      0
//   notes:      allow() is async and returns laravel::Result<bool>; cache::add then cache::increment as in PHP (verified.md 14.2), None from increment answers false; a cache error is an Err where PHP threw, so the PoiSearch and PlaceGeocoder ports decide what an Err does; Services budgets are i64; the test of the budget sets GOOGLE_PLACES_BUDGET_PER_MINUTE and _PER_DAY with with_envs
//   review:     3 fixed, 0 rejected
