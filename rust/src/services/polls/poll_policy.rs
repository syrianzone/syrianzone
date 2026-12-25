//! Which capability each Polls write needs.
//!
//! The same map the routes (`polls_admin:<capability>`) and the MCP tools use,
//! applied inside PollEditor so every caller is held to it: creating a poll,
//! a category or a candidate is part of building a poll (`polls.create`);
//! changing them takes `polls.edit`; removing them takes `polls.delete`.
//!
//! PORT NOTE: `PollPolicy` has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure). PollEditor's `$this->policy->authorize($actor, PollPolicy::CREATE)` is
//! `poll_policy::authorize(actor, poll_policy::CREATE)?`.

use crate::exceptions::action_not_allowed;
use crate::support::auth::actor::Actor;
use crate::support::permissions::permission_catalogue;

/// Create a poll, a candidate group or a candidate.
pub const CREATE: &str = permission_catalogue::POLLS_CREATE;

/// Change a poll, a candidate group or a candidate (archive and restore included).
pub const EDIT: &str = permission_catalogue::POLLS_EDIT;

/// Delete a poll, a candidate group or a candidate.
pub const DELETE: &str = permission_catalogue::POLLS_DELETE;

/// Errors: `ActionNotAllowed` 403 `missing`.
pub fn authorize(actor: &Actor, capability: &str) -> laravel::Result<()> {
  if !actor.can(capability) {
    return Err(action_not_allowed::missing(capability).into());
  }

  Ok(())
}

// PORT STATUS
//   source:     app/Services/Polls/PollPolicy.php (37 lines)
//   confidence: high
//   todos:      0
//   notes:      a module (no singleton): pub const CREATE/EDIT/DELETE re-point to permission_catalogue::POLLS_*, authorize is sync over the sync Actor::can and returns laravel::Result<()>; the throw is the verified.md 6.5 domain_error form `Err(<thiserror type>.into())`, here over DomainActionException, through `impl<E> From<E> for Error where E: Into<anyhow::Error>` at core/error.rs:452
//   review:     0 fixed, 1 rejected
