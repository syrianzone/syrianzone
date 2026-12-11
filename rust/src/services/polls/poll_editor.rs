//! Every write to a poll, its candidate groups (categories) and its
//! candidates, whichever caller makes it: the dashboard's poll editor (HTTP)
//! or the MCP tools. Each write checks the actor's capability through
//! PollPolicy first, and every change that can move a ranking drops the
//! poll's cached leaderboard.
//!
//! Callers validate their own input; the attributes reaching here are already
//! checked and shaped.
//!
//! PORT NOTE: a `#[singleton]` struct because the PHP class has constructor parameters (DECISIONS.md, Structure).
//! `PollPolicy` and `TierlistLeaderboard` are modules of free functions here, so the struct holds nothing. Callers
//! take it as `Inject<PollEditor>`, or `laravel::resolve::<PollEditor>()` for PHP `app(PollEditor::class)`.
//!
//! PORT NOTE: PHP's `array $attributes` is one struct per model below, with the fillable keys that the callers send.
//! A key the array may leave out is `Sometimes`. A model is taken by value and returned, as PHP returned the instance
//! it changed.

use std::collections::HashSet;

use laravel::container::singleton;
use laravel::model::{Fill, create, update};
use laravel::prelude::*;
use laravel::time::civil::Date;
use laravel::validation::{Sometimes, invalid};

use crate::exceptions::polls::poll_action_exception;
use crate::models::candidate::Candidate;
use crate::models::candidate_group::CandidateGroup;
use crate::models::poll::Poll;
use crate::services::polls::poll_policy;
use crate::services::polls::poll_rules::GroupOrderInputGroupsItem;
use crate::services::tierlist_leaderboard;
use crate::support::auth::actor::Actor;
use crate::support::php;

// TODO(port): unverified, verified.md has fill structs only as `#[laravel::input(fills = ..)]` (10.5, 11.11). This
// `#[derive(Fill)] #[fills(M)]` outside a request, with `Sometimes` and `#[fill(skip)]` fields, is from docs/models.md
// ("Fill structs outside a request") and the derive (laravel-rust-model-macros-0.1.3/src/fill.rs), here and in the
// two structs below.

/// The `$attributes` of `create_poll` and `update_poll`: the keys of `PollRules::poll()` and `pollUpdate()`.
#[derive(Debug, Default, Fill)]
#[fills(Poll)]
pub struct PollAttributes {
  pub slug: Sometimes<String>,
  pub title: Sometimes<String>,
  /// Written by hand: a `null` cannot fill the NOT NULL column (`not_null`).
  #[fill(skip)]
  pub timezone: Sometimes<Option<String>>,
  pub is_active: Sometimes<bool>,
}

/// The `$attributes` of `create_group` and `update_group`: the keys of `PollRules::group()` and `groupUpdate()`, and
/// `is_default`, which `update_group` sets.
#[derive(Debug, Default, Fill)]
#[fills(CandidateGroup)]
pub struct GroupAttributes {
  pub poll_id: Sometimes<String>,
  pub name: Sometimes<String>,
  pub sort_order: Sometimes<i64>,
  pub is_default: Sometimes<bool>,
  pub is_active: Sometimes<bool>,
}

/// The `$attributes` of `create_candidate` and `update_candidate`: every fillable key of `Candidate`, which the HTTP
/// rules and the agent rules send between them.
#[derive(Debug, Default, Fill)]
#[fills(Candidate)]
pub struct CandidateAttributes {
  pub poll_id: Sometimes<String>,
  pub candidate_group_id: Sometimes<Option<String>>,
  pub name: Sometimes<String>,
  pub title: Sometimes<Option<String>>,
  pub x_handle: Sometimes<Option<String>>,
  pub image_url: Sometimes<Option<String>>,
  /// Written by hand: a `null` cannot fill the NOT NULL column (`not_null`).
  #[fill(skip)]
  pub category: Sometimes<Option<String>>,
  pub sort: Sometimes<i64>,
  pub status: Sometimes<String>,
  /// Written by hand: the text goes through the `date` cast (`date_attribute`).
  #[fill(skip)]
  pub term_started_at: Sometimes<Option<String>>,
  /// Written by hand: the text goes through the `date` cast (`date_attribute`).
  #[fill(skip)]
  pub term_ended_at: Sometimes<Option<String>>,
  pub archive_reason: Sometimes<Option<String>>,
  pub successor_id: Sometimes<Option<String>>,
}

