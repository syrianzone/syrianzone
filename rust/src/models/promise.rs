use std::sync::atomic::{AtomicI64, Ordering};

use laravel::db::{self, Builder, Condition, col};
use laravel::model::{BelongsTo, Deleted, Draft, Faker, HasMany, HasOne, Hooks, IntoCreate, create, factory, model, update};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::time::civil::{self, Date};
use laravel::time::{Timestamp, ZonedDateTime};
use serde::Serialize;

use crate::models::official_entity::OfficialEntity;
use crate::models::promise_co_speaker::PromiseCoSpeaker;
use crate::models::promise_governorate::PromiseGovernorate;
use crate::models::promise_report::PromiseReport;
use crate::models::promise_sector::PromiseSector;
use crate::models::promise_source::PromiseSource;
use crate::models::promise_speaker::PromiseSpeaker;
use crate::models::promise_tag::PromiseTag;
use crate::models::promise_vote::PromiseVote;
use crate::models::user::User;
use crate::support::{eloquent, facts, php};

/// A public promise made by an official. See docs/specs/promises.md.
///
/// `status` is the editorial verdict; `display_state()` adds the derived
/// `overdue` state, which is never stored: the site never judges a promise
/// broken on its own, an editor rules with a source.
// PORT NOTE: the column order is the MySQL order of the migrations: `original_deadline_date`,
// `original_deadline_wording` and `postponed_count` after `deadline_reasoning`, `version` after `review_status`.
#[model(hooks, table = "promises")]
pub struct Promise {
  pub id: String,
  pub number: Option<i64>,
  pub title: String,
  pub summary: Option<String>,
  pub quote: String,
  #[default]
  pub quote_is_verbatim: bool,
  pub speaker_id: String,
  pub speaker_title: Option<String>,
  pub institution_id: Option<String>,
  pub sector_id: Option<String>,
  #[default]
  pub is_national: bool,
  pub statement_date: Date,
  pub statement_venue: String,
  pub deadline_wording: Option<String>,
  pub deadline_date: Option<Date>,
  pub deadline_reasoning: Option<String>,
  #[serde(serialize_with = "eloquent::date_opt")]
  pub original_deadline_date: Option<Date>,
  pub original_deadline_wording: Option<String>,
  #[default]
  pub postponed_count: i64,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub target_value: Option<Decimal>,
  pub target_unit: Option<String>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub baseline_value: Option<Decimal>,
  pub baseline_note: Option<String>,
  #[default]
  pub status: String,
  pub resolved_at: Option<Date>,
  pub restates_promise_id: Option<String>,
  #[default]
  pub review_status: String,
  #[default]
  pub version: i64,
  #[default]
  pub origin: String,
  pub submitter_note: Option<String>,
  pub submitted_by: Option<i64>,
  pub reviewed_by: Option<i64>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub reviewed_at: Option<Timestamp>,
  pub rejection_reason: Option<String>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub published_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub deleted_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "speaker_id")]
  pub speaker: BelongsTo<PromiseSpeaker>,
  /// Ordered: `Promise::co_speaker_rows_order`.
  #[has_many(foreign_key = "promise_id")]
  pub co_speaker_rows: HasMany<PromiseCoSpeaker>,
  #[belongs_to(foreign_key = "institution_id")]
  pub institution: BelongsTo<Option<OfficialEntity>>,
  #[belongs_to(foreign_key = "sector_id")]
  pub sector: BelongsTo<Option<PromiseSector>>,
  /// Ordered: `Promise::sources_order`.
  #[has_many]
  pub sources: HasMany<PromiseSource>,
  /// Ordered: `Promise::updates_order`.
  // PORT NOTE: the full path, because `#[model]` makes a builder named `PromiseUpdate` in this module (models.md
  // gotcha 9).
  #[has_many]
  pub updates: HasMany<crate::models::promise_update::PromiseUpdate>,
  #[has_many]
  pub reports: HasMany<PromiseReport>,
  #[has_many]
  pub votes: HasMany<PromiseVote>,
  #[has_many]
  pub governorate_rows: HasMany<PromiseGovernorate>,
  #[has_many]
  pub tag_rows: HasMany<PromiseTag>,
  /// The earlier promise this one restates with a new deadline.
  // PORT NOTE: the filter is the SoftDeletes scope: a trashed promise reads as `None`, as in PHP (models.md section 7).
  #[belongs_to(foreign_key = "restates_promise_id", filter = Promise::not_trashed())]
  pub restates: BelongsTo<Option<Promise>>,
  /// The published promise that restated this one, if any.
  // PORT NOTE: PHP `->latest('published_at')` on a `hasOne`. `latest_of_many` skips a row whose `published_at` is
  // NULL, where PHP took it when no other row had a date (models.md section 5).
  // TODO(port): unverified by a compile: `foreign_key`, `latest_of_many = <column>` and a compound `filter` together
  // on a `has_one` to the model itself. The framework tests only `has_one(latest_of_many, filter = ..)`
  // (tests/model_filters.rs:20), and the docs show `latest_of_many = Order::placed_at` alone
  // (docs/model-relationships.md:255). Prove it with `.with(Promise::restated_by)` on SQLite and MySQL.
  #[has_one(
    foreign_key = "restates_promise_id",
    latest_of_many = Promise::published_at,
    filter = Promise::review_status.eq("published") & Promise::not_trashed()
  )]
  pub restated_by: HasOne<Option<Promise>>,
  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user reads as `None`, as in PHP.
  #[belongs_to(foreign_key = "submitted_by", filter = User::not_trashed())]
  pub submitter: BelongsTo<Option<User>>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for Promise {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

/// The one number a promise displays, and what it means: the return of `counter()`. `mode` is one of `since`,
/// `left`, `today`, `overdue`, `closed`, `took`, `early`, `ontime`, `late`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct PromiseCounter {
  pub mode: &'static str,
  pub value: Option<i64>,
}

