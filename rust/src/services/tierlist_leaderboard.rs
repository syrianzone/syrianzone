//! The tier-list leaderboard: one ranked list per published category, each
//! ranked candidate's daily series, and the per-group snapshots that the X
//! announcements compare.
//!
//! PORT NOTE: `TierlistLeaderboard` has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure). `$this->leaderboard->build($poll)` is `tierlist_leaderboard::build(&poll, "active")`: Rust has no
//! default argument. The PHP arrays are the structs below, with the fields in the PHP key order.

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

use indexmap::IndexMap;
use laravel::cache;
use laravel::db::{self, col};
use laravel::time::civil::Date;
use laravel::time::tz::TimeZone;
use laravel::time::{Timestamp, ToSpan};
use laravel::validation::invalid;
use serde::{Serialize, Serializer};
use serde_json::{Value, json};

use crate::models::candidate::Candidate;
use crate::models::candidate_group::CandidateGroup;
use crate::models::poll::Poll;
use crate::services::polls::poll_rules;
use crate::support::{json_map, php};

// ***** shapes *****

/// `build()`'s `compact('groups', 'candidates', 'rankings', 'status')`.
#[derive(Clone, Debug)]
pub struct Leaderboard {
  /// The published categories, in poll order.
  pub groups: Vec<LeaderboardGroup>,
  /// The candidates of the status, keyed by id, in `sort` order.
  pub candidates: IndexMap<String, Candidate>,
  /// One ranked list per `rankingKey`.
  pub rankings: IndexMap<String, Vec<RankedScore>>,
  pub status: String,
}

/// A published category as `build()` publishes it.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeaderboardGroup {
  pub id: String,
  pub name: String,
  pub key: Option<String>,
  pub ranking_key: String,
  pub sort_order: i64,
  pub is_default: bool,
}

/// One candidate's totals, as `scores()` builds them.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Score {
  pub candidate_id: String,
  pub name: String,
  pub title: Option<String>,
  pub x_handle: Option<String>,
  pub image_url: Option<String>,
  pub original_url: Option<String>,
  pub category: Option<String>,
  pub group_id: Option<String>,
  pub status: String,
  pub term_started_at: Option<String>,
  pub term_ended_at: Option<String>,
  pub archive_reason: Option<String>,
  pub successor_id: Option<String>,
  pub votes: i64,
  pub score: i64,
  #[serde(serialize_with = "num")]
  pub avg: f64,
}

/// A score with its place in its category: `[...$item, 'rank' => $index + 1]`.
#[derive(Clone, Debug, Serialize)]
pub struct RankedScore {
  #[serde(flatten)]
  pub score: Score,
  pub rank: i64,
}

/// One point of a candidate's daily series.
#[derive(Clone, Debug, Serialize)]
pub struct HistoryPoint {
  pub date: String,
  pub votes: i64,
  pub score: i64,
}

/// `snapshot()`'s `['groups' => ..]`.
#[derive(Clone, Debug, Serialize)]
pub struct Snapshot {
  pub groups: Vec<SnapshotGroup>,
}

#[derive(Clone, Debug, Serialize)]
pub struct SnapshotGroup {
  pub key: String,
  pub name: String,
  pub hash: String,
  pub candidates: Vec<SnapshotCandidate>,
}

#[derive(Clone, Debug, Serialize)]
pub struct SnapshotCandidate {
  pub id: String,
  pub name: String,
  pub title: Option<String>,
  pub x_handle: Option<String>,
  pub rank: i64,
}

/// A row of the `SUM(votes)`, `SUM(score)` aggregation.
#[derive(Debug, db::FromRow)]
struct ScoreRow {
  candidate_id: String,
  votes: i64,
  score: i64,
}

/// A row of the daily series.
#[derive(Debug, db::FromRow)]
struct HistoryRow {
  candidate_id: String,
  day: Timestamp,
  votes: i64,
  score: i64,
}

/// `history()`'s `$cutoffs[$id]`: `false` is not one of ours, `null` is no cutoff, a string is the last day of the
/// term.
enum Cutoff {
  Foreign,
  Open,
  Until(String),
}

/// A computed float goes to JSON as PHP prints it: `5` for 5.0 (DECISIONS.md, wire format).
fn num<S: Serializer>(value: &f64, serializer: S) -> Result<S::Ok, S::Error> {
  php::num(*value).serialize(serializer)
}

// ***** leaderboard *****

