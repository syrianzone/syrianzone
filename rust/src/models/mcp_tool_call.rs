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
  // PORT NOTE: the field prints what is stored. PHP decoded the arguments with json_decode(.., true), so it stored
  // and printed `[]` for an empty map and a list for a map with the keys 0 to n-1, at the top and nested
  // (AgentAudit.php:47). A Rust writer that stores the agent's map as it is stores `{}`, and this field prints `{}`
  // where PHP printed `[]`. So support/agents/agent_audit.rs stores the PHP form (the private php_array of
  // casts/as_json_map.rs), or the syrianzone://agent/audit-trail body of mcp/resources/agent_token_resource.rs
  // differs from PHP.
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
//   notes:      i64 key; only created_at (PHP UPDATED_AT = null), a nullable timestamp with eloquent::timestamp_opt; user_id is nullable and unconstrained, so user is BelongsTo<Option<User>> with filter = User::not_trashed(), the form of models/poll.rs, which compiled in the green pilot, and the framework's tests/model_filters.rs:84 and 566 assert that a parent that fails the filter reads as None; arguments is Option<serde_json::Value> on a nullable json column with eloquent::array, and an empty map (top or nested) prints `{}` where PHP printed `[]`, so the writer in support/agents/agent_audit.rs must store the PHP form (PORT NOTE); duration_ms is Option<i64> on an unsigned integer; scopes are Conditions: .filter(McpToolCall::scope_denied()), .filter(McpToolCall::scope_for_tool(&tool)); no factory in PHP.
//   review:     1 fixed, 1 rejected
