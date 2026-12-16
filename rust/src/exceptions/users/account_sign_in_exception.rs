//! A sign-in, or a restore, refused because of how the account was deleted.

use serde_json::Map;

use crate::exceptions::domain_action_exception::DomainActionException;

/// An administrator deleted the account; only a superadmin restore reopens it.
pub const DELETED_BY_ADMIN: &str = "deleted_by_admin";

/// The account's personal data is already erased; there is nothing to restore.
pub const PURGED: &str = "purged";

pub fn deleted_by_admin() -> DomainActionException {
  new(DELETED_BY_ADMIN, "تم حذف حسابك من قبل الإدارة.")
}

pub fn purged() -> DomainActionException {
  new(PURGED, "لا يمكن استعادة هذا الحساب: حُذفت بياناته نهائياً.")
}

/// PORT NOTE: PHP reads `$this->kind`. The struct stores the status when it is built, so this takes the kind.
pub fn http_status(kind: &str) -> u16 {
  if kind == PURGED { 422 } else { 403 }
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor and its default empty `context`. The one
/// `DomainActionException` struct also holds the class name, for a `catch (AccountSignInException $e)`, and the
/// status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>) -> DomainActionException {
  DomainActionException::new("AccountSignInException", kind, message, Map::new(), http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/Users/AccountSignInException.php (32 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "AccountSignInException"); both constructors pass no context, so `new` takes none, as in poll_action_exception
//   review:     0 fixed, 0 rejected
