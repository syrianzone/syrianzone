//! PORT NOTE: `GuideLevelService` has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure). The PHP shape `array{points: int, level: int}` is the struct `GuideLevel`.

use indexmap::IndexMap;
use laravel::cache;
use laravel::db::{self, col};
use laravel::prelude::*;
use serde::{Deserialize, Serialize};

use crate::models::place::Place;

// level => points required; level = highest key whose value <= points
pub const LEVELS: [(i64, i64); 10] = [
  (1, 0),
  (2, 15),
  (3, 75),
  (4, 250),
  (5, 500),
  (6, 1500),
  (7, 5000),
  (8, 15000),
  (9, 50000),
  (10, 100000),
];

pub const POINTS_PLACE: i64 = 15;
pub const POINTS_PHOTO: i64 = 5;
pub const POINTS_DESCRIPTION: i64 = 5; // description >= DESCRIPTION_MIN chars
pub const DESCRIPTION_MIN: usize = 200;
// saves are 1 point each (saves_count is added verbatim)

/// `array{points: int, level: int}`. It is cached by `for_user`, so it derives `Deserialize` too.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GuideLevel {
  pub points: i64,
  pub level: i64,
}

/// Keyed by user id; ids with no approved places are omitted.
pub async fn for_users(user_ids: &[i64]) -> laravel::Result<IndexMap<i64, GuideLevel>> {
  if user_ids.is_empty() {
    return Ok(IndexMap::new());
  }
  // description rides along so the 200-char bonus is counted in Rust (chars().count(), PHP mb_strlen),
  // which sidesteps the sqlite/mysql LENGTH-vs-CHAR_LENGTH split
  // PERF(port): get(['id', 'user_id', 'saves_count', 'description']) loads whole rows: a model query has no column list.
  let places = Place::query()
    .filter(Place::status.eq("approved"))
    .filter(Place::user_id.is_in(user_ids.iter().copied()))
    .get()
    .await?;
  let place_ids: Vec<i64> = places.iter().map(|p| p.id).collect();
  // TODO(port): UNVERIFIED (verified.md 18 lists group_by as not probed): the select tuple with
  // col("*").count().alias("c") (db/builder/expr.rs:1092, 1138), group_by (db/builder.rs:517) and get::<(i64, i64)>()
  // on the table builder, the form of queries.md section 3 for `selectRaw(..)->groupBy(..)->pluck('c', 'k')`.
  let photo_counts: IndexMap<i64, i64> = db::table("place_photos")
    .filter(col("place_id").is_in(&place_ids))
    .select(("place_id", col("*").count().alias("c")))
    .group_by(["place_id"])
    .get::<(i64, i64)>()
    .await?
    .into_iter()
    .collect();

  let mut out: IndexMap<i64, i64> = IndexMap::new();
  for p in &places {
    let points = POINTS_PLACE
      + POINTS_PHOTO * photo_counts.get(&p.id).copied().unwrap_or(0)
      + (if p.description.chars().count() >= DESCRIPTION_MIN {
        POINTS_DESCRIPTION
      } else {
        0
      })
      + p.saves_count;
    *out.entry(p.user_id).or_insert(0) += points;
  }

  Ok(
    out
      .into_iter()
      .map(|(user_id, points)| {
        (
          user_id,
          GuideLevel {
            points,
            level: level_for(points),
          },
        )
      })
      .collect(),
  )
}

// 5-minute staleness accepted, same contract as places:guides:* (no forget hooks)
pub async fn for_user(user_id: i64) -> laravel::Result<GuideLevel> {
  cache::remember(&format!("places:guide-points:{user_id}"), 300.seconds(), async || {
    for_users(&[user_id])
      .await
      .map(|users| users.get(&user_id).copied().unwrap_or(GuideLevel { points: 0, level: 1 }))
  })
  .await
}

pub fn level_for(points: i64) -> i64 {
  let mut level = 1;
  for (l, required) in LEVELS {
    if points >= required {
      level = l;
    }
  }
  level
}

// PORT STATUS
//   source:     app/Services/GuideLevelService.php (65 lines)
//   confidence: high
//   todos:      1
//   notes:      module of free fns: for_users(&[i64]) -> Result<IndexMap<i64, GuideLevel>> (async, insertion order of PHP $out), for_user(i64) -> Result<GuideLevel> (async, cache::remember 300 s, key places:guide-points:{id}), level_for(i64) -> i64 (sync); GuideLevel { points, level } is the PHP array shape and derives Serialize + Deserialize for the cache; LEVELS is [(level, points); 10] in the PHP key order (PlacesDiscoveryTest compares it); places load as whole Place models (PERF); the cache::remember closure returns the Result of for_users through .map, with no `?`, as verified.md 14.2; Place::user_id.is_in takes an iterator of i64, the IntoIterator blanket that verified.md 11.5 `is_in([a, b])` uses (model/column.rs:623, 677); not from verified.md: the group_by count query (the TODO).
//   review:     3 fixed, 0 rejected