/// Cache key for one poll + status view. Defined here so every writer that
/// changes a category can invalidate exactly what the readers cached.
pub fn cache_key(poll: &Poll, status: &str) -> String {
  format!("leaderboard:v3:{}:{status}", poll.id)
}

/// Drop every cached leaderboard view of a poll.
///
/// Called when a category changes (created, renamed, reordered, disabled,
/// deleted). Without it, disabling a category would leave its tab on the
/// leaderboard for the cache TTL: the payload is cached, not rendered.
pub async fn forget_cache(poll: &Poll) -> laravel::Result<()> {
  for status in poll_rules::STATUSES {
    cache::forget(&cache_key(poll, status)).await?;
  }

  Ok(())
}

/// The leaderboard as the pages and the public API serve it, cached for a
/// minute per poll and status. `generated_at` and the history are inside
/// the cached entry, so every viewer in that minute gets the same bytes
/// (and the same ETag).
///
/// `rankings` holds one ranked list per published category, under the
/// category's `rankingKey`; `history` holds each ranked candidate's daily
/// series, under the candidate id. A disabled category is in neither.
// PORT NOTE: the cache holds the JSON value, not a struct. A struct with a `serialize_with` field does not read back
// from the cache (foundation.md section 5), and the value prints the same keys in the same order.
pub async fn public_payload(poll: &Poll, status: &str) -> laravel::Result<Value> {
  cache::remember(&cache_key(poll, status), 60.seconds(), async || {
    let leaderboard = build(poll, status).await?;

    let mut rankings: IndexMap<String, Vec<RankedScore>> = IndexMap::new();
    for group in &leaderboard.groups {
      rankings.insert(
        group.ranking_key.clone(),
        leaderboard.rankings.get(&group.ranking_key).cloned().unwrap_or_default(),
      );
    }

    // `JsonMap::of` stays as the PHP call: a map already prints `{}` when it is empty.
    let rankings = json_map::of(serde_json::to_value(rankings)?);
    let history = json_map::of(serde_json::to_value(history(poll, &leaderboard.candidates).await?)?);

    Ok::<_, laravel::Error>(json!({
      "poll": {
        "id": poll.id,
        "slug": poll.slug,
        "title": poll.title,
        "timezone": poll.timezone,
        "is_active": poll.is_active,
      },
      "status": leaderboard.status,
      "generated_at": php::to_iso8601_string(&laravel::now()),
      "groups": leaderboard.groups,
      "rankings": rankings,
      "history": history,
    }))
  })
  .await
}

pub async fn build(poll: &Poll, status: &str) -> laravel::Result<Leaderboard> {
  let status = poll_rules::normalize_status(status);
  if !poll_rules::STATUSES.contains(&status) {
    invalid!(status => "Invalid status. Expected one of: active, former, all (archived is accepted as an alias of former).");
  }
  let groups = poll
    .groups()
    .filter(CandidateGroup::scope_active())
    .scope(Poll::groups_order)
    .get()
    .await?;
  let mut candidates_query = poll.candidates().order_by(Candidate::sort);

  if status == "active" {
    candidates_query = candidates_query.filter(Candidate::status.eq("active"));
  } else if status == "former" {
    candidates_query = candidates_query.filter(Candidate::status.eq("archived"));
  }

  // A disabled category is unpublished: its candidates keep their rows
  // and scores but are ranked nowhere, so they must not reach the
  // rankings, the history series or the X snapshots built from here.
  let disabled_group_ids = poll
    .groups()
    .filter(CandidateGroup::scope_disabled())
    .scope(Poll::groups_order)
    .pluck(CandidateGroup::id)
    .await?;
  let candidates: IndexMap<String, Candidate> = candidates_query
    .scope(|query| Candidate::scope_outside_disabled_groups(query, &disabled_group_ids))
    .get()
    .await?
    .into_iter()
    .map(|candidate| (candidate.id.clone(), candidate))
    .collect();
  let scores = scores(poll, &candidates).await?;

  // Groups are published as plain arrays so the client can render one tab
  // per *published* category without re-deriving the ranking key that the
  // legacy aliases in normalize_group_key() produce. A disabled category is
  // absent here, which is what hides its tab on the leaderboard.
  let groups: Vec<LeaderboardGroup> = groups
    .iter()
    .map(|group| {
      let key = normalize_group_key(group.key.as_deref().unwrap_or(&group.id));

      LeaderboardGroup {
        id: group.id.clone(),
        name: group.name.clone(),
        key: group.key.clone(),
        ranking_key: key,
        sort_order: group.sort_order,
        is_default: group.is_default,
      }
    })
    .collect();

  let mut rankings: IndexMap<String, Vec<RankedScore>> = IndexMap::from([
    ("ministers".to_owned(), Vec::new()),
    ("governors".to_owned(), Vec::new()),
    ("security".to_owned(), Vec::new()),
    ("jolani".to_owned(), Vec::new()),
  ]);

  for group in &groups {
    let key = group.ranking_key.clone();
    rankings.insert(
      key,
      scores
        .iter()
        .filter(|item| item.group_id.as_deref() == Some(group.id.as_str()))
        .cloned()
        .enumerate()
        .map(|(index, item)| RankedScore {
          score: item,
          rank: index as i64 + 1,
        })
        .collect(),
    );
  }

  Ok(Leaderboard {
    groups,
    candidates,
    rankings,
    status: status.to_owned(),
  })
}