#[singleton]
#[derive(Debug)]
pub struct PollEditor;

impl PollEditor {
  // ***** polls *****

  /// Errors: `ActionNotAllowed` 403 `missing`.
  pub async fn create_poll(&self, actor: &Actor, attributes: PollAttributes) -> laravel::Result<Poll> {
    poll_policy::authorize(actor, poll_policy::CREATE)?;

    // PORT NOTE: `id` is not in `Poll::$fillable`, so PHP dropped `'id' => (string) Str::uuid()` and HasUuids made the
    // key. The model's `creating` hook does the same. `fresh()` is gone: the create returns the row as stored, with
    // the columns the database fills (models.md section 6).
    let timezone = not_null(&attributes.timezone, "timezone")?;
    // TODO(port): unverified, the create builder with setters and then `.fill(..)` is from docs/models.md ("Building a
    // create in steps") and laravel-rust-database-0.1.3/src/model/create.rs:118, not from verified.md, here and in
    // `create_candidate`. A later value for a column replaces an earlier one (model/write.rs:323), so a sent key wins
    // over the default, as in PHP's spread.
    let mut create = Poll::create().timezone(Poll::default_timezone()?).is_active(true).fill(attributes);
    if let Sometimes::Present(timezone) = timezone {
      create = create.timezone(timezone);
    }

    create.await
  }