impl Promise {
  // ***** SoftDeletes *****

  /// The SoftDeletes scope. PHP adds it to every query that has no `withTrashed()`.
  pub fn not_trashed() -> Condition {
    Self::deleted_at.is_null()
  }

  pub fn trashed(&self) -> bool {
    self.deleted_at.is_some()
  }

  /// `$promise->delete()`. PHP writes `deleted_at` and `updated_at` with no `updating` or `updated`, then fires
  /// `deleted`.
  ///
  /// TODO(port): unverified by a compile: `.quietly()` on `update!` (framework tests/queue_models.rs:129) and a
  /// `Deleted` dispatched by hand (models.md section 7).
  pub async fn trash(&mut self) -> laravel::Result<()> {
    update!(self { deleted_at: laravel::now() }).quietly().await?;
    laravel::event::dispatch(Deleted { model: self.clone() }).await
  }

  /// `$promise->restore()`. `Updated` fires, as PHP fires `updated` and `saved`.
  pub async fn restore(&mut self) -> laravel::Result<()> {
    update!(self {
      deleted_at: None::<Timestamp>
    })
    .await
  }

  // ***** Promise.php *****

  /// Countdowns are computed in Syrian time so "today" matches the reader.
  /// The timezone is the national one from resources/data/syria.json.
  pub fn timezone() -> laravel::Result<String> {
    Ok(php::value_to_string(&facts::syria()?["timezone"]))
  }

  /// The editorial statuses, from resources/data/promises.json.
  pub fn statuses() -> laravel::Result<Vec<String>> {
    facts::promise_statuses()
  }

