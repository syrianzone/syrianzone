//! The abilities a Sanctum token can carry, named once.
//!
//! `mobile` marks a Flutter session: the Google-token exchange in AuthController mints it, the MCP gate refuses it,
//! and the token admin page hides it because a phone session is not an agent credential. Membership is what decides
//! that, never list identity: a token that ever carries `mobile` next to another ability is still a phone session,
//! whatever the order.

// TODO(port): crate::models::personal_access_token::PersonalAccessToken with `abilities_list()` (auth.md section 3,
// verified.md 12.4) does not exist. DECISIONS.md gives it to the foundation units, but foundation.md does not list it
// and no row of manifest.tsv writes it. Until it exists this file breaks the crate.
use crate::models::personal_access_token::PersonalAccessToken;
use crate::models::user::User;

pub const MOBILE: &str = "mobile";

pub fn is_mobile_token(token: Option<&PersonalAccessToken>) -> bool {
  token.is_some_and(|token| token.abilities_list().iter().any(|ability| ability == MOBILE))
}

/// Whether a token may authenticate this request at all.
///
/// Only two kinds of token are minted: phone sessions (`mobile`) and agent credentials (TokenIssuer, abilities =
/// capability ids). An agent token's ceiling is enforced by the MCP gate and nowhere else; on any other route the
/// guard would hand back the owner with their full rights, so a token scoped to one capability could read every
/// admin page, edit the owner's account or delete it. Agent tokens therefore authenticate only on the MCP endpoint.
/// A banned owner's token authenticates nowhere.
///
/// PORT NOTE: PHP took `(PersonalAccessToken $token, Request $request)` and read `$token->tokenable` and
/// `$request->is('mcp', 'mcp/*')` itself. Here the caller passes the loaded owner, and
/// `request.resembles("mcp") || request.resembles("mcp/*")` as `on_mcp`, the signature that auth.md section 5.4
/// fixes. For a missing owner PHP still ran this check (`tokenable?->is_banned` is false) and could answer true, but
/// Sanctum's Guard then refused the token in `supportsTokens(null)` (vendor/laravel/sanctum/src/Guard.php:46), so a
/// token without an owner never authenticated. The Rust guard must refuse it before it calls this function.
pub fn authenticates(token: &PersonalAccessToken, owner: &User, on_mcp: bool) -> bool {
  // TODO(port): confirm that `sanctum::authenticate` (auth.md section 6, src/support/auth/sanctum.rs, not written yet)
  // refuses a token whose owner is missing or soft-deleted before it calls this function.
  // TODO(port): `User::is_banned` comes with the w2 port of app/Models/User.php. The probe `User` has no such field.
  if owner.is_banned {
    return false;
  }

  is_mobile_token(Some(token)) || on_mcp
}

// PORT STATUS
//   source:     app/Support/Agents/TokenAbilities.php (46 lines)
//   confidence: medium
//   todos:      3
//   notes:      breaks the wave 0 compile: models/personal_access_token.rs (with abilities_list) has no owner in manifest.tsv, and User.is_banned arrives in w2-models-root-1; the logic matches PHP once both exist
//   review:     2 fixed, 0 rejected
