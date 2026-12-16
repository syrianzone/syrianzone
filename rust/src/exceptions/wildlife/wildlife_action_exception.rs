//! Domain refusal from the wildlife guide editor. Transport-agnostic: the MCP tools turn `kind` into an agent-readable
//! sentence, and an HTTP caller gets `http_status()`.

use serde_json::{Map, Value};

use crate::exceptions::domain_action_exception::DomainActionException;

pub const NOT_FOUND: &str = "not_found";

pub const SLUG_TAKEN: &str = "slug_taken";

pub const SLUG_CHANGED: &str = "slug_changed";

pub const INVALID: &str = "invalid";

pub const STALE: &str = "stale";

pub const NOTHING_TO_PUBLISH: &str = "nothing_to_publish";

pub const NOT_PUBLIC: &str = "not_public";

pub fn not_found(slug: &str) -> DomainActionException {
  new(
    NOT_FOUND,
    format!("No species exists with slug \"{slug}\"."),
    [("slug".to_owned(), Value::from(slug))].into_iter().collect(),
  )
}

pub fn slug_taken(slug: &str) -> DomainActionException {
  new(
    SLUG_TAKEN,
    format!("The slug \"{slug}\" is already used by another species."),
    [("slug".to_owned(), Value::from(slug))].into_iter().collect(),
  )
}

pub fn slug_changed(slug: &str) -> DomainActionException {
  new(
    SLUG_CHANGED,
    format!("The record's slug must stay \"{slug}\": a slug is the species' public URL and cannot be changed."),
    [("slug".to_owned(), Value::from(slug))].into_iter().collect(),
  )
}

/// `errors` is a list of sentences.
pub fn invalid(errors: &[String]) -> DomainActionException {
  new(
    INVALID,
    format!("The record breaks the sourcing rules: {}", errors.join(" ")),
    [("errors".to_owned(), Value::from(errors))].into_iter().collect(),
  )
}

pub fn stale(slug: &str, expected: i64, current: i64) -> DomainActionException {
  new(
    STALE,
    format!("Species \"{slug}\" changed since you read it (version {expected}, now {current}). Read it again and redo your change."),
    [
      ("slug".to_owned(), Value::from(slug)),
      ("current_version".to_owned(), Value::from(current)),
    ]
    .into_iter()
    .collect(),
  )
}

pub fn nothing_to_publish(slug: &str) -> DomainActionException {
  new(
    NOTHING_TO_PUBLISH,
    format!("Species \"{slug}\" has no draft to publish and is already public."),
    [("slug".to_owned(), Value::from(slug))].into_iter().collect(),
  )
}

pub fn not_public(slug: &str) -> DomainActionException {
  new(
    NOT_PUBLIC,
    format!("Species \"{slug}\" is not on the public site, so there is nothing to unpublish."),
    [("slug".to_owned(), Value::from(slug))].into_iter().collect(),
  )
}

/// PORT NOTE: PHP reads `$this->kind`. The struct stores the status when it is built, so this takes the kind.
pub fn http_status(kind: &str) -> u16 {
  match kind {
    NOT_FOUND => 404,
    SLUG_TAKEN | STALE | NOTHING_TO_PUBLISH | NOT_PUBLIC => 409,
    _ => 422,
  }
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor. The one `DomainActionException` struct also holds the
/// class name, for a `catch (WildlifeActionException $e)`, and the status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>, context: Map<String, Value>) -> DomainActionException {
  DomainActionException::new("WildlifeActionException", kind, message, context, http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/Wildlife/WildlifeActionException.php (86 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "WildlifeActionException"); PHP `list<string> $errors` of invalid is `&[String]`; int arguments are i64
//   review:     0 fixed, 0 rejected