  /// Errors: `ActionNotAllowed` 403 `missing`, `PollActionException` 403 `core_poll_rename`.
  pub async fn update_poll(&self, actor: &Actor, mut poll: Poll, attributes: PollAttributes) -> laravel::Result<Poll> {
    poll_policy::authorize(actor, poll_policy::EDIT)?;

    // Renaming the core poll away breaks /tierlist (it is looked up by
    // slug), the same way deleting it would.
    let core_slug = Poll::core_slug()?;
    if poll.slug == core_slug && attributes.slug.present().is_some_and(|slug| *slug != core_slug) {
      return Err(poll_action_exception::core_poll_rename().into());
    }

    let timezone = not_null(&attributes.timezone, "timezone")?;
    // TODO(port): unverified, `model.update().fill(..)` and its setters are from docs/models.md ("Building an update in
    // steps") and laravel-rust-database-0.1.3/src/model/update.rs:97, not from verified.md, here and in
    // `update_candidate`.
    let mut update = poll.update().fill(attributes);
    if let Sometimes::Present(timezone) = timezone {
      update = update.timezone(timezone);
    }
    update.await?;

    Ok(poll)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`, `PollActionException` 403 `core_poll_delete`.
  pub async fn delete_poll(&self, actor: &Actor, poll: Poll) -> laravel::Result<()> {
    poll_policy::authorize(actor, poll_policy::DELETE)?;

    if poll.slug == Poll::core_slug()? {
      return Err(poll_action_exception::core_poll_delete().into());
    }

    poll.delete().await
  }

  // ***** candidate groups (categories) *****

  /// PHP `array{poll_id: string, name: string}`.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`.
  pub async fn create_group(&self, actor: &Actor, attributes: GroupAttributes) -> laravel::Result<CandidateGroup> {
    poll_policy::authorize(actor, poll_policy::CREATE)?;

    // PHP reads `$attributes['poll_id']` without `??`, so a create without it failed.
    let poll_id = attributes.poll_id.present().cloned().or_abort(500)?;
    let sort_order = CandidateGroup::query()
      .filter(CandidateGroup::poll_id.eq(&poll_id))
      .max::<i64>(CandidateGroup::sort_order)
      .await?
      .unwrap_or(-1)
      + 1;
    // TODO(port): unverified, verified.md 11.11 spreads a fill struct that has no field of the same name. The macro
    // fills `..attributes` first and sets `sort_order` after it (laravel-rust-model-macros-0.1.3/src/write.rs:153), so
    // the computed value wins, as in PHP.
    let group = create!(CandidateGroup { sort_order, ..attributes }).await?;

    self.forget_leaderboard(Some(group.poll_id.as_str())).await?;

    // PORT NOTE: no `fresh()`, as in `create_poll`.
    Ok(group)
  }

  /// Rename, reorder, or enable/disable a category.
  ///
  /// `is_active = false` is the non-destructive alternative to deleting it:
  /// the category and its candidates stay, but it leaves the public tierlist,
  /// the leaderboard and the vote path. A disabled category also stops being
  /// the default one, since "default" means "what a guest lands on".
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`.
  pub async fn update_group(&self, actor: &Actor, mut group: CandidateGroup, mut attributes: GroupAttributes) -> laravel::Result<CandidateGroup> {
    poll_policy::authorize(actor, poll_policy::EDIT)?;

    // PORT NOTE: PHP compared the validated input with `=== false`, so `0` and `"0"`, which the `boolean` rule passes
    // through as sent, disabled the group and kept `is_default`. The field is a `bool` here, so they clear it too, and
    // so do the texts `false`, `off` and `no`, which PHP refused with a 422 (poll_rules.rs).
    // TODO(port): new behavior on a write path that DECISIONS.md does not accept. The coordinator accepts it there next
    // to the bool spellings, or the handler passes whether the sent value was JSON `false`.
    if matches!(attributes.is_active, Sometimes::Present(false)) {
      attributes.is_default = Sometimes::Present(false);
    }

    update!(group { ..attributes }).await?;

    self.forget_leaderboard(Some(group.poll_id.as_str())).await?;

    Ok(group)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`.
  pub async fn delete_group(&self, actor: &Actor, group: CandidateGroup) -> laravel::Result<()> {
    poll_policy::authorize(actor, poll_policy::DELETE)?;

    let poll_id = group.poll_id.clone();
    group.delete().await?;

    self.forget_leaderboard(Some(poll_id.as_str())).await
  }

  /// PHP `list<array{id: string, sort_order: int}>`, the shape of the validated `groups` items, so the handler
  /// passes them as they are.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, a 422 on `groups`.
  pub async fn reorder_groups(&self, actor: &Actor, order: &[GroupOrderInputGroupsItem]) -> laravel::Result<()> {
    poll_policy::authorize(actor, poll_policy::EDIT)?;

    let mut poll_ids = CandidateGroup::query()
      .filter(CandidateGroup::id.is_in(order.iter().map(|item| item.id.clone()).collect::<Vec<String>>()))
      .pluck(CandidateGroup::poll_id)
      .await?;
    let mut seen = HashSet::new();
    poll_ids.retain(|poll_id| seen.insert(poll_id.clone()));

    if poll_ids.len() > 1 {
      invalid!(groups => "All groups must belong to the same poll.");
    }

    for item in order {
      update!(CandidateGroup::query().filter(CandidateGroup::id.eq(&item.id)) {
        sort_order: item.sort_order
      })
      .await?;
    }

    self.forget_leaderboard(poll_ids.first().map(String::as_str)).await
  }

  /// Errors: `ActionNotAllowed` 403 `missing`, `PollActionException` 422 `inactive_default`.
  pub async fn set_default_group(&self, actor: &Actor, mut group: CandidateGroup) -> laravel::Result<CandidateGroup> {
    poll_policy::authorize(actor, poll_policy::EDIT)?;

    if !group.is_active {
      return Err(poll_action_exception::inactive_default().into());
    }

    update!(CandidateGroup::query().filter(CandidateGroup::poll_id.eq(&group.poll_id)) {
      is_default: false
    })
    .await?;
    // PORT NOTE: source looks wrong. For the group that is already the default, the model in hand still says
    // `is_default = true`, so this write changes nothing and runs no query, in PHP and here: the bulk write above
    // leaves the poll without a default.
    update!(group { is_default: true }).await?;

    self.forget_leaderboard(Some(group.poll_id.as_str())).await?;

    Ok(group)
  }

  // ***** candidates *****

  /// A candidate, with the defaults every caller has always used unless it
  /// passes its own (`category`, `sort`). `attributes` must include `poll_id`.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, `PollActionException` 422 `group_of_another_poll`.
  pub async fn create_candidate(&self, actor: &Actor, attributes: CandidateAttributes) -> laravel::Result<Candidate> {
    poll_policy::authorize(actor, poll_policy::CREATE)?;
    self
      .assert_group_of_poll(
        attributes.candidate_group_id.present().and_then(Option::as_deref),
        attributes.poll_id.present().map(String::as_str),
      )
      .await?;

    // PORT NOTE: `id` is not in `Candidate::$fillable`, so PHP dropped `'id' => (string) Str::uuid()` (and the `id`
    // that CreatePollCandidateTool passes) and HasUuids made the key. The model's `creating` hook does the same.
    let category = not_null(&attributes.category, "category")?;
    let term_started_at = date_attribute(&attributes.term_started_at)?;
    let term_ended_at = date_attribute(&attributes.term_ended_at)?;
    let mut create = Candidate::create().category("minister").sort(0_i64).fill(attributes);
    if let Sometimes::Present(category) = category {
      create = create.category(category);
    }
    if let Sometimes::Present(term_started_at) = term_started_at {
      create = create.term_started_at(term_started_at);
    }
    if let Sometimes::Present(term_ended_at) = term_ended_at {
      create = create.term_ended_at(term_ended_at);
    }
    let candidate = create.await?;

    self.forget_leaderboard(Some(candidate.poll_id.as_str())).await?;

    // PORT NOTE: no `fresh()`, as in `create_poll`.
    Ok(candidate)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`, `PollActionException` 422 `group_of_another_poll`.
  pub async fn update_candidate(&self, actor: &Actor, mut candidate: Candidate, attributes: CandidateAttributes) -> laravel::Result<Candidate> {
    poll_policy::authorize(actor, poll_policy::EDIT)?;
    self
      .assert_group_of_poll(
        attributes.candidate_group_id.present().and_then(Option::as_deref),
        Some(candidate.poll_id.as_str()),
      )
      .await?;

    let category = not_null(&attributes.category, "category")?;
    let term_started_at = date_attribute(&attributes.term_started_at)?;
    let term_ended_at = date_attribute(&attributes.term_ended_at)?;
    let mut update = candidate.update().fill(attributes);
    if let Sometimes::Present(category) = category {
      update = update.category(category);
    }
    if let Sometimes::Present(term_started_at) = term_started_at {
      update = update.term_started_at(term_started_at);
    }
    if let Sometimes::Present(term_ended_at) = term_ended_at {
      update = update.term_ended_at(term_ended_at);
    }
    update.await?;

    self.forget_leaderboard(Some(candidate.poll_id.as_str())).await?;

    Ok(candidate)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`.
  pub async fn delete_candidate(&self, actor: &Actor, candidate: Candidate) -> laravel::Result<()> {
    poll_policy::authorize(actor, poll_policy::DELETE)?;

    let poll_id = candidate.poll_id.clone();
    candidate.delete().await?;

    self.forget_leaderboard(Some(poll_id.as_str())).await
  }

  /// Archive a candidate who left office. The term ends today unless given,
  /// and a named successor whose term has no start yet starts it that day.
  ///
  /// PHP's defaults (`null`) are `None` at the call.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`.
  pub async fn archive_candidate(
    &self,
    actor: &Actor,
    mut candidate: Candidate,
    term_ended_at: Option<&str>,
    reason: Option<&str>,
    successor_id: Option<&str>,
  ) -> laravel::Result<Candidate> {
    poll_policy::authorize(actor, poll_policy::EDIT)?;

    // PORT NOTE: PHP kept the text, and the `date` cast parsed it at each write. This parses it once.
    let term_end = match term_ended_at {
      Some(term_ended_at) => date_cast(term_ended_at)?,
      None => laravel::time::today(),
    };

    update!(candidate {
      status: "archived",
      term_ended_at: term_end,
      archive_reason: reason,
      successor_id,
    })
    .await?;

    if let Some(successor_id) = successor_id
      && !successor_id.is_empty()
    {
      let successor = Candidate::find(successor_id).await?;
      if let Some(mut successor) = successor
        && successor.term_started_at.is_none()
      {
        update!(successor { term_started_at: term_end }).await?;
      }
    }

    self.forget_leaderboard(Some(candidate.poll_id.as_str())).await?;

    candidate.fresh().await?.or_abort(500)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`.
  pub async fn restore_candidate(&self, actor: &Actor, mut candidate: Candidate) -> laravel::Result<Candidate> {
    poll_policy::authorize(actor, poll_policy::EDIT)?;

    update!(candidate {
      status: "active",
      term_ended_at: None::<Date>,
      archive_reason: None::<String>,
      successor_id: None::<String>,
    })
    .await?;

    self.forget_leaderboard(Some(candidate.poll_id.as_str())).await?;

    candidate.fresh().await?.or_abort(500)
  }

  /// A candidate's category must be one of its own poll's: another poll's
  /// category would file the candidate under a board it is not on.
  ///
  /// Errors: `PollActionException` 422 `group_of_another_poll`.
  async fn assert_group_of_poll(&self, group_id: Option<&str>, poll_id: Option<&str>) -> laravel::Result<()> {
    let group_id = match group_id {
      None | Some("") => return Ok(()),
      Some(group_id) => group_id,
    };

    // PHP `where('poll_id', null)` is `whereNull`, which no row meets: the column is NOT NULL.
    let exists = match poll_id {
      Some(poll_id) => {
        CandidateGroup::query()
          .filter(CandidateGroup::id.eq(group_id) & CandidateGroup::poll_id.eq(poll_id))
          .exists()
          .await?
      }
      None => false,
    };

    if !exists {
      return Err(poll_action_exception::group_of_another_poll().into());
    }

    Ok(())
  }

  /// The leaderboard payload is cached per poll and status for a minute. A
  /// change to a category or a candidate has to drop it, or the old ranks
  /// would show until the TTL expires.
  async fn forget_leaderboard(&self, poll_id: Option<&str>) -> laravel::Result<()> {
    let Some(poll_id) = poll_id else {
      return Ok(());
    };

    let poll = Poll::find(poll_id).await?;

    if let Some(poll) = poll {
      tierlist_leaderboard::forget_cache(&poll).await?;
    }

    Ok(())
  }
}

/// PORT NOTE: source looks wrong. The rules let `null` into `timezone` and `category` (`nullable`), but both columns
/// are NOT NULL, so PHP's insert or update failed in the database and the request answered 500. A `String` column
/// cannot take the `null`, so the port fails the same way before the write.
fn not_null(value: &Sometimes<Option<String>>, column: &str) -> laravel::Result<Sometimes<String>> {
  match value {
    Sometimes::Missing => Ok(Sometimes::Missing),
    Sometimes::Present(Some(text)) => Ok(Sometimes::Present(text.clone())),
    Sometimes::Present(None) => Err(laravel::Error::msg(format!("Column '{column}' cannot be null"))),
  }
}

/// The `date` cast of `Candidate` on assignment (`asDateTime`): a non-numeric text read as `Carbon::parse` reads it, in
/// the application timezone (UTC), stored as the date of the text's own wall clock.
///
/// PORT NOTE: a numeric text was a Unix timestamp in PHP (HasAttributes.php:1583) and is an error here
/// (`php::parse_date_in`). The Rust `date` rule takes ISO dates only, so the HTTP and MCP callers cannot send one.
///
/// PORT NOTE: an empty text is an error here. PHP's cast skipped a falsy value and wrote `""` as it was, which MySQL
/// refused for a DATE column.
fn date_cast(text: &str) -> laravel::Result<Date> {
  Ok(php::parse_date_in(text, "UTC")?.date())
}

/// `date_cast` over a key that the attributes may leave out or send as `null`.
fn date_attribute(value: &Sometimes<Option<String>>) -> laravel::Result<Sometimes<Option<Date>>> {
  match value {
    Sometimes::Missing => Ok(Sometimes::Missing),
    Sometimes::Present(None) => Ok(Sometimes::Present(None)),
    Sometimes::Present(Some(text)) => Ok(Sometimes::Present(Some(date_cast(text)?))),
  }
}

// PORT STATUS
//   source:     app/Services/Polls/PollEditor.php (341 lines)
//   confidence: medium
//   todos:      5
//   notes:      #[singleton] unit struct taken as Inject<PollEditor> (the form of published_routes.rs); every method is async, takes &Actor and returns laravel::Result, models go in by value and come back; PHP arrays are PollAttributes, GroupAttributes, CandidateAttributes (#[derive(Fill)] #[fills(M)] with Sometimes fields; timezone, category and the term dates are #[fill(skip)] and written by hand), reorder_groups takes &[poll_rules::GroupOrderInputGroupsItem], archive_candidate takes Option<&str> x3; not from verified.md but the framework docs and its own tests (tests/models.rs, model_lifecycle.rs): #[derive(Fill)] outside a request with #[fill(skip)] and Sometimes, Model::create() and model.update() builders with column setters and .fill(..), update!(m { ..attributes }) by value, max::<i64> on a filtered model query, model.fresh(), Option::or_abort(500) (prelude, as contributor.rs), php::parse_date_in(..)?.date() (jiff ZonedDateTime::date); create keeps the stored row in place of fresh() (models.md section 6); TODO(port) marks the derive(Fill) structs, the create and update builders with .fill(..), and create! with a field that the spread struct also has; max::<i64> over the INT sort_order is the decode path of the verified max::<i32> (i32 decodes through i64, database row.rs:393); update_group clears is_default for 0 and "0" too (TODO, needs a coordinator decision)
//   review:     4 fixed, 1 rejected
