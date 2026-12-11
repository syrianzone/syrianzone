//! Mints agent API tokens under a permission *ceiling* model.
//!
//! The invariant this module exists to enforce:
//!
//!   effective permission = user's live permission AND the token's abilities
//!
//! A token can therefore only ever narrow what its owner can already do. It is
//! never a grant. Two consequences fall out of that:
//!
//!  1. Abilities are clamped to the owner's own capabilities at mint time, so
//!     you cannot hand a `transit.review_drafts`-only user a token that can
//!     approve routes.
//!  2. `*` is refused outright. Sanctum's Token::can() treats `*` as "anything",
//!     and a superadmin holding a `*` token would keep that power even after the
//!     capability is removed from `users.permissions`, because the token check
//!     would pass regardless. Narrow tokens plus the live user check avoid that.
//!
//! The token check alone is never sufficient either: revoking a permission from
//! the user must take effect on the next call, without revoking the token. That
//! is why AgentAuthorizer requires both.
//!
//! PORT NOTE: a module of free functions (DECISIONS.md, Structure and names): the class has no constructor parameter
//! and no property, and no test swaps it. `app(TokenIssuer::class)->issue(..)` is `token_issuer::issue(..).await?`.

use laravel::prelude::*;

use crate::models::personal_access_token::PersonalAccessToken;
use crate::models::user::User;
use crate::support::agents::invalid_token_abilities::InvalidTokenAbilities;
use crate::support::auth::sanctum::{self, NewAccessToken};
use crate::support::permissions::permission_catalogue;
use crate::support::php;

/// Options an admin picks from when minting. Kept short and explicit: an
/// agent credential should be rotated on a schedule, not kept forever.
///
/// PORT NOTE: the PHP `array<string, int>` is a list of pairs in the same order. `array_keys(TTL_OPTIONS)` is
/// `TTL_OPTIONS.iter().map(|(ttl, _)| *ttl)`.
pub const TTL_OPTIONS: [(&str, i64); 4] = [("7d", 7), ("30d", 30), ("90d", 90), ("180d", 180)];

pub const DEFAULT_TTL: &str = "30d";

/// `array{token: NewAccessToken, abilities: array<int, string>, dropped: array<int, string>}`, the return of `issue`.
///
/// PORT NOTE: PHP returned an array shape. `$issued['token']` is `issued.token`.
#[derive(Debug, Clone)]
pub struct Issued {
  pub token: NewAccessToken,
  pub abilities: Vec<String>,
  pub dropped: Vec<String>,
}

/// Create a token for `owner`, clamped to `abilities`.
///
/// `abilities` are requested capability ids. Unknown ids are dropped; '*' fails
/// with `InvalidTokenAbilities`.
///
/// PORT NOTE: Rust has no default argument. A caller that left out `$ttl` passes `token_issuer::DEFAULT_TTL`.
pub async fn issue(owner: &User, name: &str, abilities: &[impl AsRef<str>], ttl: &str) -> laravel::Result<Issued> {
  let (accepted, dropped) = normalise(owner, abilities)?;

  // `self::TTL_OPTIONS[$ttl] ?? self::TTL_OPTIONS[self::DEFAULT_TTL]`. DEFAULT_TTL is a key of TTL_OPTIONS, so the
  // fallback 0 is never read.
  let days_for = |key: &str| TTL_OPTIONS.iter().find(|(option, _)| *option == key).map(|(_, days)| *days);
  let minutes = days_for(ttl).or_else(|| days_for(DEFAULT_TTL)).unwrap_or_default();

  let access = sanctum::create_token(owner, name, &accepted, Some(laravel::now().plus(minutes.days()).timestamp())).await?;

  Ok(Issued {
    token: access,
    abilities: accepted,
    dropped,
  })
}

/// Intersect requested abilities with the owner's live capabilities.
///
/// Returns `(accepted, dropped)`.
///
/// PORT NOTE: PHP mapped an item that is not a string to `''`, which the filter then removed. The Rust type holds
/// strings only, so that branch has nothing to do. Every caller passes strings: `UserRules::token` checks
/// `permissions.*` against the catalogue before `ApiTokenIssuer` runs, and the tests pass string lists.
pub fn normalise(owner: &User, abilities: &[impl AsRef<str>]) -> laravel::Result<(Vec<String>, Vec<String>)> {
  // `array_values(array_unique(array_filter(array_map('trim', ..), fn ($a) => $a !== '')))`: the first of each
  // duplicate keeps its place.
  let mut requested: Vec<String> = Vec::new();
  for ability in abilities
    .iter()
    .map(|ability| php::trim(ability.as_ref()))
    .filter(|ability| !ability.is_empty())
  {
    if !requested.iter().any(|seen| seen == ability) {
      requested.push(ability.to_owned());
    }
  }

  if requested.iter().any(|ability| ability == permission_catalogue::WILDCARD) {
    return Err(
      InvalidTokenAbilities {
        message: "The \"*\" wildcard cannot be used as a token ability. Select the specific capabilities the agent needs.".to_owned(),
      }
      .into(),
    );
  }

  let mut accepted = Vec::new();
  let mut dropped = Vec::new();

  for ability in requested {
    if !permission_catalogue::is_known(&ability) {
      dropped.push(ability);

      continue;
    }

    // A superadmin holds every capability, so this accepts the full
    // catalogue for them. Everyone else is capped at their own grants.
    if !owner.has_permission(&ability) {
      dropped.push(ability);

      continue;
    }

    accepted.push(ability);
  }

  Ok((accepted, dropped))
}

/// Revoke every live token for a user. Used when a human is banned, so a
/// ban is not merely advisory for agent credentials.
///
/// PORT NOTE: PHP returned the count as an `int`. The framework's delete count is a `u64`.
pub async fn revoke_all_for(owner: &User) -> laravel::Result<u64> {
  // `$owner->tokens()`: the morphMany of HasApiTokens. The app has no morph map, so the type is the class name that
  // sanctum.rs writes on every token.
  PersonalAccessToken::query()
    .filter(PersonalAccessToken::tokenable_type.eq(sanctum::TOKENABLE_TYPE) & PersonalAccessToken::tokenable_id.eq(owner.id))
    .delete()
    .await
}

// PORT STATUS
//   source:     app/Support/Agents/TokenIssuer.php (130 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free functions; issue(&User, &str, &[impl AsRef<str>], ttl: &str) -> laravel::Result<Issued> (callers pass DEFAULT_TTL for the PHP default), normalise is sync and returns laravel::Result<(Vec<String>, Vec<String>)>, revoke_all_for -> laravel::Result<u64>; TTL_OPTIONS is [(&str, i64); 4]; api_tokens::minted takes &Issued; sources: `Model::query().filter(a & b).delete()` is the where->delete and a & b rows of verified 11.5 (a laravel::Result<u64>, database model/update.rs:613), `laravel::now()` and `.timestamp()` are verified 15.4, `.plus(n.days())` of the prelude's Dates and ToSpan compiled green on a Date in the pilot's models/promise.rs and core time/dates.rs:204 has it on the ZonedDateTime of now(), `InvalidTokenAbilities { .. }.into()` is the blanket From<E: Into<anyhow::Error>> of core error.rs:452 that the DomainError .into() of verified 6.5 uses, and a type without Status is a 500 (verified 6.5)
//   review:     1 fixed, 3 rejected
