use laravel::model::{BelongsTo, Draft, HasMany, Hooks, model};
use laravel::time::Timestamp;

// TODO(port): calls crate::models::ballot_item::BallotItem, not ported yet.
use crate::models::ballot_item::BallotItem;
// TODO(port): calls crate::models::poll::Poll, not ported yet.
use crate::models::poll::Poll;
use crate::support::eloquent;

#[model(hooks, table = "ballots")]
pub struct Ballot {
  pub id: String,
  pub poll_id: String,
  #[serde(serialize_with = "eloquent::timestamp")]
  pub vote_day: Timestamp,
  pub voter_key: String,
  pub ip_hash: Option<String>,
  pub user_agent: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub poll: BelongsTo<Poll>,
  #[has_many]
  pub items: HasMany<BallotItem>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for Ballot {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/Ballot.php (17 lines)
//   confidence: high
//   todos:      2
//   notes:      HasUuids key hook (M1); vote_day is a NOT NULL timestamp with the datetime cast, so eloquent::timestamp; items reads ballot_items.ballot_id (String).
//   review:     0 fixed, 0 rejected
