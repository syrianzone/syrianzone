use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::models::user::User;
use crate::support::eloquent;

/// One write to the admin JSON API (routes/admin.php): successful, or refused
/// with a 403 (`status` tells them apart; a refusal stores no input). Written
/// by App\Http\Middleware\AuditAdminWrites; never updated.
#[model(table = "admin_audit_events")]
pub struct AdminAuditEvent {
  pub id: i64,
  pub user_id: Option<i64>,
  pub channel: String,
  pub token_id: Option<i64>,
  pub action: String,
  pub method: String,
  pub path: String,
  #[serde(serialize_with = "eloquent::array")]
  pub route_parameters: Option<Value>,
  #[serde(serialize_with = "eloquent::array")]
  pub input: Option<Value>,
  pub status: i64,
  pub ip: Option<String>,
  pub user_agent: Option<String>,
  // Append-only: there is no updated_at, only created_at.
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub created_at: Option<Timestamp>,

  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user reads as `None`, as in PHP.
  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
}

impl AdminAuditEvent {
  pub const CHANNEL_SESSION: &'static str = "session";

  pub const CHANNEL_BEARER: &'static str = "bearer";
}

// PORT STATUS
//   source:     app/Models/AdminAuditEvent.php (51 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; UPDATED_AT = null is "declare only created_at" (models.md section 4); status is i64 on an unsigned small integer; route_parameters and input are Option<serde_json::Value> with eloquent::array; user reads the nullable user_id with filter = User::not_trashed() (models.md section 7, not verified.md); the table has no foreign key on user_id, so a missing user reads as None; no factory in PHP.
//   review:     0 fixed, 0 rejected