// Only these tierlists are announced. The satirical jolani group and any
// admin-created group without a key (its snapshot key would fall back to
// the 36-char group UUID and overflow the group_key column) stay out.
const ANNOUNCED_GROUPS: &[&str] = &["ministers", "governors", "security"];

// One snapshot per group: each tierlist is watched, settled, and announced
// independently. The hash covers only the ordered candidate IDs (FR-002).
// The hash takes the bytes of PHP `json_encode` with the same flags, so a stored `published_hash` still matches.
// `JSON_THROW_ON_ERROR` has nothing to throw for these values.
pub async fn snapshot(poll: &Poll) -> laravel::Result<Snapshot> {
  let leaderboard = build(poll, "active").await?;
  let mut groups: Vec<SnapshotGroup> = leaderboard
    .groups
    .iter()
    .map(|group| {
      let key = group.ranking_key.clone();
      let candidates: Vec<SnapshotCandidate> = leaderboard
        .rankings
        .get(&key)
        .into_iter()
        .flatten()
        .map(|candidate| SnapshotCandidate {
          id: candidate.score.candidate_id.clone(),
          name: candidate.score.name.clone(),
          title: candidate.score.title.clone(),
          x_handle: candidate.score.x_handle.clone(),
          rank: candidate.rank,
        })
        .collect();
      let candidate_ids: Vec<&str> = candidates.iter().map(|candidate| candidate.id.as_str()).collect();
      let hash = php::sha256_hex(php::json_encode(
        &json!({
          "version": 2,
          "key": key,
          "candidate_ids": candidate_ids,
        }),
        php::JsonFlags::UNESCAPED_SLASHES | php::JsonFlags::UNESCAPED_UNICODE,
      ));

      SnapshotGroup {
        key,
        name: group.name.clone(),
        hash,
        candidates,
      }
    })
    .filter(|group| ANNOUNCED_GROUPS.contains(&group.key.as_str()))
    .collect();
  // Legacy key variants can normalize onto one key; the first group
  // (poll group order) wins so one state row exists per key.
  let mut seen = HashSet::new();
  groups.retain(|group| seen.insert(group.key.clone()));

  Ok(Snapshot { groups })
}

