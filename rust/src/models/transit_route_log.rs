use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::route::Route;
use crate::models::user::User;
use crate::support::eloquent;

#[model(table = "transit_route_logs")]
pub struct TransitRouteLog {
  pub id: i64,
  pub route_id: Option<String>,
  pub action: String,
  pub description: String,
  pub user_id: Option<i64>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user reads as `None`, as in PHP
  // (models.md section 7).
  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
  // PORT NOTE: `route_id` has no foreign key in the migration, so a log can outlive its route: the relation is `None`.
  #[belongs_to]
  pub route: BelongsTo<Option<Route>>,
}

// PORT STATUS
//   source:     app/Models/TransitRouteLog.php (25 lines)
//   confidence: medium
//   todos:      0
//   notes:      i64 key; route_id (a string, no foreign key constraint) and user_id are nullable, so both relations are BelongsTo<Option<..>>; user has filter = User::not_trashed(), a filtered belongs_to on an Option that is not in verified.md (models.md section 7, docs/model-relationships.md, the same form as models/poll.rs and models/route.rs); callers filter with has_where(TransitRouteLog::route, ..) (models.md section 5).
//   review:     1 fixed, 0 rejected
