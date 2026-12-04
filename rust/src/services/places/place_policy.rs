//! Which capability each Places write needs, and when a place's owner may act
//! without one.
//!
//! The same map the routes (`places_admin:<capability>`) and the MCP tools
//! use, applied inside PlaceModerationService and PlaceMergeService so every
//! caller is held to it.
//!
//! The owner of a place may edit it, manage its photos and delete it without
//! any staff capability: that is the "my places" surface. Ownership counts
//! only for a signed-in person (a browser session or a first-party token); an
//! MCP agent always needs the capability, even on its owner's own place.
//!
//! PORT NOTE: `PlacePolicy` has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure), as `poll_policy` is. `$this->policy->authorize($actor, PlacePolicy::EDIT)` is
//! `place_policy::authorize(actor, place_policy::EDIT)?`.

use crate::exceptions::action_not_allowed;
use crate::models::place::Place;
use crate::support::auth::actor::Actor;
use crate::support::permissions::permission_catalogue;

/// Approve or reject a pending place, or unpublish an approved one.
pub const APPROVE: &str = permission_catalogue::PLACES_APPROVE;

/// Edit a place's details or add a photo to it.
pub const EDIT: &str = permission_catalogue::PLACES_EDIT;

/// Rotate, replace or delete an existing photo.
pub const MODERATE_PHOTOS: &str = permission_catalogue::PLACES_MODERATE_PHOTOS;

/// Delete a place.
pub const DELETE: &str = permission_catalogue::PLACES_DELETE;

/// Errors: `ActionNotAllowed` 403 `missing`.
pub fn authorize(actor: &Actor, capability: &str) -> laravel::Result<()> {
  if !actor.can(capability) {
    return Err(action_not_allowed::missing(capability).into());
  }

  Ok(())
}

/// Allow the place's owner, or anyone holding the capability.
///
/// Errors: `ActionNotAllowed` 403 `missing`.
pub fn authorize_owner_or(actor: &Actor, place: &Place, capability: &str) -> laravel::Result<()> {
  if owns(actor, place) {
    return Ok(());
  }

  authorize(actor, capability)
}

// PORT NOTE: PHP also checks `$place->user_id !== null`. `places.user_id` is NOT NULL (create_places_table), so the
// field is an `i64` and that check has no counterpart.
fn owns(actor: &Actor, place: &Place) -> bool {
  actor.channel != Actor::CHANNEL_AGENT && actor.user.as_ref().is_some_and(|user| !user.is_banned && place.user_id == user.id)
}

// PORT STATUS
//   source:     app/Services/Places/PlacePolicy.php (69 lines)
//   confidence: high
//   todos:      0
//   notes:      a module (no singleton), the shape of poll_policy.rs: pub const APPROVE/EDIT/MODERATE_PHOTOS/DELETE re-point to permission_catalogue::PLACES_*, authorize and authorize_owner_or are sync and return laravel::Result<()>; owns reads Place::user_id (i64 in models/place.rs, a NOT NULL column) and User::is_banned
//   review:     0 fixed, 0 rejected
