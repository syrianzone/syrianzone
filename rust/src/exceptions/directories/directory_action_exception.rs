//! Domain refusal from the directory modules (SyOfficial, Phonebook and Gov Apps).
//!
//! One exception for all three because they are structurally the same module: a string-keyed, ordered,
//! is_active-flagged record with an admin form behind it. Sharing it keeps the `http_status()` mapping in one place
//! instead of three copies that can disagree.
//!
//! Transport-agnostic, like `crate::exceptions::places::place_action_exception`: the HTTP controller maps `kind` onto
//! a status code, the MCP tool maps it onto an agent-readable sentence.

use serde_json::{Map, Value};

use crate::exceptions::domain_action_exception::DomainActionException;

pub const NOT_FOUND: &str = "not_found";

pub const ID_TAKEN: &str = "id_taken";

pub const ID_REQUIRED: &str = "id_required";

pub const CATEGORY_NOT_FOUND: &str = "category_not_found";

pub const SOCIALS_NOT_KEYED: &str = "socials_not_keyed";

pub const LINKS_NOT_KEYED: &str = "links_not_keyed";

/// `label` is the human noun for the message, e.g. `Entity`. PHP defaults it to `"Record"`: a caller that left it
/// out passes `"Record"`.
pub fn not_found(id: &str, label: &str) -> DomainActionException {
  new(
    NOT_FOUND,
    format!("No {label} exists with id {id}."),
    [("id".to_owned(), Value::from(id))].into_iter().collect(),
  )
}

/// PHP defaults `label` to `"Record"`.
pub fn id_taken(id: &str, label: &str) -> DomainActionException {
  new(
    ID_TAKEN,
    format!("The id \"{id}\" is already in use by another {label}. Choose a different id."),
    [("id".to_owned(), Value::from(id))].into_iter().collect(),
  )
}

/// PHP defaults `label` to `"Record"`.
pub fn id_required(label: &str) -> DomainActionException {
  new(ID_REQUIRED, format!("A {label} id is required and cannot be blank."), Map::new())
}

pub fn category_not_found(id: &str) -> DomainActionException {
  new(
    CATEGORY_NOT_FOUND,
    format!("No category exists with id {id}. List the categories first to see the valid ids."),
    [("id".to_owned(), Value::from(id))].into_iter().collect(),
  )
}

/// `socials` is an object keyed by platform, not a list of URLs: a list has nowhere to keep which platform each link
/// belongs to, so the public tile loses its icon and label. Refusing is what keeps the column a map.
pub fn socials_not_keyed() -> DomainActionException {
  new(
    SOCIALS_NOT_KEYED,
    concat!(
      r#"socials must be an object keyed by platform, e.g. {"facebook": "https://facebook.com/page"}. "#,
      "A plain list of links cannot say which platform each belongs to; send a map instead.",
    ),
    Map::new(),
  )
}

/// `gov_apps.links` is an object keyed by channel (`official`, `android`, `apple`), not a list of URLs: flattening it
/// to a list strips the store keys so both the public page and the admin edit form read every link back as missing.
pub fn links_not_keyed() -> DomainActionException {
  new(
    LINKS_NOT_KEYED,
    concat!(
      r#"links must be an object keyed by platform, e.g. {"official": "https://...", "android": "https://play.google.com/...", "apple": "https://apps.apple.com/..."}. "#,
      "A plain list of links cannot say which store each belongs to; send a map instead.",
    ),
    Map::new(),
  )
}

/// PORT NOTE: PHP reads `$this->kind`. The struct stores the status when it is built, so this takes the kind.
pub fn http_status(kind: &str) -> u16 {
  match kind {
    NOT_FOUND | CATEGORY_NOT_FOUND => 404,
    ID_TAKEN | SOCIALS_NOT_KEYED | LINKS_NOT_KEYED => 422,
    _ => 422,
  }
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor. The one `DomainActionException` struct also holds the
/// class name, for a `catch (DirectoryActionException $e)`, and the status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>, context: Map<String, Value>) -> DomainActionException {
  DomainActionException::new("DirectoryActionException", kind, message, context, http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/Directories/DirectoryActionException.php (109 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "DirectoryActionException"); PHP default `label = 'Record'` is an explicit argument; a catch tests `d.class == "DirectoryActionException"` (core.md section 8); a test that calls `new DirectoryActionException(kind, msg)` (tests/Feature/ApiErrorStandardizationTest.php:14, 34) builds `DomainActionException::new("DirectoryActionException", kind, msg, Map::new(), directory_action_exception::http_status(kind))`
//   review:     1 fixed, 0 rejected
