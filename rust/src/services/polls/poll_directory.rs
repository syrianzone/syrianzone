//! Finding polls, their categories and candidates for the pages and the JSON
//! API. Writes go through PollEditor.
//!
//! PORT NOTE: `PollDirectory` has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure). A PHP `int|string` id is a `&str`: the three models have UUID keys (`String`).
//!
//! PORT NOTE: the `$columns` parameter of `active`, `findOrFailByIdOrSlug` and `findReadableOrFail` is dropped. A
//! model query has no column list (queries.md section 2). The callers of the two finders read `is_active` and call
//! model methods, so they load the model (DECISIONS.md, Database). The one caller of `active`
//! (`Api/V1/VotingDataController`) only prints the rows, and DECISIONS.md makes that a `db::table` row struct: the
//! model is kept against it, because the one list a caller passes, `POLL_COLUMNS` (id, slug, title, timezone,
//! is_active, created_at, updated_at), is every field that `Poll` serializes (`user_id` is `#[serde(skip)]`), so the
//! JSON is the same.

use laravel::model::ModelNotFound;
use laravel::time::Timestamp;

use crate::models::candidate::Candidate;
use crate::models::candidate_group::CandidateGroup;
use crate::models::daily_score::DailyScore;
use crate::models::poll::Poll;
use crate::services::polls::poll_rules;

/// Every poll, or only the running ones.
pub async fn list(include_inactive: bool) -> laravel::Result<Vec<Poll>> {
  if include_inactive {
    // TODO(port): `Poll::all()` is from the framework docs (responses.md), not from verified.md.
    Poll::all().await
  } else {
    Poll::query().filter(Poll::is_active.eq(true)).get().await
  }
}

/// Every poll with its `candidates_count`, for the management lists.
/// `latest` orders newest first; otherwise in table order.
pub async fn with_candidate_counts(latest: bool) -> laravel::Result<Vec<Poll>> {
  let query = Poll::query().with_count(Poll::candidates);

  (if latest { query.latest(Poll::created_at) } else { query }).get().await
}

/// The running polls, oldest first.
// PERF(port): `get($columns)`, the column list is dropped and the whole row is read
pub async fn active() -> laravel::Result<Vec<Poll>> {
  Poll::query().filter(Poll::is_active.eq(true)).order_by(Poll::created_at).get().await
}

/// A poll by its UUID or its slug.
// PERF(port): `firstOrFail($columns)`, the column list is dropped and the whole row is read
pub async fn find_or_fail_by_id_or_slug(id_or_slug: &str) -> laravel::Result<Poll> {
  Poll::query().filter(Poll::scope_id_or_slug(id_or_slug)).first_or_fail().await
}

/// A poll by its UUID or its slug, as the public may read it: a poll that
/// is not running is not found unless `include_inactive` (a polls editor,
/// who needs it to switch the poll back on).
// PERF(port): `firstOrFail($columns)`, the column list is dropped, so `is_active` is always there
pub async fn find_readable_or_fail(id_or_slug: &str, include_inactive: bool) -> laravel::Result<Poll> {
  let poll = find_or_fail_by_id_or_slug(id_or_slug).await?;

  if !poll.is_active && !include_inactive {
    // PORT NOTE: `(new ModelNotFoundException)->setModel(Poll::class, [$idOrSlug])`. PHP answers
    // "No query results for model [App\Models\Poll] <value>", this answers
    // "No query results for model `Poll` with the key `<value>`." (the `find_or_fail` text of verified.md 11.5 and 17).
    // TODO(port): the struct literal (pub fields, database model/mod.rs:327) with `.into()` is not in verified.md, and
    // "Poll" is written by hand where the framework uses `M::META.name`. Check it against the 404 JSON of 11.5.
    return Err(
      ModelNotFound {
        model: "Poll",
        key: Some(id_or_slug.to_owned()),
      }
      .into(),
    );
  }

  Ok(poll)
}

/// The ids of a poll's disabled categories: their candidates are not
/// published.
pub async fn disabled_group_ids(poll: &Poll) -> laravel::Result<Vec<String>> {
  // TODO(port): `.scope(..)` then `.pluck(..)` on a relation query is not in verified.md (db/builder.rs:703).
  poll
    .groups()
    .filter(CandidateGroup::scope_disabled())
    .scope(Poll::groups_order)
    .pluck(CandidateGroup::id)
    .await
}

/// The ids of the candidates in a poll's disabled categories.
pub async fn unpublished_candidate_ids(poll: &Poll) -> laravel::Result<Vec<String>> {
  let group_ids = disabled_group_ids(poll).await?;

  if group_ids.is_empty() {
    Ok(group_ids)
  } else {
    // TODO(port): `is_in(Vec<String>)` on an `Option<String>` column is not in verified.md (model/column.rs:672).
    Candidate::query()
      .filter(Candidate::poll_id.eq(&poll.id))
      .filter(Candidate::candidate_group_id.is_in(group_ids))
      .pluck(Candidate::id)
      .await
  }
}

/// The core tier-list poll (it backs /tierlist).
pub async fn core_or_fail() -> laravel::Result<Poll> {
  Poll::query().filter(Poll::slug.eq(Poll::core_slug()?)).first_or_fail().await
}

pub async fn find_or_fail(id: &str) -> laravel::Result<Poll> {
  Poll::find_or_fail(id).await
}

