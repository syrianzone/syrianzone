//! The public guides leaderboard: the top 20 contributors of approved places,
//! ranked by one metric. Banned and deleted accounts never appear.

use laravel::cache;
use laravel::container::singleton;
use laravel::db::{self, col};
use laravel::prelude::*;
use serde::{Deserialize, Serialize};

use crate::services::guide_level_service;

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (DECISIONS.md, Structure).
/// It is `GuideLevelService`, which has no constructor and no property and so is a module of free functions: the
/// struct holds nothing.
#[singleton]
#[derive(Debug)]
pub struct GuideLeaderboard;

/// One row of `top`. PHP `array{rank, user_id, name, avatar_url, approved_count, saves_total, recent_count, points,
/// level}`.
#[derive(Clone, Debug, Serialize)]
pub struct RankedGuide {
  pub rank: i64,
  pub user_id: i64,
  pub name: String,
  pub avatar_url: Option<String>,
  pub approved_count: i64,
  pub saves_total: i64,
  pub recent_count: i64,
  pub points: i64,
  pub level: i64,
}

/// One row of `rank`, the value that the cache holds.
#[derive(Clone, Debug, Serialize, Deserialize)]
struct GuideRow {
  user_id: i64,
  name: String,
  avatar_url: Option<String>,
  approved_count: i64,
  saves_total: i64,
  recent_count: i64,
  points: i64,
  level: i64,
}

#[derive(db::FromRow)]
struct GroupedRow {
  user_id: i64,
  name: String,
  avatar_url: Option<String>,
  approved_count: i64,
  saves_total: i64,
  recent_count: i64,
}

impl GuideLeaderboard {
  pub const SORTS: [&'static str; 4] = ["points", "submissions", "saves", "recent"];

  /// The top 20 guides for one sort, ranked from 1. Cached for five minutes;
  /// moderation and saves do not flush it, by design.
  pub async fn top(&self, sort: &str) -> laravel::Result<Vec<RankedGuide>> {
    let rows: Vec<GuideRow> = cache::remember(&Self::cache_key(sort), 300.seconds(), async || self.rank(sort).await).await?;

    let mut ranked = Vec::new();
    for (i, row) in rows.into_iter().enumerate() {
      ranked.push(RankedGuide {
        rank: i as i64 + 1,
        user_id: row.user_id,
        name: row.name,
        avatar_url: row.avatar_url,
        approved_count: row.approved_count,
        saves_total: row.saves_total,
        recent_count: row.recent_count,
        points: row.points,
        level: row.level,
      });
    }

    Ok(ranked)
  }

  /// Drops every sort's cached board, for a caller that rewrote places in
  /// bulk (the staging seeder) and cannot wait out the five minutes.
  pub async fn forget() -> laravel::Result<()> {
    for sort in Self::SORTS {
      cache::forget(&Self::cache_key(sort)).await?;
    }

    Ok(())
  }

  fn cache_key(sort: &str) -> String {
    format!("places:guides:v2:{sort}")
  }

  async fn rank(&self, sort: &str) -> laravel::Result<Vec<GuideRow>> {
    // No SQL limit: the points ranking needs every contributor's points
    // first. Fine at community scale (one grouped row per contributor);
    // revisit past ~10k contributors.
    // PORT NOTE: `Place::where(..)->join(..)->selectRaw(..)` is a `db::table` read, because a model query returns
    // only the model's own columns (queries.md section 9, gotcha 4).
    // TODO(port): not from verified.md: one raw select item that holds the whole PHP column list and a capture
    // (queries.md section 3), `group_by` (verified.md 18 lists it as not probed), and `sum(case ..)` into an `i64`.
    let since = laravel::now().minus(30.days()).timestamp();
    let grouped = db::table("places")
      .filter(col("places.status").eq("approved"))
      .join("users", col("users.id").eq(col("places.user_id")))
      .filter(col("users.deleted_at").is_null())
      .filter(col("users.is_banned").eq(false))
      .select([db::raw!(
        "places.user_id, users.name, users.avatar_url, count(*) as approved_count, \
         coalesce(sum(places.saves_count), 0) as saves_total, \
         sum(case when places.approved_at >= {since} then 1 else 0 end) as recent_count"
      )])
      .group_by(["places.user_id", "users.name", "users.avatar_url"])
      .get::<GroupedRow>()
      .await?;

    let mut user_ids = Vec::new();
    for r in &grouped {
      user_ids.push(r.user_id);
    }
    let points_by_user = guide_level_service::for_users(&user_ids).await?;

    let mut rows = Vec::new();
    for r in grouped {
      let user_id = r.user_id;
      let (points, level) = match points_by_user.get(&user_id) {
        Some(entry) => (entry.points, entry.level),
        None => (0, 1),
      };
      rows.push(GuideRow {
        user_id,
        name: r.name,
        avatar_url: r.avatar_url,
        approved_count: r.approved_count,
        saves_total: r.saves_total,
        recent_count: r.recent_count,
        points,
        level,
      });
    }

    // PORT NOTE: PHP reads the metric from a map and fails on a sort that is not in it (an undefined key is an
    // ErrorException in Laravel, a 500). The error here answers the same 500.
    let metric: fn(&GuideRow) -> i64 = match sort {
      "points" => |row| row.points,
      "submissions" => |row| row.approved_count,
      "saves" => |row| row.saves_total,
      "recent" => |row| row.recent_count,
      _ => return Err(laravel::Error::msg(format!("Undefined array key \"{sort}\""))),
    };
    rows.sort_by(|a, b| (metric(b), b.points, a.user_id).cmp(&(metric(a), a.points, b.user_id)));

    Ok(rows.into_iter().take(20).collect())
  }
}

// PORT STATUS
//   source:     app/Services/Places/GuideLeaderboard.php (104 lines)
//   confidence: medium
//   todos:      1
//   notes:      #[singleton] unit struct, taken as Inject<GuideLeaderboard> or laravel::resolve::<GuideLeaderboard>(); top(&self, &str) is async and returns laravel::Result<Vec<RankedGuide>> (a Serialize struct in the PHP key order), forget() is an async associated fn that returns laravel::Result<()>, SORTS is an associated [&str; 4] for Rule::one_of; the cache holds Vec<GuideRow>, a plain struct without serialize_with; calls the real guide_level_service::for_users(&[i64]) -> laravel::Result<IndexMap<i64, GuideLevel>>, where GuideLevel has the i64 fields points and level; the grouped read is db::table with one raw select item and a {since} capture, group_by, and a FromRow struct by the SQL aliases; not from verified.md: that select item, group_by, sum(case ..) into i64, laravel::now().minus(30.days()).timestamp() (Dates in the prelude, core time/dates.rs:96), cache::remember with a &String key and a closure that borrows self and sort, laravel::Error::msg with a String, a match of non-capturing closures coerced to a fn pointer
//   review:     2 fixed, 0 rejected
