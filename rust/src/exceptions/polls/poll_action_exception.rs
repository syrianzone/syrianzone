//! Domain refusal from PollEditor and VotingService. The wording is what the dashboard has always shown; the HTTP
//! status is the one the routes have always returned.

use serde_json::Map;

use crate::exceptions::domain_action_exception::DomainActionException;

pub const CORE_POLL_RENAME: &str = "core_poll_rename";

pub const CORE_POLL_DELETE: &str = "core_poll_delete";

pub const INACTIVE_DEFAULT: &str = "inactive_default";

pub const VOTING_CLOSED: &str = "voting_closed";

pub const ADDRESS_LIMIT: &str = "address_limit";

pub const GROUP_OF_ANOTHER_POLL: &str = "group_of_another_poll";

/// The core poll backs /tierlist by its slug, so it keeps it.
pub fn core_poll_rename() -> DomainActionException {
  new(CORE_POLL_RENAME, "لا يمكن إعادة تسمية الاستطلاع الأساسي.")
}

pub fn core_poll_delete() -> DomainActionException {
  new(CORE_POLL_DELETE, "لا يمكن حذف الاستطلاع الأساسي.")
}

/// "Default" is what a guest lands on, so it must be a visible category.
pub fn inactive_default() -> DomainActionException {
  new(INACTIVE_DEFAULT, "A disabled category cannot be the default one.")
}

/// A poll that is not running takes no ballots.
pub fn voting_closed() -> DomainActionException {
  new(VOTING_CLOSED, "التصويت في هذا الاستطلاع مغلق حالياً.")
}

/// Too many guest ballots from one network address in a day.
pub fn address_limit() -> DomainActionException {
  new(
    ADDRESS_LIMIT,
    "وصل عدد الأصوات من شبكتك إلى الحد اليومي. سجّل الدخول لتصوّت بحسابك، أو حاول غداً.",
  )
}

/// A candidate sits in a category of its own poll.
pub fn group_of_another_poll() -> DomainActionException {
  new(GROUP_OF_ANOTHER_POLL, "الفئة المحددة لا تتبع استطلاع هذا المرشح.")
}

/// PORT NOTE: PHP reads `$this->kind`. The struct stores the status when it is built, so this takes the kind.
pub fn http_status(kind: &str) -> u16 {
  match kind {
    VOTING_CLOSED => 409,
    ADDRESS_LIMIT => 429,
    INACTIVE_DEFAULT | GROUP_OF_ANOTHER_POLL => 422,
    _ => 403,
  }
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor and its default empty `context`. The one
/// `DomainActionException` struct also holds the class name, for a `catch (PollActionException $e)`, and the status
/// of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>) -> DomainActionException {
  DomainActionException::new("PollActionException", kind, message, Map::new(), http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/Polls/PollActionException.php (69 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "PollActionException"); throw is `return Err(poll_action_exception::voting_closed().into());`, the form of verified.md 6.5 `domain_error`
//   review:     0 fixed, 1 rejected
