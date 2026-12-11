//! Records tier-list ballots and adds their points to the day's totals.
//!
//! PORT NOTE: `VotingService` has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure). `$tiers` is the validated `BallotInput::tiers` of `PollRules::ballot()`, and `signedIn` has no default:
//! a caller passes `false` where PHP left it out.

use std::collections::HashSet;

use indexmap::IndexMap;
use laravel::db::{self, Driver, col, values};
use laravel::model::{create, row};
use laravel::time::Timestamp;
use laravel::time::tz::TimeZone;
use laravel::validation::invalid;

use crate::exceptions::polls::poll_action_exception;
use crate::models::ballot::Ballot;
use crate::models::ballot_item::BallotItem;
use crate::models::candidate::Candidate;
use crate::models::candidate_group::CandidateGroup;
use crate::models::poll::Poll;
use crate::services::polls::poll_rules::BallotInputTiersItem;
use crate::support::{eloquent, facts, php};

const TIER_MINIMUMS: &[(&str, i64)] = &[("S", 50), ("A", 40), ("B", 30), ("C", 20), ("D", 10), ("F", 0)];

const TIER_BONUSES: &[(&str, [i64; 10])] = &[
  ("S", [5, 3, 1, 0, 0, 0, 0, 0, 0, 0]),
  ("A", [4, 2, 1, 0, 0, 0, 0, 0, 0, 0]),
  ("B", [3, 2, 1, 0, 0, 0, 0, 0, 0, 0]),
  ("C", [2, 1, 0, 0, 0, 0, 0, 0, 0, 0]),
  ("D", [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  ("F", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
];

/// Ballots one network address may cast in one poll in one day before
/// guests on it are refused.
///
/// A guest's voter key is a device id the client makes up, so without this
/// the only brake on one machine is the route limit (10 a minute, about
/// 14,400 a day). The number has to stay well above honest use: Syrian
/// mobile carriers put very many subscribers behind a few shared addresses
/// (carrier-grade NAT), so one address can be hundreds of real voters. 300
/// leaves that room while cutting what one address can stuff by about 50
/// times. A signed-in voter is never stopped by it: an account is held
/// to its own one ballot a day, and is the way through for an honest voter
/// on a saturated address.
pub const BALLOTS_PER_ADDRESS_PER_DAY: i64 = 300;

/// A User-Agent is kept for abuse review only; a browser's is a few hundred bytes.
const USER_AGENT_MAX: i64 = 512;

/// One candidate's share of a ballot: PHP `['votes' => .., 'score' => ..]`.
#[derive(Clone, Copy, Debug, Default)]
struct ScoreDelta {
  votes: i64,
  score: i64,
}

/// Records one ballot for today (in the poll's timezone).
///
/// `signed_in`: the voter key is an account, not a device.
///
/// Errors: `PollActionException` 409 `voting_closed`, 429 `address_limit`.
pub async fn submit(
  poll: &Poll,
  tiers: &IndexMap<String, Vec<BallotInputTiersItem>>,
  voter_key: &str,
  ip_hash: &str,
  user_agent: Option<&str>,
  signed_in: bool,
) -> laravel::Result<()> {
  if !poll.is_active {
    return Err(poll_action_exception::voting_closed().into());
  }

  let vote_day = laravel::now().in_tz(&poll.safe_timezone())?.start_of_day()?;
  // PORT NOTE: `$voteDay` is a Carbon in the poll's time zone, and PHP binds and stores it as its wall clock text
  // (`Y-m-d H:i:s`, no shift to UTC). A `Timestamp` binds as UTC, so `vote_day` is the instant whose UTC text is that
  // wall clock, the value that `poll_directory::scores_on` takes.
  let vote_day = vote_day.datetime().to_zoned_datetime(TimeZone::UTC)?.timestamp();
  let user_agent = user_agent.map(|user_agent| php::mb_substr(user_agent, 0, Some(USER_AGENT_MAX)));

  reject_incomplete_ballot(tiers)?;
  reject_ineligible_candidates(poll, tiers).await?;

  // One ballot per device per poll per day. The DB unique index
  // (poll_id, vote_day, voter_key) is the source of truth; this
  // pre-check turns the common double-submit into a friendly 422
  // instead of a 500, while the unique index wins races.
  if Ballot::query()
    .filter(Ballot::poll_id.eq(&poll.id))
    .filter(Ballot::vote_day.eq(vote_day))
    .filter(Ballot::voter_key.eq(voter_key))
    .exists()
    .await?
  {
    invalid!(tiers => "لقد صوّتت اليوم بالفعل.");
  }

  if !signed_in && ballots_from(poll, vote_day, ip_hash).await? >= BALLOTS_PER_ADDRESS_PER_DAY {
    return Err(poll_action_exception::address_limit().into());
  }

  let result = db::transaction(async |_| {
    // The check above is the cheap early answer; this one holds.
    // Guest ballots in one poll take the poll row's lock, so two
    // concurrent requests from one address cannot both see 299
    // and both insert. Guest volume is low enough for that order.
    if !signed_in {
      // TODO(port): unverified, lock_for_update (builder.rs:620, left out on SQLite) and value(Poll::id) on a model
      // query (model/query.rs:449) are not in verified.md.
      Poll::query().filter(Poll::id.eq(&poll.id)).lock_for_update().value(Poll::id).await?;

      if ballots_from(poll, vote_day, ip_hash).await? >= BALLOTS_PER_ADDRESS_PER_DAY {
        return Err(laravel::Error::from(poll_action_exception::address_limit()));
      }
    }

    let ballot = create!(Ballot {
      poll_id: &poll.id,
      vote_day,
      voter_key,
      ip_hash,
      user_agent: user_agent.as_deref(),
    })
    .await?;

    let score_delta = calculate_scores(&ballot, tiers).await?;

    // Unknown-tier-only payloads would otherwise create an empty
    // ballot that counts as "voted" but scores nothing.
    if score_delta.is_empty() {
      invalid!(tiers => "لم يتضمّن التصويت أي مرشح صالح.");
    }

    update_daily_scores(poll, vote_day, score_delta).await?;

    Ok(())
  })
  .await;

  if let Err(error) = result {
    // Race: two concurrent submits passed the pre-check; the unique
    // index rejected the second. Report as already-voted, not 500.
    // PORT NOTE: PHP caught a `QueryException` whose message names the index or whose `errorInfo[1]` is 1062, the
    // MySQL duplicate key. Here the message is the error's text, and 1062 is `db::is_unique_violation` on MySQL or
    // MariaDB, which also matches the duplicate key codes that only DDL or a cluster raises. Any other error passes on.
    // TODO(port): unverified, db::is_unique_violation (diagnostics.rs:276) downcasts to sqlx::Error, so it holds only
    // if db::transaction hands the callback's error back unwrapped. db::default_connection()?.driver() (db.rs:802,
    // connection.rs:126) is not in verified.md either. Needs a test of the MySQL race.
    let mysql = matches!(db::default_connection()?.driver(), Driver::MySql | Driver::MariaDb);
    if error.to_string().contains("ballots_poll_day_voter_unique") || (mysql && db::is_unique_violation(&error)) {
      invalid!(tiers => "لقد صوّتت اليوم بالفعل.");
    }

    return Err(error);
  }

  Ok(())
}

/// Today's ballots in this poll from one address (read off the poll-and-day index).
async fn ballots_from(poll: &Poll, vote_day: Timestamp, ip_hash: &str) -> laravel::Result<i64> {
  let count = Ballot::query()
    .filter(Ballot::poll_id.eq(&poll.id))
    .filter(Ballot::vote_day.eq(vote_day))
    .filter(Ballot::ip_hash.eq(ip_hash))
    .count()
    .await?;

  Ok(i64::try_from(count)?)
}

/// A ballot must score at least `min_selections` candidates. An under-filled
/// ballot is refused before anything is written, so it is a validation error
/// of the same field the client fills (`tiers`).
fn reject_incomplete_ballot(tiers: &IndexMap<String, Vec<BallotInputTiersItem>>) -> laravel::Result<()> {
  let selected = i64::try_from(tiers.values().map(Vec::len).sum::<usize>())?;
  if selected < php::value_to_int(&facts::polls()?["min_selections"]) {
    invalid!(tiers => format!("يجب اختيار {} مرشحين على الأقل.", php::value_to_string(&facts::polls()?["min_selections"])));
  }

  Ok(())
}

/// A ballot may only score candidates that are open for voting: they must
/// belong to this poll, not be archived, and not sit in a disabled category.
/// The middle check stops cross-poll ids; the last one stops a crafted
/// payload from voting in a category the admin took off the tierlist.
async fn reject_ineligible_candidates(poll: &Poll, tiers: &IndexMap<String, Vec<BallotInputTiersItem>>) -> laravel::Result<()> {
  let mut ids: Vec<String> = tiers
    .values()
    .flatten()
    .map(|item| item.candidate_id.clone())
    .filter(|id| php::truthy_str(id))
    .collect();
  let mut seen = HashSet::new();
  ids.retain(|id| seen.insert(id.clone()));

  if ids.is_empty() {
    return Ok(());
  }

  // One read answers all three questions. Candidates must exist AND
  // belong to this poll: without the scoping check, ids from other polls
  // would pass validation and their points would be written into this
  // poll's daily scores.
  // PERF(port): get(['id','status','candidate_group_id']) loads whole Candidate rows
  let candidates = Candidate::query()
    .filter(Candidate::poll_id.eq(&poll.id))
    .filter(Candidate::id.is_in(&ids))
    .get()
    .await?;

  if candidates.len() != ids.len() {
    invalid!(tiers => "Ballot contains candidates that do not belong to this poll.");
  }

  if candidates.iter().any(|candidate| candidate.status == "archived") {
    invalid!(tiers => "Ballot contains archived candidates.");
  }

  // A disabled category is unpublished, so its roster is not votable:
  // otherwise its scores could still move through the public API.
  let mut group_ids: Vec<String> = candidates
    .iter()
    .filter_map(|candidate| candidate.candidate_group_id.clone())
    .filter(|id| php::truthy_str(id))
    .collect();
  let mut seen = HashSet::new();
  group_ids.retain(|id| seen.insert(id.clone()));

  if !group_ids.is_empty()
    && poll
      .groups()
      .filter(CandidateGroup::scope_disabled())
      .filter(CandidateGroup::id.is_in(group_ids))
      .scope(Poll::groups_order)
      .exists()
      .await?
  {
    invalid!(tiers => "Ballot contains candidates from a disabled category.");
  }

  Ok(())
}

async fn calculate_scores(ballot: &Ballot, tiers: &IndexMap<String, Vec<BallotInputTiersItem>>) -> laravel::Result<IndexMap<String, ScoreDelta>> {
  let all_candidate_ids: Vec<&str> = tiers
    .values()
    .flatten()
    .map(|item| item.candidate_id.as_str())
    .filter(|id| php::truthy_str(id))
    .collect();
  if all_candidate_ids.len() != all_candidate_ids.iter().collect::<HashSet<_>>().len() {
    invalid!(tiers => "A candidate cannot appear in more than one tier.");
  }

  let mut score_delta: IndexMap<String, ScoreDelta> = IndexMap::new();
  let mut rows = Vec::new();

  for (tier_key, items) in tiers {
    let Some(minimum) = TIER_MINIMUMS
      .iter()
      .find(|(tier, _)| *tier == tier_key.as_str())
      .map(|(_, minimum)| *minimum)
    else {
      continue;
    };

    for (index, item) in items.iter().enumerate() {
      let candidate_id = &item.candidate_id;
      // PORT NOTE: `candidateId` is a typed `String` here, so the PHP `is_string` half of the check cannot fail.
      if !php::truthy_str(candidate_id) {
        invalid!(tiers => "Each tier item must reference a candidate.");
      }

      rows.push(row!(BallotItem {
        id: eloquent::new_unique_id(),
        ballot_id: ballot.id.clone(),
        candidate_id: candidate_id.clone(),
        tier: tier_key.clone(),
        position: item.pos.present().copied().flatten().unwrap_or(index as i64),
      }));

      let bonus = TIER_BONUSES
        .iter()
        .find(|(tier, _)| *tier == tier_key.as_str())
        .and_then(|(_, bonuses)| bonuses.get(index).copied())
        .unwrap_or(0);
      let points = minimum + bonus;
      let delta = score_delta.entry(candidate_id.clone()).or_default();
      delta.votes += 1;
      delta.score += points;
    }
  }

  // One statement for the whole ballot rather than one per candidate.
  // TODO(port): unverified, Model::insert with a Vec of row!(..) (docs/models.md, "Inserting many rows") is not in
  // verified.md.
  if !rows.is_empty() {
    BallotItem::insert(rows).await?;
  }

  Ok(score_delta)
}

/// Add this ballot's points to the day's totals in a single upsert. Rows are
/// written in candidate order so two concurrent ballots take their row locks
/// in the same sequence.
async fn update_daily_scores(poll: &Poll, vote_day: Timestamp, mut score_delta: IndexMap<String, ScoreDelta>) -> laravel::Result<()> {
  if score_delta.is_empty() {
    return Ok(());
  }

  score_delta.sort_keys();
  let now = laravel::now().timestamp();
  let day = php::to_date_string(&vote_day);
  // PORT NOTE: PHP writes the text `Y-m-d`, which MySQL stores as midnight of that day. This binds that midnight as a
  // `Timestamp`, so SQLite stores the same instant that the `DailyScore::day` reads expect.
  let day = php::parse_date(&day)?;

  let mut rows = Vec::new();
  for (candidate_id, delta) in &score_delta {
    rows.push(values! {
      poll_id: poll.id.as_str(),
      candidate_id: candidate_id.as_str(),
      day: day,
      votes: delta.votes,
      score: delta.score,
      updated_at: now,
    });
  }

  // PORT NOTE: PHP picked the incoming row's text by driver, `VALUES(col)` on MySQL and MariaDB and `excluded.col` on
  // SQLite and PostgreSQL. `db::excluded` writes the right one for each driver, so the branch is gone (DECISIONS.md,
  // Database).
  // TODO(port): unverified, verified.md 19.1 has only the column-list form of upsert. This update map holds
  // col(..) + db::excluded(..) (expr.rs:329-345), and on MySQL the builder names the incoming row `excluded`
  // (queries.md section 7: MySQL UNVERIFIED).
  db::table("daily_scores")
    .upsert(
      rows,
      ["poll_id", "candidate_id", "day"],
      values! {
        votes: col("daily_scores.votes") + db::excluded("votes"),
        score: col("daily_scores.score") + db::excluded("score"),
        updated_at: now,
      },
    )
    .await?;

  Ok(())
}

// PORT STATUS
//   source:     app/Services/VotingService.php (292 lines)
//   confidence: medium
//   todos:      4
//   notes:      module of free async fns; submit(poll, &BallotInput.tiers, voter_key, ip_hash, user_agent, signed_in) with no default for signed_in; vote_day is the Timestamp whose UTC text is the poll's local midnight, the convention of poll_directory::scores_on, and daily_scores.day is midnight UTC of that date; the upsert uses db::excluded (DECISIONS.md drops the driver branch); the race catch maps the index name or a MySQL/MariaDB unique violation to the 422. The four markers: lock_for_update().value(..), row!(..) with Model::insert, the upsert with a values! update of db::excluded, db::is_unique_violation with db::default_connection()?.driver(). invalid! and return Err inside the db::transaction closure take the error type from its AsyncFnOnce(..) -> Result<T> bound, as the `?` of verified.md 11.8 does. Plain crate APIs, not from verified.md: jiff in_tz/start_of_day, Sometimes::present (core validation/sometimes.rs:54).
//   review:     4 fixed, 0 rejected
