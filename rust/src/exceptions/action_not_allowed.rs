//! A service refused a write because the actor lacks the capability.
//!
//! The transports check the same capability at their edge first, so in practice this fires only for a caller that
//! skipped that check: it is the service's own guarantee, not the user-facing refusal.

use serde_json::{Map, Value};

use crate::exceptions::domain_action_exception::DomainActionException;

pub const FORBIDDEN: &str = "forbidden";

pub fn missing(capability: &str) -> DomainActionException {
  new(
    FORBIDDEN,
    "ليس لديك صلاحية لتنفيذ هذا الإجراء.",
    [("capability".to_owned(), Value::from(capability))].into_iter().collect(),
  )
}

pub fn superadmin_only() -> DomainActionException {
  new(
    FORBIDDEN,
    "ليس لديك صلاحية لتنفيذ هذا الإجراء.",
    [("capability".to_owned(), Value::from("superadmin"))].into_iter().collect(),
  )
}

pub fn http_status() -> u16 {
  403
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor. The one `DomainActionException` struct also holds the
/// class name, for a `catch (ActionNotAllowed $e)`, and the status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>, context: Map<String, Value>) -> DomainActionException {
  DomainActionException::new("ActionNotAllowed", kind, message, context, http_status())
}

// PORT STATUS
//   source:     app/Exceptions/ActionNotAllowed.php (30 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "ActionNotAllowed"); throw is `return Err(action_not_allowed::missing(capability).into());`, the form of verified.md 6.5 `domain_error`
//   review:     0 fixed, 1 rejected
