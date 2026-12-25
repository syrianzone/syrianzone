//! The abilities a Sanctum token can carry, named once.
//!
//! `mobile` marks a Flutter session: the Google-token exchange in AuthController mints it, the MCP gate refuses it,
//! and the token admin page hides it because a phone session is not an agent credential. Membership is what decides
//! that, never list identity: a token that ever carries `mobile` next to another ability is still a phone session,
//! whatever the order.

use crate::models::personal_access_token::PersonalAccessToken;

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
/// `$request->is('mcp', 'mcp/*')` itself. Here the caller passes `(bool) $token->tokenable?->is_banned` as
/// `owner_is_banned` (false for a missing owner), and `request.resembles("mcp") || request.resembles("mcp/*")` as
/// `on_mcp`. auth.md section 5.4 fixed `owner: &User` in place of the bool, but `User::is_banned` arrives with the
/// wave 2 port of app/Models/User.php and this file compiles in wave 0. For a missing owner PHP could answer true
/// here, but Sanctum's Guard then refused the token in `supportsTokens(null)` (vendor/laravel/sanctum/src/Guard.php:46),
/// so a token without an owner never authenticated. The Rust guard must refuse it too.
pub fn authenticates(token: &PersonalAccessToken, owner_is_banned: bool, on_mcp: bool) -> bool {
  // TODO(port): confirm that `sanctum::authenticate` (auth.md section 6, src/support/auth/sanctum.rs, not written yet)
  // passes `owner.is_banned` here and refuses a token whose owner is missing or soft-deleted.
  if owner_is_banned {
    return false;
  }

  is_mobile_token(Some(token)) || on_mcp
}

// PORT STATUS
//   source:     app/Support/Agents/TokenAbilities.php (46 lines)
//   confidence: medium
//   todos:      1
//   notes:      authenticates takes owner_is_banned: bool, not the `owner: &User` of auth.md 5.4, because User.is_banned arrives in w2-models-root-1; models/personal_access_token.rs was written with this file (no unit owned it)
//   review:     2 fixed, 0 rejected