/// A poll's scores for one vote day.
// PORT NOTE: PHP binds the Carbon value as its wall clock text (`Y-m-d H:i:s` in the poll's time zone, no shift to
// UTC). The vote writer stored `toDateString()` (`Y-m-d`), which the MySQL TIMESTAMP column reads as midnight of that
// day. A `Timestamp` binds as UTC, so the caller passes the instant whose UTC text is that wall clock, and
// `voting_service` stores midnight UTC of the same date.
// TODO(port): `handlers::poll` must pass the `Timestamp` whose UTC text is the poll's local midnight (the `vote_day`
// convention of services/voting_service.rs). No type enforces it.
pub async fn scores_on(poll: &Poll, day: Timestamp) -> laravel::Result<Vec<DailyScore>> {
  DailyScore::query()
    .filter(DailyScore::poll_id.eq(&poll.id))
    .filter(DailyScore::day.eq(day))
    .get()
    .await
}

/// A poll's categories in order.
pub async fn groups_of(poll_id: &str) -> laravel::Result<Vec<CandidateGroup>> {
  CandidateGroup::query()
    .filter(CandidateGroup::poll_id.eq(poll_id))
    .order_by(CandidateGroup::sort_order)
    .get()
    .await
}

pub async fn find_group_or_fail(id: &str) -> laravel::Result<CandidateGroup> {
  CandidateGroup::find_or_fail(id).await
}

pub async fn find_candidate_or_fail(id: &str) -> laravel::Result<Candidate> {
  Candidate::find_or_fail(id).await
}

/// Every poll with its `candidates_count`, newest first, or only the
/// running ones.
pub async fn with_candidate_counts_newest_first(only_active: bool) -> laravel::Result<Vec<Poll>> {
  Poll::query()
    .with_count(Poll::candidates)
    .filter(only_active.then(|| Poll::is_active.eq(true)))
    .order_by(Poll::created_at.desc())
    .get()
    .await
}

/// A poll by its UUID or its slug, or `None`.
pub async fn find_by_id_or_slug(id_or_slug: &str) -> laravel::Result<Option<Poll>> {
  Poll::query().filter(Poll::scope_id_or_slug(id_or_slug)).first().await
}

/// A poll's categories in order, each with its `candidates_count`.
pub async fn groups_with_candidate_counts(poll_id: &str) -> laravel::Result<Vec<CandidateGroup>> {
  CandidateGroup::query()
    .filter(CandidateGroup::poll_id.eq(poll_id))
    .with_count(CandidateGroup::candidates)
    .order_by(CandidateGroup::sort_order)
    .get()
    .await
}

/// The category, when it belongs to the poll; otherwise `None`.
pub async fn group_of_poll(group_id: &str, poll_id: &str) -> laravel::Result<Option<CandidateGroup>> {
  let group = CandidateGroup::find(group_id).await?;

  Ok(group.filter(|group| group.poll_id == poll_id))
}

/// A candidate with its poll, or `None`.
pub async fn find_candidate(id: &str) -> laravel::Result<Option<Candidate>> {
  // TODO(port): `find` on a query after `with` is not in verified.md (model/query.rs:369).
  Candidate::query().with(Candidate::poll).find(id).await
}

/// A poll's candidates in sort and name order, with their category,
/// filtered by status (`active`, `former` or `all`), category id or key,
/// and a name or title search.
pub async fn candidates_of(
  poll: &Poll,
  status: &str,
  group_id: Option<&str>,
  group_key: Option<&str>,
  search: Option<&str>,
) -> laravel::Result<Vec<Candidate>> {
  let mut query = Candidate::query()
    .with(Candidate::group)
    .filter(Candidate::poll_id.eq(&poll.id))
    .order_by(Candidate::sort)
    .order_by(Candidate::name);

  if status == "active" {
    query = query.filter(Candidate::status.eq("active"));
  } else if status == "former" {
    query = query.filter(Candidate::status.eq(poll_rules::DB_STATUS_ALIAS));
  }

  if let Some(group_id) = group_id
    && !group_id.is_empty()
  {
    query = query.filter(Candidate::candidate_group_id.eq(group_id));
  }

  if let Some(group_key) = group_key
    && !group_key.is_empty()
  {
    // TODO(port): `has_where` on a `BelongsTo<Option<_>>` relation is not in verified.md (11.5 has a `HasMany`).
    query = query.has_where(Candidate::group, CandidateGroup::key.eq(group_key));
  }

  if let Some(search) = search
    && !search.is_empty()
  {
    let term = format!("%{search}%");
    query = query.filter(Candidate::name.like(&term) | Candidate::title.like(&term));
  }

  query.get().await
}

// PORT STATUS
//   source:     app/Services/Polls/PollDirectory.php (257 lines)
//   confidence: medium
//   todos:      7
//   notes:      module of free async fns, not a singleton: ids are &str, the $columns parameters are gone (whole Poll rows; active keeps the model against DECISIONS.md because POLL_COLUMNS is every serialized Poll field), scores_on takes a Timestamp whose UTC text is the poll's local midnight (handlers::poll must pass it, voting_service already does); the inactive-poll 404 text differs from PHP as find_or_fail does (verified.md 17); each form that is not from verified.md has a TODO(port) at its call site: ModelNotFound struct literal with .into(), relation query .scope(..).pluck(..), Model::all(), query.find(key) after with, is_in(Vec<String>) on an Option<String> column, has_where on a BelongsTo<Option<_>> relation
//   review:     7 fixed, 0 rejected
