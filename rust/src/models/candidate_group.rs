use laravel::db::Condition;
use laravel::model::{BelongsTo, Draft, Faker, HasMany, Hooks, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::candidate::Candidate;
use crate::models::poll::Poll;
use crate::support::eloquent;

#[model(hooks, table = "candidate_groups")]
pub struct CandidateGroup {
  pub id: String,
  pub poll_id: String,
  pub name: String,
  pub key: Option<String>,
  #[default]
  pub sort_order: i64,
  #[default]
  pub is_default: bool,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub poll: BelongsTo<Poll>,
  #[has_many]
  pub candidates: HasMany<Candidate>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for CandidateGroup {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

impl CandidateGroup {
  /// Categories a guest may see and vote in. A disabled category keeps its
  /// row, its candidates and its scores; it just drops out of every public
  /// read (tierlist tabs, leaderboard rankings, X snapshots).
  pub fn scope_active() -> Condition {
    Self::is_active.eq(true)
  }

  pub fn scope_disabled() -> Condition {
    Self::is_active.eq(false)
  }

  // PORT NOTE: `isActive()` has no function. `CandidateGroup::is_active` is already the column constant, and a
  // function of the same name does not compile. The source returns `(bool) $this->is_active`, so a caller reads
  // the field `group.is_active`.
}

#[factory(CandidateGroup)]
pub struct CandidateGroupFactory;

impl CandidateGroupFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<CandidateGroup> {
    create!(CandidateGroup {
      poll: Poll::factory(),
      name: fake.word(),
      key: fake.unique().slug(),
      sort_order: 0_i64,
      is_default: false,
    })
  }
}

// PORT STATUS
//   source:     app/Models/CandidateGroup.php (47 lines), database/factories/CandidateGroupFactory.php (23 lines)
//   confidence: high
//   todos:      0
//   notes:      HasUuids key hook (M1); isActive() is the field is_active (no function, it would clash with the column constant); scopes are Condition values, used as .filter(CandidateGroup::scope_disabled()); candidates reads candidates.candidate_group_id (Option<String>); the factory leaves poll loaded (trap 11); fake.word() is db/model/faker.rs:197 (models.md section 9); key takes a String through FillValue<Option<T>> for T (db/model/write.rs:118), as Candidate::title does.
//   review:     2 fixed, 2 rejected