  /// Statuses that still await a verdict, and so can become overdue.
  pub fn open_statuses() -> laravel::Result<&'static [String]> {
    Ok(&facts::promise_status_classes()?.open)
  }

  /// Verdicts that close a promise (votes freeze, `resolved_at` applies).
  pub fn closed_statuses() -> laravel::Result<&'static [String]> {
    Ok(&facts::promise_status_classes()?.closed)
  }

  /// The editorial vocabularies of a promise statement. The keys are the
  /// record's, not this model's: `resources/data/promises.json` holds them with
  /// their Arabic labels, read here through `facts`, but these constants stay
  /// as the validation mirror the console importer and the MCP tools call, so
  /// `tests/Feature/PromiseVocabularyTest.php` fails when the two disagree.
  pub const VENUES: &'static [&'static str] = &[
    "x_post",
    "facebook_post",
    "telegram_post",
    "tv_interview",
    "news_interview",
    "press_conference",
    "official_statement",
    "speech",
    "other",
  ];

  pub const REVIEW_STATUSES: &'static [&'static str] = &["pending", "published", "rejected"];

  pub const ORIGINS: &'static [&'static str] = &["editor", "public", "research"];

  /// Days before a deadline that count as "due soon" on the public page.
  pub const DUE_SOON_DAYS: i64 = 30;

  /// The tracker's scope starts with the fall of the old regime.
  pub const EARLIEST_STATEMENT_DATE: &'static str = "2024-12-08";

  // PORT NOTE: a relation definition takes no order (models.md section 3). Every load and every query of
  // `co_speaker_rows`, `sources` and `updates` applies its function:
  // `.with(Promise::sources.query(Promise::sources_order))`, `promise.sources().scope(Promise::sources_order)`.

  pub fn co_speaker_rows_order(query: Builder<PromiseCoSpeaker>) -> Builder<PromiseCoSpeaker> {
    query.order_by(PromiseCoSpeaker::sort).order_by(PromiseCoSpeaker::id)
  }

  pub fn sources_order(query: Builder<PromiseSource>) -> Builder<PromiseSource> {
    query
      .order_by(PromiseSource::is_primary.desc())
      .order_by(PromiseSource::sort)
      .order_by(PromiseSource::id)
  }

  pub fn updates_order(query: Builder<crate::models::promise_update::PromiseUpdate>) -> Builder<crate::models::promise_update::PromiseUpdate> {
    query
      .order_by(crate::models::promise_update::PromiseUpdate::happened_on)
      .order_by(crate::models::promise_update::PromiseUpdate::id)
  }

  pub fn scope_published() -> Condition {
    Self::review_status.eq("published") & Self::number.is_not_null()
  }

  /// Promises waiting in the review queue: not yet published or rejected.
  pub fn scope_in_review_queue() -> Condition {
    Self::review_status.eq("pending")
  }

  pub fn today() -> laravel::Result<ZonedDateTime> {
    Ok(laravel::now().in_tz(&Self::timezone()?)?.start_of_day()?)
  }

  /// The deadline as a Syrian-time date, or null when there is no timeframe.
  pub fn deadline(&self) -> laravel::Result<Option<ZonedDateTime>> {
    match self.deadline_date {
      Some(deadline_date) => Ok(Some(deadline_date.in_tz(&Self::timezone()?)?.start_of_day()?)),
      None => Ok(None),
    }
  }

  pub fn is_open(&self) -> laravel::Result<bool> {
    Ok(Self::open_statuses()?.contains(&self.status))
  }

  /// Whole days until the deadline (0 = due today, negative = overdue), or
  /// null when the promise has no deadline.
  pub fn days_until_deadline(&self, today: Option<&ZonedDateTime>) -> laravel::Result<Option<i64>> {
    let Some(deadline) = self.deadline()? else {
      return Ok(None);
    };

    let today = match today {
      Some(today) => today.clone(),
      None => Self::today()?,
    };

    Ok(Some(today.diff_in_days(&deadline)))
  }

  /// Whole days since the statement was made.
  pub fn days_since_statement(&self, today: Option<&ZonedDateTime>) -> laravel::Result<i64> {
    let made = self.statement_date.in_tz(&Self::timezone()?)?.start_of_day()?;

    let today = match today {
      Some(today) => today.clone(),
      None => Self::today()?,
    };

    Ok(0_i64.max(made.diff_in_days(&today)))
  }

  /// The editorial status plus the derived `overdue` state.
  pub fn display_state(&self, today: Option<&ZonedDateTime>) -> laravel::Result<String> {
    let days = self.days_until_deadline(today)?;

    if self.is_open()? && days.is_some_and(|days| days < 0) {
      return Ok("overdue".to_owned());
    }

    Ok(self.status.clone())
  }

  /// The one number a promise displays, and what it means.
  ///
  /// Open promises count down to the deadline (or up from the statement when
  /// there is none) and keep counting once overdue. Closed promises, whatever
  /// the verdict, freeze on the verdict date: how many days before or after
  /// the deadline it came (`early`, `ontime`, `late`), or, with no deadline,
  /// how long after the statement (`took`). A closed promise with no verdict
  /// date shows its state alone (`closed`).
  pub fn counter(&self, today: Option<&ZonedDateTime>) -> laravel::Result<PromiseCounter> {
    if self.is_open()? {
      let days = self.days_until_deadline(today)?;

      return Ok(match days {
        None => PromiseCounter {
          mode: "since",
          value: Some(self.days_since_statement(today)?),
        },
        Some(days) if days > 0 => PromiseCounter {
          mode: "left",
          value: Some(days),
        },
        Some(0) => PromiseCounter {
          mode: "today",
          value: Some(0),
        },
        Some(days) => PromiseCounter {
          mode: "overdue",
          value: Some(days.abs()),
        },
      });
    }

    let Some(resolved_at) = self.resolved_at else {
      return Ok(PromiseCounter { mode: "closed", value: None });
    };

    let resolved = resolved_at.in_tz(&Self::timezone()?)?;
    let deadline = self.deadline()?;

    let Some(deadline) = deadline else {
      let made = self.statement_date.in_tz(&Self::timezone()?)?;

      return Ok(PromiseCounter {
        mode: "took",
        value: Some(0_i64.max(made.diff_in_days(&resolved))),
      });
    };

    let diff = deadline.diff_in_days(&resolved);

    Ok(match diff {
      _ if diff < 0 => PromiseCounter {
        mode: "early",
        value: Some(diff.abs()),
      },
      0 => PromiseCounter { mode: "ontime", value: None },
      _ => PromiseCounter {
        mode: "late",
        value: Some(diff),
      },
    })
  }

  /// Fulfilled, but after the deadline had passed.
  pub fn was_kept_late(&self) -> bool {
    match (self.deadline_date, self.resolved_at) {
      (Some(deadline_date), Some(resolved_at)) => self.status == "fulfilled" && resolved_at.to_string() > deadline_date.to_string(),
      _ => false,
    }
  }

  /// Needs: governorate_rows.
  pub fn governorates(&self) -> Vec<String> {
    self.governorate_rows.iter().map(|row| row.governorate.clone()).collect()
  }

  /// Needs: tag_rows.
  pub fn tags(&self) -> Vec<String> {
    self.tag_rows.iter().map(|row| row.tag.clone()).collect()
  }

  /// All UUIDs linked to this promise in promise_relations in either direction.
  pub async fn related_promise_ids(&self) -> laravel::Result<Vec<String>> {
    let a: Vec<String> = db::table("promise_relations")
      .filter(col("promise_id").eq(&self.id))
      .pluck("related_promise_id")
      .await?;
    let b: Vec<String> = db::table("promise_relations")
      .filter(col("related_promise_id").eq(&self.id))
      .pluck("promise_id")
      .await?;

    // `array_values(array_unique(array_merge($a, $b)))`: the first of each id, in order.
    let mut ids: Vec<String> = Vec::new();
    for id in a.into_iter().chain(b) {
      if !ids.contains(&id) {
        ids.push(id);
      }
    }

    Ok(ids)
  }

  /// Published promises related to this one, ordered by statement date then number.
  pub async fn related_published_promises(&self) -> laravel::Result<Vec<Promise>> {
    let ids = self.related_promise_ids().await?;
    if ids.is_empty() {
      return Ok(Vec::new());
    }

    Promise::query()
      .filter(Promise::not_trashed())
      .filter(Promise::scope_published())
      .with(Promise::speaker)
      .filter(Promise::id.is_in(ids))
      .order_by(Promise::statement_date)
      .order_by(Promise::number)
      .get()
      .await
  }
}

