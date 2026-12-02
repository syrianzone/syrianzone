use laravel::db::{Builder, Condition};
use laravel::model::{BelongsTo, Draft, Faker, HasMany, Hooks, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::ballot::Ballot;
use crate::models::candidate::Candidate;
use crate::models::candidate_group::CandidateGroup;
use crate::models::daily_score::DailyScore;
use crate::models::user::User;
use crate::support::{eloquent, facts, php};

// PORT NOTE: the column order is the MySQL order of the migrations: `user_id` was added last.
#[model(hooks, table = "polls")]
pub struct Poll {
  pub id: String,
  pub slug: String,
  pub title: String,
  #[default]
  pub timezone: String,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
  // Owner id is an internal delegation key (see DashboardController account
  // deletion). It must never leak on public poll reads.
  #[serde(skip)]
  pub user_id: Option<i64>,

  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
  #[has_many]
  pub candidates: HasMany<Candidate>,
  #[has_many]
  pub ballots: HasMany<Ballot>,
  #[has_many]
  pub daily_scores: HasMany<DailyScore>,
  #[has_many]
  pub groups: HasMany<CandidateGroup>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for Poll {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

impl Poll {
  /// The poll behind /tierlist. Deleting or renaming this slug 404s the
  /// tierlist pages, so store/update/destroy guard it explicitly. The slug is
  /// a shared fact (resources/data/polls.json) because the dashboard and the
  /// tier-list page compare against it in TypeScript too.
  // PORT NOTE: a missing key reads as "" here, where PHP raised an error (support/facts.rs, second PORT NOTE).
  pub fn core_slug() -> laravel::Result<String> {
    Ok(php::value_to_string(&facts::polls()?["core_slug"]))
  }

  /// The timezone a new poll starts with; the editor never exposes it.
  pub fn default_timezone() -> laravel::Result<String> {
    Ok(php::value_to_string(&facts::polls()?["default_timezone"]))
  }

  /// Timezone safe to pass to Carbon::now(). Legacy rows may hold garbage
  /// (stored before the |timezone rule existed); fall back to UTC instead
  /// of 500ing every read.
  // PORT NOTE: `in_array($tz, timezone_identifiers_list(), true)` is a lookup in the tz database of jiff
  // (support/php.rs, the form of support/php/date.rs:42). jiff ignores case and knows link names (`US/Eastern`, `GMT`,
  // `asia/damascus`), which PHP's exact list does not have, so such a stored name is kept here where PHP gave UTC.
  // The Rust `timezone` rule (services/polls/poll_rules.rs) runs the same lookup, so a name the rule accepts is safe
  // here, as in PHP. An exact list would send a poll saved through the Rust rule to UTC.
  pub fn safe_timezone(&self) -> String {
    let tz = if php::truthy_str(&self.timezone) {
      self.timezone.as_str()
    } else {
      "UTC"
    };

    if laravel::time::tz::TimeZone::get(tz).is_ok() {
      tz.to_owned()
    } else {
      "UTC".to_owned()
    }
  }

  /// Resolve a poll from a route segment that may be either its id or its
  /// slug. Every public poll endpoint accepts both; this is the one place that
  /// says how.
  pub fn scope_id_or_slug(id_or_slug: &str) -> Condition {
    Self::id.eq(id_or_slug) | Self::slug.eq(id_or_slug)
  }

  // PORT NOTE: a relation definition takes no order. Every load and every query of `groups` applies this
  // (models.md section 3): `.with(Poll::groups.query(Poll::groups_order))`, `poll.groups().scope(Poll::groups_order)`.
  // The PHP reads that rely on the order: PollController.php:71, 116 and 204 (`groups()->get()`) and
  // TierlistLeaderboard.php:87 (`groups()->active()->get()`).
  pub fn groups_order(query: Builder<CandidateGroup>) -> Builder<CandidateGroup> {
    query.order_by(CandidateGroup::sort_order)
  }
}

#[factory(Poll)]
pub struct PollFactory;

impl PollFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Poll> {
    create!(Poll {
      // PORT NOTE: PHP `sentence(3)` asked for about three words. `fake.sentence()` takes no count.
      title: fake.sentence(),
      slug: fake.unique().slug(),
      timezone: "UTC",
      is_active: true,
    })
  }
}

// PORT STATUS
//   source:     app/Models/Poll.php (88 lines), database/factories/PollFactory.php (21 lines)
//   confidence: high
//   todos:      0
//   notes:      HasUuids key hook (M1; a hooks model with a String key takes create! without id, foundation.md section 5 and tests/foundation/eloquent.rs); user_id is hidden (#[serde(skip)]); user has filter = User::not_trashed(); groups is ordered through groups_order, and PollController.php:71, 116, 204 and TierlistLeaderboard.php:87 must apply it; core_slug and default_timezone return laravel::Result<String> from facts::polls() (a missing key is "", support/facts.rs); safe_timezone checks laravel::time::tz::TimeZone::get, the CI-compiled form of support/php/date.rs:42 and the same lookup as the Rust timezone rule; scope_id_or_slug is a Condition, used as .filter(Poll::scope_id_or_slug(&value)); the factory form is verified.md 11.9.
//   review:     1 fixed, 4 rejected
