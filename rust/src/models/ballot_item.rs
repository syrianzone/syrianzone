use laravel::model::{BelongsTo, Draft, Hooks, model};

use crate::models::ballot::Ballot;
use crate::models::candidate::Candidate;
use crate::support::eloquent;

// PORT NOTE: `$timestamps = false`: the table has no timestamp columns, so the struct has no timestamp fields.
#[model(hooks, table = "ballot_items")]
pub struct BallotItem {
  pub id: String,
  pub ballot_id: String,
  pub candidate_id: String,
  pub tier: String,
  #[default]
  pub position: i64,

  #[belongs_to]
  pub ballot: BelongsTo<Ballot>,
  #[belongs_to]
  pub candidate: BelongsTo<Candidate>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
// `BallotItem::insert` runs no hook, in PHP and here: each inserted row sets its own `id` (models.md section 11,
// gotcha 17) from `eloquent::new_unique_id()`, where PHP calls `$ballot->newUniqueId()` (VotingService.php:230).
impl Hooks for BallotItem {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/BallotItem.php (17 lines)
//   confidence: high
//   todos:      0
//   notes:      HasUuids key hook (M1); no timestamp fields ($timestamps = false, the table has none); position is integer default 0 (i64, as Candidate::sort); ballot and candidate read ballot_id and candidate_id (String).
//   review:     1 fixed, 0 rejected
