//! Domain refusal from user moderation.
//!
//! Transport-agnostic, like `place_action_exception`, `directory_action_exception` and `transit_action_exception`:
//! the controller maps `kind` to a status code, the MCP tool reports it to the agent in plain language.
//!
//! A ban is a serious action. It blocks login (AuthController), the Filament panel, MCP token use (RequireApiToken)
//! and route/place submission, so the two ways to get it wrong are refusals, not failures.

use serde_json::{Map, Value};

use crate::exceptions::domain_action_exception::DomainActionException;
use crate::support::php;

/// Superadmins are not bannable at all.
pub const TARGET_IS_SUPERADMIN: &str = "target_is_superadmin";

/// The caller (or the agent acting for it) cannot ban its own account.
pub const SELF_BAN: &str = "self_ban";

/// PORT NOTE: PHP defaults `name` to null. A caller that leaves it out passes `None`.
pub fn target_is_superadmin(name: Option<&str>) -> DomainActionException {
  // The message is the exact string the endpoint has always returned, so the HTTP contract is unchanged. The name
  // goes in `context` for callers that can surface it: the MCP tool does, the controller does not.
  // PORT NOTE: PHP `array_filter(['name' => $name])` drops a null, an empty and a "0" name.
  let mut context = Map::new();
  if let Some(name) = name.filter(|name| php::truthy_str(name)) {
    context.insert("name".to_owned(), Value::from(name));
  }

  new(TARGET_IS_SUPERADMIN, "Cannot ban a superadmin", context)
}

pub fn self_ban() -> DomainActionException {
  new(
    SELF_BAN,
    "You cannot ban your own account: a ban takes effect immediately, so it would revoke your own access on the next request. Ask another administrator.",
    Map::new(),
  )
}

/// PORT NOTE: PHP is `httpStatus(): int { return 403; }` on the instance. It takes the kind for the same shape as the
/// other subclass modules, and does not read it.
pub fn http_status(_kind: &str) -> u16 {
  403
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor. The one `DomainActionException` struct also holds the
/// class name, for a `catch (UserModerationException $e)`, and the status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>, context: Map<String, Value>) -> DomainActionException {
  DomainActionException::new("UserModerationException", kind, message, context, http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/Users/UserModerationException.php (50 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "UserModerationException"); PHP `?string $name = null` is `Option<&str>`, callers write `None` for the default; `array_filter` of the context is `php::truthy_str`
//   review:     1 fixed, 0 rejected
