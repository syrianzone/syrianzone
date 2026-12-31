//! Runtime authorisation for the agent/MCP surface.
//!
//! Every check is an AND of two independent facts:
//!
//!   effective = user.has_permission(p)  AND  token can p
//!
//! The user side is read live on every call, never snapshotted onto the token.
//! That is what makes a revocation take effect immediately: removing
//! `transit.approve` from a user, or narrowing their `permission_scopes`, stops
//! their agent on the very next tool call without anyone touching the token.
//!
//! The token side only narrows further, so a token can never be the reason a
//! call succeeds.
//!
//! All functions fail closed. A missing token, a revoked token or a null user
//! denies; there is no path that returns true because a lookup came back empty.
//!
//! PORT NOTE: a module of free functions (DECISIONS, Structure and names; mcp.md section 8). PHP registered the class
//! as a container singleton, and it has no state.

use crate::models::personal_access_token::PersonalAccessToken;
use crate::models::user::User;
use crate::support::permissions::permission_catalogue;

pub fn allows(user: Option<&User>, permission: Option<&str>, token: Option<&PersonalAccessToken>) -> bool {
  let (Some(user), Some(permission)) = (user, permission) else {
    return false;
  };

  let Some(token) = real_token(token) else {
    return false;
  };

  if !token_abilities(token).iter().any(|ability| ability == permission) {
    return false;
  }

  user.has_permission(permission)
}

/// Governorate-aware variant. The scope is read live from the user, exactly
/// as the web admin does, so narrowing `permission_scopes.transit` applies
/// to agents immediately.
pub fn allows_in_city(user: Option<&User>, permission: Option<&str>, city_id: Option<&str>, token: Option<&PersonalAccessToken>) -> bool {
  if !allows(user, permission, token) {
    return false;
  }

  // `allows` answered true, so both are present.
  let (Some(user), Some(permission)) = (user, permission) else {
    return false;
  };

  user.has_permission_in_city(permission, city_id)
}

/// The capabilities this token can actually exercise right now.
///
/// Drives `shouldRegister()` on tools so a narrow token never even sees a
/// tool it would be refused on. Advertising a tool the caller cannot use
/// wastes context and invites the agent to burn turns discovering the 403.
pub fn effective_abilities(user: Option<&User>, token: Option<&PersonalAccessToken>) -> Vec<String> {
  let token = real_token(token);

  let (Some(user), Some(token)) = (user, token) else {
    return Vec::new();
  };

  let granted = token_abilities(token);

  let mut effective = Vec::new();

  for permission in permission_catalogue::all() {
    if granted.iter().any(|ability| ability == permission) && user.has_permission(permission) {
      effective.push(permission.to_owned());
    }
  }

  effective
}

pub fn can(user: Option<&User>, permission: &str, token: Option<&PersonalAccessToken>) -> bool {
  effective_abilities(user, token).iter().any(|ability| ability == permission)
}

pub fn missing(user: Option<&User>, required: &[&str], token: Option<&PersonalAccessToken>) -> Vec<String> {
  required
    .iter()
    .filter(|permission| !can(user, permission, token))
    .map(|permission| (*permission).to_owned())
    .collect()
}

/// Sanctum hands back a TransientToken when a request is authenticated by a
/// first-party session cookie instead of a bearer token. That is fine for the
/// SPA but wrong here: a cookie session is not a revocable agent
/// credential, and it would bypass the ceiling entirely. RequireApiToken
/// rejects it at the edge; this is the second lock on the same door.
///
/// PORT NOTE: PHP took `mixed $token` and kept only a `PersonalAccessToken`. The parameter type already says that
/// here (mcp.md section 8): a caller with a session and no stored token passes `None`.
fn real_token(token: Option<&PersonalAccessToken>) -> Option<&PersonalAccessToken> {
  token
}

fn token_abilities(token: &PersonalAccessToken) -> Vec<String> {
  token.abilities_list()
}

// PORT STATUS
//   source:     app/Support/Agents/AgentAuthorizer.php (135 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free functions, all sync; token is Option<&PersonalAccessToken>, lists come back as Vec<String>, missing() takes &[&str]; no framework API used
//   review:     0 fixed, 0 rejected