// ***** database/factories/PromiseFactory.php *****

#[factory(Promise)]
pub struct PromiseFactory;

impl PromiseFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Promise> {
    // PORT NOTE: PHP `configure()` adds the primary source in `afterCreating`, with the id of the created promise.
    // A factory has no default callback (models.md section 9), so the definition makes the id and creates the
    // source with the promise. A caller that overrides `id` gets a source URL with the definition's id. The source
    // and the factory-made `speaker` stay loaded on the returned model, and its JSON prints both (verified.md trap
    // 11): call `.without_relations()` before serializing it.
    // TODO(port): unverified: no probe or framework test nests a `has_many` create (`sources: [PromiseSource { .. }]`)
    // in a factory definition (models.md section 9; docs/model-relationships.md shows it in a plain `create!` only).
    // Prove it with `Promise::factory().count(2).create()`: each promise has one primary source with its own
    // `promise_id`, and the URL ends with that id, on SQLite and MySQL.
    // Every promise is born with one primary source, as the editor requires.
    let id = eloquent::new_unique_id();
    let url = format!("https://example.com/source/{id}");

    create!(Promise {
      id,
      // PORT NOTE: PHP `sentence(6)` asked for about six words. `fake.sentence()` takes no count (4 to 10).
      title: fake.sentence(),
      quote: fake.paragraph(),
      quote_is_verbatim: true,
      speaker: PromiseSpeaker::factory(),
      sector_id: "electricity",
      is_national: true,
      statement_date: civil::date(2025, 6, 1),
      statement_venue: "tv_interview",
      deadline_wording: "قبل نهاية العام",
      deadline_date: laravel::time::today().plus(60.days()),
      status: "pending",
      review_status: "pending",
      origin: "editor",
      sources: [PromiseSource {
        url,
        r#type: "news_article",
        is_primary: true
      }],
    })
  }

  /// Published with the next public number. Numbers are handed out per model
  /// (not per query) so `count(n)` after `published()` gets n distinct numbers.
  pub fn published(self) -> Self {
    self.state(|promise, _| {
      promise
        .review_status("published")
        .number(Self::next_number())
        .published_at(laravel::now())
    })
  }

  fn next_number() -> i64 {
    // PORT NOTE: PHP also takes max(withTrashed number) + 1 on each call; the counter does not query (models.md,
    // decision M10). It starts above every fixed number that the tests write (2 to 999) and above the numbers of
    // `search_overrides` in resources/data/promises.json. The counter does not see numbers that other code wrote:
    // a test that calls `published()`, then publishes through PromiseModerationService (max(number) + 1), then calls
    // `published()` again gets the service's number twice and fails on the unique key of `promises.number`. A fixed
    // number above 1000, or a seeded row above the counter, can collide the same way. Such a test passes `number`.
    // `expect` stays: a state closure is a sync `Fn` that returns the builder, so it has no `Result` to return, and
    // PHP threw from the same read.
    static LAST: AtomicI64 = AtomicI64::new(1000);

    let mut last = LAST.fetch_add(1, Ordering::Relaxed) + 1;

    // Real promises with these numbers carry a hand-written search title
    // (facts::promise_search_override). A test that reaches one, which
    // depends on test order, would see that title instead of its own.
    while facts::promise_search_override(last)
      .expect("resources/data/promises.json reads")
      .is_some()
    {
      last = LAST.fetch_add(1, Ordering::Relaxed) + 1;
    }

    last
  }

  pub fn overdue(self) -> Self {
    self.state(|promise, _| promise.deadline_date(laravel::time::today().minus(10.days())))
  }

  pub fn without_deadline(self) -> Self {
    self.state(|promise, _| promise.deadline_date(None::<Date>).deadline_wording(None::<String>))
  }
}

