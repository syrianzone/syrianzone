use laravel::db::Builder;
use laravel::model::{BelongsTo, Changes, Draft, Faker, Hooks, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;

// TODO(port): calls crate::models::candidate_group::CandidateGroup, not ported yet.
use crate::models::candidate_group::CandidateGroup;
// TODO(port): calls crate::models::poll::Poll, not ported yet.
use crate::models::poll::Poll;
use crate::support::{eloquent, php};

// PORT NOTE: the column order is the MySQL order of the migrations: `legacy_id` after `id`, `x_handle` after
// `title`, the archive fields after `category`, and `candidate_group_id` last.
#[model(hooks, table = "candidates")]
pub struct Candidate {
  pub id: String,
  pub legacy_id: Option<String>,
  pub poll_id: String,
  pub name: String,
  pub title: Option<String>,
  pub x_handle: Option<String>,
  pub image_url: Option<String>,
  #[default]
  pub category: String,
  #[default]
  pub status: String,
  #[serde(serialize_with = "eloquent::date_opt")]
  pub term_started_at: Option<Date>,
  #[serde(serialize_with = "eloquent::date_opt")]
  pub term_ended_at: Option<Date>,
  pub archive_reason: Option<String>,
  pub successor_id: Option<String>,
  #[default]
  pub sort: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
  pub candidate_group_id: Option<String>,

  #[belongs_to]
  pub poll: BelongsTo<Poll>,
  #[belongs_to(foreign_key = "candidate_group_id")]
  pub group: BelongsTo<Option<CandidateGroup>>,
  #[belongs_to(foreign_key = "successor_id")]
  pub successor: BelongsTo<Option<Candidate>>,
}

// PORT NOTE: the `set` of PHP `xHandle()`. A model has no mutator, and a function in `impl Candidate` cannot share
// its name with the column constant `Candidate::x_handle`, so this is a free function that both hooks call.
fn x_handle(value: Option<&str>) -> Option<String> {
  match value {
    None => None,
    Some(value) => {
      let handle = php::trim(value).trim_start_matches('@');
      php::truthy_str(handle).then(|| handle.to_owned())
    }
  }
}

// PORT NOTE: `use HasUuids` and the `xHandle()` mutator. The framework makes no `String` key, so `creating` does
// (models.md, decision M1). PHP runs the mutator whenever the attribute is set, so each hook normalizes
// `x_handle` when the write sets it.
impl Hooks for Candidate {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);
    if let Some(handle) = draft.get(Self::x_handle).map(|value| x_handle(value.as_deref())) {
      draft.set(Self::x_handle, handle);
    }

    Ok(())
  }

  // TODO(port): `updating` and `Changes::has` are not probed (verified.md section 18, "the other hooks"). The form is
  // the framework's own (fwt/model_lifecycle.rs:37, db/model/lifecycle.rs:74 to 82 and 245).
  async fn updating(&mut self, changes: &Changes<Self>) -> laravel::Result<()> {
    if changes.has(Self::x_handle) {
      self.x_handle = x_handle(self.x_handle.as_deref());
    }

    Ok(())
  }
}

impl Candidate {
  /// Drop candidates whose category is unpublished.
  ///
  /// Shared by the public pages and the leaderboard so they cannot disagree
  /// about which candidates exist. Null-group candidates predate the grouping
  /// model; a plain whereNotIn would drop them too, because NULL NOT IN (…) is
  /// NULL rather than true.
  pub fn scope_outside_disabled_groups(query: Builder<Self>, disabled_group_ids: &[String]) -> Builder<Self> {
    if disabled_group_ids.is_empty() {
      return query;
    }

    query.filter(Self::candidate_group_id.is_null() | Self::candidate_group_id.is_not_in(disabled_group_ids.to_vec()))
  }
}

#[factory(Candidate)]
pub struct CandidateFactory;

impl CandidateFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Candidate> {
    create!(Candidate {
      poll: Poll::factory(),
      name: fake.name(),
      // PORT NOTE: Faker has no `jobTitle()`. A sentence fills the same nullable text column.
      title: fake.sentence(),
      category: "minister",
      sort: 0_i64,
    })
  }
}

// PORT STATUS
//   source:     app/Models/Candidate.php (70 lines), database/factories/CandidateFactory.php (23 lines)
//   confidence: medium
//   todos:      3
//   notes:      HasUuids and the x_handle set mutator live in Hooks (creating, and updating with Changes::has, which no probe ran: TODO); the Builder<Self> scope and the self relation BelongsTo<Option<Candidate>> are from the framework docs and source (db/builder.rs:703, fwt/model_relations.rs:101), not verified.md; callers pass the disabled ids as &[String] through a closure in .scope(..); Poll::factory() needs the #[factory(Poll)] of models/poll.rs (PollFactory.php); the factory leaves poll loaded (trap 11).
//   review:     2 fixed, 2 rejected