async fn scores(poll: &Poll, candidates: &IndexMap<String, Candidate>) -> laravel::Result<Vec<Score>> {
  if candidates.is_empty() {
    return Ok(Vec::new());
  }

  // Split candidates so the common case is a single indexed
  // whereIn(poll_id, candidate_id) aggregation with no per-row
  // predicates. Only archived candidates with a term cutoff need an
  // extra day bound, and those are the only orWhere branches issued
  // (usually a handful, not one per candidate).
  let mut plain_ids: Vec<String> = Vec::new();
  let mut cutoffs: IndexMap<String, Date> = IndexMap::new();
  for (id, candidate) in candidates {
    if candidate.status == "archived"
      && let Some(term_ended_at) = candidate.term_ended_at
    {
      cutoffs.insert(id.clone(), term_ended_at);
    } else {
      plain_ids.push(id.clone());
    }
  }

  // TODO(port): unverified, not in verified.md (section 18 lists group_by as not probed): the select tuple with
  // db::raw!(..).alias(..) (expr.rs:1494, 1867), group_by (builder.rs:517) and get::<ScoreRow>() into a db::FromRow
  // struct on the table builder (execute.rs:145). Both aggregation queries below use them.
  let base = || {
    db::table("daily_scores")
      .select((
        "candidate_id",
        db::raw!("SUM(votes)").alias("votes"),
        db::raw!("SUM(score)").alias("score"),
      ))
      .filter(col("poll_id").eq(poll.id.as_str()))
  };

  let mut rows: Vec<ScoreRow> = Vec::new();
  if !plain_ids.is_empty() {
    rows.extend(
      base()
        .filter(col("candidate_id").is_in(plain_ids))
        .group_by(["candidate_id"])
        .get::<ScoreRow>()
        .await?,
    );
  }
  if !cutoffs.is_empty() {
    let mut conditions = Vec::new();
    for (id, term_end) in &cutoffs {
      // PORT NOTE: PHP binds the text `Y-m-d`, which MySQL compares as midnight of that day against the DATETIME
      // column. This binds that midnight as a `Timestamp`, so SQLite, which compares the stored text, agrees with MySQL.
      let term_end = term_end.to_zoned_datetime(TimeZone::UTC)?.timestamp();
      conditions.push(col("candidate_id").eq(id.as_str()) & col("day").le(term_end));
    }
    // TODO(port): unverified, db::any over a Vec of `&` conditions (expr.rs:303) is not in verified.md.
    rows.extend(base().filter(db::any(conditions)).group_by(["candidate_id"]).get::<ScoreRow>().await?);
  }

  let mut scores: Vec<Score> = rows
    .into_iter()
    .map(|row| {
      let candidate = candidates.get(&row.candidate_id);

      Score {
        candidate_id: row.candidate_id.clone(),
        name: candidate.map(|candidate| candidate.name.clone()).unwrap_or_default(),
        title: candidate.and_then(|candidate| candidate.title.clone()),
        x_handle: candidate.and_then(|candidate| candidate.x_handle.clone()),
        image_url: candidate.and_then(|candidate| candidate.image_url.clone()),
        original_url: candidate.and_then(|candidate| candidate.image_url.clone()),
        category: candidate.map(|candidate| candidate.category.clone()),
        group_id: candidate.and_then(|candidate| candidate.candidate_group_id.clone()),
        status: candidate.map_or_else(|| "active".to_owned(), |candidate| candidate.status.clone()),
        term_started_at: candidate
          .and_then(|candidate| candidate.term_started_at)
          .map(|day| php::to_date_string(&day)),
        term_ended_at: candidate
          .and_then(|candidate| candidate.term_ended_at)
          .map(|day| php::to_date_string(&day)),
        archive_reason: candidate.and_then(|candidate| candidate.archive_reason.clone()),
        successor_id: candidate.and_then(|candidate| candidate.successor_id.clone()),
        votes: row.votes,
        score: row.score,
        avg: if row.votes > 0 {
          php::round(row.score as f64 / row.votes as f64, 2)
        } else {
          0.0
        },
      }
    })
    .collect();

  scores.sort_by(|left, right| {
    let comparison = right.avg.total_cmp(&left.avg);
    if comparison != Ordering::Equal {
      return comparison;
    }

    let comparison = right.votes.cmp(&left.votes);
    if comparison != Ordering::Equal {
      return comparison;
    }

    let comparison = candidates
      .get(&left.candidate_id)
      .map_or(0, |candidate| candidate.sort)
      .cmp(&candidates.get(&right.candidate_id).map_or(0, |candidate| candidate.sort));

    if comparison != Ordering::Equal {
      comparison
    } else {
      left.candidate_id.cmp(&right.candidate_id)
    }
  });

  Ok(scores)
}

