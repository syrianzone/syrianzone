//! The governorate (city) scope of the transit handlers.
//!
//! PORT NOTE: the PHP trait is a module of free functions (`php-to-rust.md`, `trait X` used by controllers). A handler
//! calls `checks_transit_scope::ensure_transit_city_access(&request, ..)` in place of `$this->ensureTransitCityAccess(..)`.
//!
//! PORT NOTE: `$request->user()` is `sanctum::optional_user`, as in `Actor::from_request`: every caller is on an `/api`
//! route, and a guest is `None`, never the 500 of `Auth<User>`. So the functions that read the request are async and
//! return a `laravel::Result`, and `abort(403)` is `laravel::abort!`.

use laravel::prelude::*;

use crate::models::user::User;
use crate::support::auth::sanctum;
use crate::support::permissions::permission_catalogue;

/// Abort with 403 unless the current user may exercise any of the given
/// transit capabilities in the given governorate (city). Capabilities are
/// still enforced by the transit_admin middleware; this adds the
/// governorate dimension on top.
pub async fn ensure_transit_city_access(request: &Request, city_id: Option<&str>, permissions: &[&str]) -> laravel::Result<()> {
  let user = sanctum::optional_user(request).await?;

  if !user.is_some_and(|user| user.has_any_permission_in_city(permissions, city_id)) {
    laravel::abort!(403, "لا تملك صلاحية العمل على هذه المحافظة.");
  }

  Ok(())
}

/// Same as ensure_transit_city_access but for every city that must be in
/// scope (e.g. moving a route requires access to both source and target).
pub async fn ensure_transit_cities_access(request: &Request, city_ids: &[Option<&str>], permissions: &[&str]) -> laravel::Result<()> {
  for city_id in city_ids {
    ensure_transit_city_access(request, *city_id, permissions).await?;
  }

  Ok(())
}

/// Governorate ids the current user may act on, or null when unrestricted.
/// A user that is not scoped (or has no transit capabilities) returns null.
pub async fn allowed_transit_cities(request: &Request) -> laravel::Result<Option<Vec<String>>> {
  let Some(user) = sanctum::optional_user(request).await? else {
    return Ok(Some(Vec::new()));
  };

  Ok(user.allowed_transit_cities())
}

/// Whether the user is a transit staff member limited to specific
/// governorates. Regular community members with no transit capabilities
/// (or no scope) are never treated as scoped staff.
pub fn is_scoped_transit_staff(user: Option<&User>) -> bool {
  user.is_some_and(|user| user.is_transit_scope_restricted() && user.has_any_permission(permission_catalogue::for_module("transit").as_slice()))
}

/// Studio submissions are open to the community. Scope only applies to
/// staff holding transit capabilities, so a scoped transit operator cannot
/// add/edit drafts outside their governorates while regular users keep
/// their community rights.
pub async fn ensure_studio_transit_city_access(request: &Request, city_id: Option<&str>) -> laravel::Result<()> {
  if can_act_in_transit_city(sanctum::optional_user(request).await?.as_ref(), city_id) {
    return Ok(());
  }

  laravel::abort!(403, "لا تملك صلاحية العمل على هذه المحافظة.");
}

/// The boolean form of the studio rule above, for callers that decide
/// between branches instead of aborting (the studio's draft editability).
/// Unscoped users and users without transit capabilities are never limited.
pub fn can_act_in_transit_city(user: Option<&User>, city_id: Option<&str>) -> bool {
  // PHP `! $user instanceof User || ! $this->isScopedTransitStaff($user)`.
  let Some(user) = user else {
    return true;
  };
  if !is_scoped_transit_staff(Some(user)) {
    return true;
  }

  let allowed = user.allowed_transit_cities();

  // PHP `$allowed !== null && $cityId !== null && in_array($cityId, $allowed, true)`.
  allowed.is_some_and(|allowed| city_id.is_some_and(|city_id| allowed.iter().any(|city| city == city_id)))
}

// PORT STATUS
//   source:     app/Http/Controllers/Concerns/ChecksTransitScope.php (101 lines)
//   confidence: high
//   todos:      0
//   notes:      free functions; the four that take &Request are async over sanctum::optional_user and return laravel::Result (callers add .await?; a handler with ValidRequest<T> passes input.request()), the two that take ?User are sync over Option<&User>; a guest in allowed_transit_cities is Some(vec![]) as PHP []; callers pass Some(draft.city_id.as_str()) and &[Some(a.city_id.as_str()), Some(b.city_id.as_str())] (the models hold String); permissions is a plain &[&str] (callers pass &[permission_catalogue::TRANSIT_APPROVE]), so the async fns hold only Sync data across the await
//   review:     1 fixed, 0 rejected