// PORT STATUS
//   source:     app/Models/Promise.php (365 lines), database/factories/PromiseFactory.php (83 lines)
//   confidence: medium
//   todos:      3
//   notes:      HasUuids key hook; SoftDeletes by hand (the forms of models/user.rs), every read adds not_trashed(); trash() uses update!(self ..).quietly() and a hand-dispatched Deleted (TODO, as user.rs); the ordered relations co_speaker_rows, sources, updates have *_order functions (models.md section 3); restated_by is has_one with foreign_key, latest_of_many = Promise::published_at and a filter (TODO: that combination is not compiled), restates and submitter carry the SoftDeletes filter; the PromiseUpdate model is named by its full path (gotcha 9); timezone and the status lists return laravel::Result (facts readers), so is_open, display_state, counter and the day counts do too, and take `today: Option<&ZonedDateTime>`; counter returns PromiseCounter; governorates() and tags() read loaded rows (Needs: lines, the caller loads); related_promise_ids uses db::table(..).pluck; the factory makes the id and nests the primary source in create! (sources: [PromiseSource { .. }], TODO: no probe ran a nested has_many create in a factory), and leaves sources and speaker loaded; published() uses the M10 counter, which collides with a number that other code wrote (PORT NOTE).
//   review:     5 fixed, 1 rejected