/// Each ranked candidate's daily series, date-ordered; weekly once it is
/// longer than 180 points. Moved here from PollController with the payload.
async fn history(poll: &Poll, candidates: &IndexMap<String, Candidate>) -> laravel::Result<IndexMap<String, Vec<HistoryPoint>>> {
  // TODO(port): unverified, get::<HistoryRow>() into a db::FromRow struct with a Timestamp field on the table builder
  // (execute.rs:145) and is_in(candidates.keys()), an iterator of &String (expr.rs:741, 1741), are not in verified.md.
  let mut query = db::table("daily_scores")
    .filter(col("poll_id").eq(poll.id.as_str()))
    .select(["candidate_id", "day", "votes", "score"])
    // Primary-key order (poll_id, candidate_id, day): rows come back
    // already grouped per candidate and date-sorted, with no filesort.
    .order_by("candidate_id")
    .order_by("day");

  // PORT NOTE: `$candidates` is a `Collection`, never null (the parameter is not nullable), so each `!== null`
  // branch of the PHP always runs.
  if candidates.is_empty() {
    return Ok(IndexMap::new());
  }
  query = query.filter(col("candidate_id").is_in(candidates.keys()));

  // One pass. The rows arrive grouped per candidate and date-ordered (see
  // the ORDER BY above), so there is nothing to group or sort again; doing
  // that through collections cost more than the query for a year of
  // daily scores.
  let mut cutoffs: HashMap<String, Cutoff> = HashMap::new();
  let mut history: IndexMap<String, Vec<HistoryPoint>> = IndexMap::new();

  for row in query.get::<HistoryRow>().await? {
    let id = row.candidate_id;
    // PORT NOTE: PHP reads `day` as the column's raw text, which MySQL prints as `Y-m-d H:i:s`. On SQLite PHP printed
    // the stored text: `Y-m-d H:i:s` for a row written through the DailyScore datetime cast, but `Y-m-d` for a row
    // that the VotingService upsert wrote, so there `date` and the cutoff compare below depended on how the row was
    // written. The row holds a `Timestamp`, so this prints the MySQL text on both drivers. No Pest test asserts `date`.
    let day = php::to_date_time_string(&row.day);

    let cutoff = cutoffs.entry(id.clone()).or_insert_with(|| match candidates.get(&id) {
      None => Cutoff::Foreign,
      Some(candidate) => match candidate.term_ended_at {
        Some(term_ended_at) if candidate.status == "archived" => Cutoff::Until(php::to_date_string(&term_ended_at)),
        _ => Cutoff::Open,
      },
    });
    // PORT NOTE: source looks wrong: `! ($row->day <= $cutoff)` compares `Y-m-d H:i:s` with `Y-m-d` as text, so the
    // last day of a term sorts after its cutoff and is left out of the series, while `scores()` counts that day on
    // MySQL. Ported as it is: `>` on the two texts is that PHP comparison.
    match cutoff {
      Cutoff::Foreign => continue,
      Cutoff::Until(last_day) if day.as_str() > last_day.as_str() => continue,
      _ => {}
    }

    history.entry(id).or_default().push(HistoryPoint {
      date: day,
      votes: row.votes,
      score: row.score,
    });
  }

  for series in history.values_mut() {
    // Downsample long histories to weekly buckets (last point per
    // ISO week wins; the series is date-ordered). Charts cannot
    // render thousands of daily points, and the payload stays
    // bounded as the poll ages.
    if series.len() > 180 {
      let mut bucketed: IndexMap<String, HistoryPoint> = IndexMap::new();
      for point in series.drain(..) {
        // `strtotime` is false for a text it cannot read, and `date()` reads false as 0.
        let at = php::parse_date(&point.date).unwrap_or(Timestamp::UNIX_EPOCH);
        bucketed.insert(php::date_format(&at, "o-W"), point);
      }
      *series = bucketed.into_values().collect();
    }
  }

  Ok(history)
}

pub fn normalize_group_key(key: &str) -> String {
  match key {
    "minister" => "ministers",
    "governor" => "governors",
    "secur" | "security" => "security",
    _ => key,
  }
  .to_owned()
}

// PORT STATUS
//   source:     app/Services/TierlistLeaderboard.php (351 lines)
//   confidence: medium
//   todos:      3
//   notes:      module of free async fns (no state); build(poll, "active") replaces the PHP default; build returns the Leaderboard struct (groups, candidates, rankings, status) and rankings hold RankedScore (Score flattened + rank, avg printed through php::num); public_payload caches a serde_json::Value for 60 s; snapshot hashes php::json_encode bytes with the PHP flags; history reads day as Timestamp and prints it as Y-m-d H:i:s (the MySQL raw text) on both drivers, where PHP on SQLite printed Y-m-d for an upserted row, keeping the PHP text compare against the Y-m-d cutoff (PORT NOTE); the scores cutoff binds a midnight Timestamp, so SQLite agrees with MySQL (PORT NOTE). The three markers cover the table-builder forms that verified.md lacks: select tuple with db::raw!(..).alias(..), group_by, db::any, is_in(IndexMap keys), get::<FromRow> on the table builder. Also not from verified.md, plain crate APIs: jiff Date::to_zoned_datetime, serde flatten over a serialize_with field; cache::remember capturing poll and status (verified.md 14.2 has the closure form).
//   review:     4 fixed, 0 rejected
