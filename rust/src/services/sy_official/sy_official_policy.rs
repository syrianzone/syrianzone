//! Which capability each SyOfficial write needs: the same map the admin routes
//! (`syofficial_admin:<capability>`) and the MCP tools declare, applied inside
//! SyOfficialDirectoryService so every caller is held to it.
//!
//! PORT NOTE: a module of free functions. The PHP class has no constructor parameter and no property
//! (DECISIONS.md, Structure), so a class that took `SyOfficialPolicy $policy` calls these functions by path.

use serde_json::{Map, Value};

use crate::exceptions::action_not_allowed;
use crate::support::auth::actor::Actor;
use crate::support::permissions::permission_catalogue;
use crate::support::php;

pub const CREATE: &str = permission_catalogue::SYOFFICIAL_CREATE;

pub const EDIT: &str = permission_catalogue::SYOFFICIAL_EDIT;

/// Showing or hiding a category or an entity.
pub const TOGGLE: &str = permission_catalogue::SYOFFICIAL_TOGGLE;

pub const DELETE: &str = permission_catalogue::SYOFFICIAL_DELETE;

pub const REORDER: &str = permission_catalogue::SYOFFICIAL_REORDER;

/// Err: ActionNotAllowed (403) `missing`.
pub fn authorize(actor: &Actor, capability: &str) -> laravel::Result<()> {
  if !actor.can(capability) {
    return Err(action_not_allowed::missing(capability).into());
  }

  Ok(())
}

/// An edit of the row: any field but `is_active` needs EDIT, and changing
/// `is_active` needs TOGGLE. Sending the current visibility unchanged (as
/// the edit form does) needs nothing more than EDIT.
///
/// Err: ActionNotAllowed (403) `missing`.
// PORT NOTE: PHP took `Model $row` and read `$row->getAttribute('is_active')`. A model has no reader by a string
// name, so the caller passes the value: `row.is_active` of an `OfficialCategory` or an `OfficialEntity`, a `bool`
// on both.
pub fn authorize_changes(actor: &Actor, row_is_active: bool, attributes: &Map<String, Value>) -> laravel::Result<()> {
  if attributes.keys().any(|key| key != "is_active") {
    authorize(actor, EDIT)?;
  }

  if let Some(is_active) = attributes.get("is_active")
    && php::truthy(is_active) != row_is_active
  {
    authorize(actor, TOGGLE)?;
  }

  Ok(())
}

// PORT STATUS
//   source:     app/Services/SyOfficial/SyOfficialPolicy.php (57 lines)
//   confidence: high
//   todos:      0
//   notes:      module, not a singleton: callers write sy_official_policy::authorize(&actor, sy_official_policy::CREATE)? and authorize_changes(&actor, row.is_active, &attributes)?; attributes is &serde_json::Map<String, Value> (PHP array<string, mixed>), so SyOfficialDirectoryService must hold its attributes as that map; the second argument is the row's is_active bool, not the model (PORT NOTE); a refusal is Err(action_not_allowed::missing(..).into()), the DomainActionException to laravel::Error conversion that domain_action_exception.rs takes from core/error.rs:452, not from verified.md; the let chain needs edition 2024
//   review:     0 fixed, 0 rejected
