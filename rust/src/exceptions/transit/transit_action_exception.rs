//! Domain refusal from the transit moderation service.
//!
//! Transport-agnostic, like `crate::exceptions::places::place_action_exception` and
//! `crate::exceptions::directories::directory_action_exception`: the HTTP controller maps `kind` onto a status code,
//! the MCP tool reports it to the agent in plain language.
//!
//! These are refusals, not failures. "This draft was already approved" is a correct answer to the question, and the
//! agent should be able to recover from it by reading the draft's current state, not see a 500.

use serde_json::{Map, Value};

use crate::exceptions::domain_action_exception::DomainActionException;

/// The draft is no longer awaiting review.
pub const DRAFT_NOT_PENDING: &str = "draft_not_pending";

/// The route already holds the requested status.
pub const STATUS_UNCHANGED: &str = "status_unchanged";

/// A move was requested to the governorate the route is already in.
pub const SAME_CITY: &str = "same_city";

/// An update carried no recognisable fields.
pub const NO_CHANGES: &str = "no_changes";

/// A combine was asked for across two governorates.
pub const CROSS_CITY: &str = "cross_city";

/// A split was asked for at the first or last stop, or at a foreign stop.
pub const INVALID_SPLIT_STOP: &str = "invalid_split_stop";

/// A banned contributor tried to change a draft.
pub const CONTRIBUTOR_BANNED: &str = "contributor_banned";

/// A contributor tried to change a draft that was already approved.
pub const DRAFT_CLOSED: &str = "draft_closed";

/// An edit of a live route was moved to another governorate.
pub const LINKED_DRAFT_CITY: &str = "linked_draft_city";

/// A combine named the same route twice.
pub const SAME_ROUTE: &str = "same_route";

pub fn contributor_banned() -> DomainActionException {
  new(CONTRIBUTOR_BANNED, "تم حظر حسابك من تقديم المسارات.", Map::new())
}

pub fn draft_closed(draft_id: i64) -> DomainActionException {
  new(
    DRAFT_CLOSED,
    "تم اعتماد هذه المساهمة ولا يمكن تعديلها. اقترح تعديلاً جديداً على الخط المنشور.",
    [("draft_id".to_owned(), Value::from(draft_id))].into_iter().collect(),
  )
}

pub fn linked_draft_city(draft_id: i64) -> DomainActionException {
  new(
    LINKED_DRAFT_CITY,
    "لا يمكن نقل تعديل على خط منشور إلى محافظة أخرى.",
    [("draft_id".to_owned(), Value::from(draft_id))].into_iter().collect(),
  )
}

pub fn same_route() -> DomainActionException {
  new(SAME_ROUTE, "Choose two different routes to combine.", Map::new())
}

pub fn draft_not_pending(current_status: &str, draft_id: i64) -> DomainActionException {
  new(
    DRAFT_NOT_PENDING,
    format!("Draft #{draft_id} is already {current_status}; only a pending draft can be reviewed. Read the draft's current status before retrying."),
    [
      ("draft_id".to_owned(), Value::from(draft_id)),
      ("status".to_owned(), Value::from(current_status)),
    ]
    .into_iter()
    .collect(),
  )
}

pub fn status_unchanged(status: &str, route_id: &str) -> DomainActionException {
  new(
    STATUS_UNCHANGED,
    format!("Route {route_id} is already {status}."),
    [("route_id".to_owned(), Value::from(route_id)), ("status".to_owned(), Value::from(status))]
      .into_iter()
      .collect(),
  )
}

pub fn same_city(city_id: &str, route_id: &str) -> DomainActionException {
  new(
    SAME_CITY,
    format!("Route {route_id} already belongs to governorate {city_id}."),
    [
      ("route_id".to_owned(), Value::from(route_id)),
      ("city_id".to_owned(), Value::from(city_id)),
    ]
    .into_iter()
    .collect(),
  )
}

pub fn no_changes() -> DomainActionException {
  new(
    NO_CHANGES,
    "No fields to update. Supply at least one of: name_ar, name_en, color_index, price_new, price_old.",
    Map::new(),
  )
}

/// PORT NOTE: PHP defaults `message` to `"Routes must belong to the same city"`. A caller that leaves it out passes that text.
pub fn cross_city(message: &str) -> DomainActionException {
  new(CROSS_CITY, message, Map::new())
}

pub fn invalid_split_stop() -> DomainActionException {
  new(
    INVALID_SPLIT_STOP,
    "Invalid split stop: cannot split at start or end stop. Choose a stop that belongs to this route and has at least one stop before and after it.",
    Map::new(),
  )
}

/// PORT NOTE: PHP reads `$this->kind`. The struct stores the status when it is built, so this takes the kind.
pub fn http_status(kind: &str) -> u16 {
  match kind {
    CONTRIBUTOR_BANNED => 403,
    DRAFT_NOT_PENDING | STATUS_UNCHANGED | SAME_CITY | CROSS_CITY | INVALID_SPLIT_STOP => 400,
    _ => 422,
  }
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor. The one `DomainActionException` struct also holds the
/// class name, for a `catch (TransitActionException $e)`, and the status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>, context: Map<String, Value>) -> DomainActionException {
  DomainActionException::new("TransitActionException", kind, message, context, http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/Transit/TransitActionException.php (134 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "TransitActionException"); PHP default `message` of crossCity is an explicit argument; int arguments are i64; a test that calls `new TransitActionException(kind, msg)` builds `DomainActionException::new("TransitActionException", kind, msg, Map::new(), http_status(kind))`
//   review:     1 fixed, 0 rejected
