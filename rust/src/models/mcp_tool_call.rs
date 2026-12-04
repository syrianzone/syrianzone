use laravel::db::Condition;
use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::models::user::User;
use crate::support::eloquent;

#[model(table = "mcp_tool_calls")]
pub struct McpToolCall {
  pub id: i64,
  pub user_id: Option<i64>,
  pub token_id: Option<i64>,
  pub token_name: Option<String>,
  pub tool: String,
  // PORT NOTE: the agent's arguments can hold a float, so the `array` cast prints through `eloquent::array`.
  #[serde(serialize_with = "eloquent::array")]
  pub arguments: Option<Value>,
  pub outcome: String,
  pub error: Option<String>,
  pub duration_ms: Option<i64>,
  pub ip: Option<String>,
  pub user_agent: Option<String>,
  // Append-only: there is no updated_at, only created_at.
  // PORT NOTE: PHP `UPDATED_AT = null`. The model declares no `updated_at` field, so the framework stamps only
  // `created_at` (models.md section 4).
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,

  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed user reads as `None`, as in PHP
  // (models.md section 7). `user_id` has no foreign key, so a row can outlive its user: the relation is `None` too.
  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
}

impl McpToolCall {
  pub fn scope_denied() -> Condition {
    Self::outcome.eq("denied")
  }

  pub fn scope_for_tool(tool: &str) -> Condition {
    Self::tool.eq(tool)
  }
}

// PORT STATUS
//   source:     app/Models/McpToolCall.php (50 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; only created_at (PHP UPDATED_AT = null), a nullable timestamp with eloquent::timestamp_opt; user_id is nullable and unconstrained, so user is BelongsTo<Option<User>> with filter = User::not_trashed() (the form of models/poll.rs and models/transit_route_log.rs); arguments is Option<serde_json::Value> on a nullable json column with eloquent::array; duration_ms is Option<i64> on an unsigned integer; scopes are Conditions: .filter(McpToolCall::scope_denied()), .filter(McpToolCall::scope_for_tool(&tool)); no factory in PHP.
