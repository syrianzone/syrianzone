//! The fake news game's anonymous counters: how often each claim was answered
//! true or false, and how many rounds ended on each score.
//!
//! PORT NOTE: the class has no constructor parameter and no property, so it is a module of free functions
//! (DECISIONS.md, Structure). `$this->stats->snapshot()` is `fake_news_stats::snapshot().await?`.

use indexmap::IndexMap;
use laravel::db::{self, col, values};
use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::support::facts;
use crate::support::php;

pub const ROUND_SIZE: i64 = 12;

#[derive(db::FromRow)]
struct ClaimRow {
  claim_id: String,
  true_count: i64,
  false_count: i64,
}

#[derive(db::FromRow)]
struct ScoreRow {
  score: i64,
  runs_count: i64,
}

/// `claims` is keyed by claim id and `scores` by score (`"0"` to `"12"`);
/// both are JSON objects. `average_score` is a float or null.
///
/// PORT NOTE: the PHP array shape `array{claims, scores, total_runs, average_score}`, in its key order.
#[derive(Serialize)]
pub struct Snapshot {
  pub claims: Map<String, Value>,
  pub scores: Map<String, Value>,
  pub total_runs: i64,
  pub average_score: Value,
}

pub fn claim_ids() -> laravel::Result<Vec<String>> {
  let claims = facts::json("fake-news-claims")?;

  // `array_values(array_map(..))`: the claims of a list, or the values of a map, in order.
  let claims: Vec<&Value> = match claims {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  };

  Ok(claims.into_iter().map(|claim| php::value_to_string(&claim["id"])).collect())
}

/// Counts one answer to a claim; `column` is `true_count` or `false_count`.
pub async fn record_answer(claim_id: &str, column: &str) -> laravel::Result<()> {
  db::transaction(async |_| {
    db::table("fake_news_claim_stats")
      .insert_or_ignore(values! { claim_id: claim_id, true_count: 0, false_count: 0 })
      .await?;

    db::table("fake_news_claim_stats")
      .filter(col("claim_id").eq(claim_id))
      .increment(column, 1)
      .await?;

    Ok(())
  })
  .await
}

/// Counts one finished round with this score.
pub async fn record_result(score: i64) -> laravel::Result<()> {
  db::transaction(async |_| {
    db::table("fake_news_score_stats")
      .insert_or_ignore(values! { score: score, runs_count: 0 })
      .await?;

    db::table("fake_news_score_stats")
      .filter(col("score").eq(score))
      .increment("runs_count", 1)
      .await?;

    Ok(())
  })
  .await
}

pub async fn snapshot() -> laravel::Result<Snapshot> {
  let claim_ids = claim_ids()?;
  let max_score = ROUND_SIZE;

  // get(['claim_id', ..]) that is only read: a table row struct (DECISIONS.md, Database). keyBy: an IndexMap.
  let claim_rows: IndexMap<String, ClaimRow> = db::table("fake_news_claim_stats")
    .select(["claim_id", "true_count", "false_count"])
    .get::<ClaimRow>()
    .await?
    .into_iter()
    .map(|row| (row.claim_id.clone(), row))
    .collect();

  let mut claims = Map::new();
  for claim_id in claim_ids {
    let row = claim_rows.get(&claim_id);
    claims.insert(
      claim_id,
      json!({
        "true": row.map_or(0, |row| row.true_count),
        "false": row.map_or(0, |row| row.false_count),
      }),
    );
  }

  let score_rows: IndexMap<i64, ScoreRow> = db::table("fake_news_score_stats")
    .select(["score", "runs_count"])
    .get::<ScoreRow>()
    .await?
    .into_iter()
    .map(|row| (row.score, row))
    .collect();

  let mut scores = Map::new();
  let mut total_runs: i64 = 0;
  let mut weighted_sum: i64 = 0;

  for score in 0..=max_score {
    let runs = score_rows.get(&score).map_or(0, |row| row.runs_count);
    scores.insert(score.to_string(), json!(runs));
    total_runs += runs;
    weighted_sum += score * runs;
  }

  // PORT NOTE: `JsonMap::of` forced `{}` on a PHP array that was empty or a list. A `Map` always prints an object
  // (foundation.md section 3), so the wrapper goes away.
  Ok(Snapshot {
    claims,
    // keyed "0".."12": PHP would send a list without the wrapper
    scores,
    total_runs,
    // A computed float goes out through `php::num`, so an average of 6.0 prints 6, as PHP printed it.
    average_score: if total_runs > 0 {
      php::num(php::round(weighted_sum as f64 / total_runs as f64, 2))
    } else {
      Value::Null
    },
  })
}

// PORT STATUS
//   source:     app/Services/FakeNews/FakeNewsStats.php (115 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free functions (the queries.md section 10 worked example, completed): claim_ids() is sync over facts::json (&'static Value); snapshot() returns the Serialize struct Snapshot (claims, scores, total_runs, average_score) for Envelope::make and the Inertia prop; ROUND_SIZE is i64; score is TINYINT UNSIGNED and the counts BIGINT UNSIGNED, all read as i64 (database neutral/row.rs:361); not from verified.md: insert_or_ignore(values!{..}) (database execute.rs:705), increment(&str, 1) on the table builder (execute.rs:1372), select([..]).get::<Row>() into a FromRow struct (execute.rs:145; V 11.7 has tuples), db::transaction closures that borrow &str parameters (db.rs:973 has no 'static bound)
//   review:     0 fixed, 0 rejected
