//! Mints and rotates mobile session tokens (ability `mobile`).
//!
//! Every token carries its own `expires_at`, so a lost or leaked phone token
//! stops working on its own. The lifetime is per token rather than Sanctum's
//! global `expiration`, which would also cap agent tokens below the lifetime
//! their minting admin chose.
//!
//! PORT NOTE: the class has no constructor parameter and no property, and no test swaps it, so it is a module of free
//! functions (DECISIONS.md, Structure). `$tokens->issue(..)` and `app(MobileTokenIssuer::class)->rotate($token)` are
//! `mobile_token_issuer::issue(..).await?` and `mobile_token_issuer::rotate(&token).await?`.

use laravel::db;
use laravel::prelude::*;
use laravel::time::Timestamp;

use crate::config::sanctum::Sanctum;
use crate::models::personal_access_token::PersonalAccessToken;
use crate::models::user::User;
use crate::support::agents::token_abilities;
use crate::support::auth::sanctum::{self, NewAccessToken};

pub async fn issue(user: &User, device_name: &str) -> laravel::Result<NewAccessToken> {
  sanctum::create_token(user, device_name, &[token_abilities::MOBILE.to_owned()], Some(expires_at())).await
}

/// Replace a live mobile token with a fresh one for the same device, or
/// return null when the token was already rotated or revoked.
///
/// Deleting the old row is the gate: two overlapping refreshes of the same
/// token both authenticate, but only one DELETE can remove the row, so only
/// that request mints a replacement. The delete and the insert share a
/// transaction, so a refresh never leaves two valid tokens behind and never
/// leaves the caller with none.
pub async fn rotate(current: &PersonalAccessToken) -> laravel::Result<Option<NewAccessToken>> {
  db::transaction(async |_| {
    if PersonalAccessToken::query()
      .filter(PersonalAccessToken::id.eq(current.id))
      .delete()
      .await?
      != 1
    {
      return Ok(None);
    }

    // PORT NOTE: `$current->tokenable`, read as the `User` that the PHP `@var` names (auth.md 5.4). On the request
    // path PHP ran no query here: the Sanctum guard had loaded the owner on this same token (Guard.php:46, 50), so it
    // was never null. The Rust guard keeps no owner on the token, so this reads it again by id. The guard admitted
    // only `App\Models\User` tokens, so the type is not read. If the owner is trashed between authentication and
    // this line, PHP minted the token for the cached user, and this answers a 500 that rolls the delete back. A
    // test that calls `rotate` on a fresh token took the lazy load in PHP: the SoftDeletes scope made a trashed
    // owner null, and the `User $user` type of `issue` threw a TypeError, the same 500.
    // PERF(port): the cached `$current->tokenable` relation, one more query here.
    let Some(user) = User::find(current.tokenable_id).await?.filter(|user| !user.trashed()) else {
      return Err(laravel::Error::msg(
        "MobileTokenIssuer::issue(): Argument #1 ($user) must be of type App\\Models\\User, null given",
      ));
    };

    Ok(Some(issue(&user, &current.name).await?))
  })
  .await
}

pub fn expires_at() -> Timestamp {
  let config = laravel::config();
  let days = config.section::<Sanctum>().mobile_token_ttl_days.max(1);

  laravel::now().plus(days.days()).timestamp()
}

// PORT STATUS
//   source:     app/Services/Auth/MobileTokenIssuer.php (57 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of free functions; issue(&User, &str) -> laravel::Result<NewAccessToken> and rotate(&PersonalAccessToken) -> laravel::Result<Option<NewAccessToken>> (crate::support::auth::sanctum::NewAccessToken), expires_at() -> Timestamp; create_token is the shared sanctum.rs function with its real signature; the delete count is a u64 (auth.md 5.4, database db/query.rs:678); db::transaction(async |_| ..) that borrows `current` and returns early with Ok(None) or Err is the form of the green voting_service.rs; `.filter(..).delete()` on a model query is the form of the green pilot place_merge_service.rs:174-178, and `laravel::now().minus(30.days()).timestamp()` of the green pilot guide_leaderboard.rs:105, so `laravel::now().plus(i64.days()).timestamp()` differs only by the sibling method of the same Dates trait (core time/dates.rs:204, jiff ToSpan on i64), as CarbonImmutable::now()->addDays in the UTC app zone; rotate reads the owner again with User::find plus the hand-written soft-delete filter (the framework has no soft deletes), a PERF(port) and a PORT NOTE on the race where the owner is trashed after authentication
//   review:     1 fixed, 2 rejected
