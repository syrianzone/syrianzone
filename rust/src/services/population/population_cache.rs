//! The cache entries of the population atlas.
//!
//! The two reports are derived from the same rows and are invalidated by the same
//! write (`UpdateSyriaClimate`), so they are written and forgotten as one thing:
//! the command must not re-spell the keys.

use laravel::cache;

/// The atlas master dataset (`/api/v1/population/...`).
pub const MASTER: &str = "population_master";

/// The environmental report layered on the same rows.
pub const ENVIRONMENT: &str = "population_env_report";

pub async fn forget() -> laravel::Result<()> {
  cache::forget(MASTER).await?;
  cache::forget(ENVIRONMENT).await?;

  Ok(())
}

// PORT STATUS
//   source:     app/Services/Population/PopulationCache.php (27 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of free items (no state): the consts MASTER and ENVIRONMENT are &str, forget() is async and returns laravel::Result<()>; cache::forget is verified.md 14.2
//   review:     0 fixed, 0 rejected
