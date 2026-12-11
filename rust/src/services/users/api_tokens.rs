//! Finding agent API tokens for the token admin page. Minting and revoking
//! rules live in ApiTokenIssuer and TokenIssuer.

use serde::Serialize;

use crate::models::personal_access_token::PersonalAccessToken;
use crate::models::user::User;
use crate::support::agents::token_abilities;
use crate::support::agents::token_issuer::Issued;
use crate::support::auth::sanctum;
use crate::support::php;

/// Most tokens the page lists.
pub const LIST_LIMIT: u64 = 200;

/// `{plain_text_token, abilities, dropped, expires_at}`, the return of `minted`.
#[derive(Debug, Clone, Serialize)]
pub struct Minted {
  pub plain_text_token: String,
  pub abilities: Vec<String>,
  pub dropped: Vec<String>,
  pub expires_at: Option<String>,
}

/// A token that was just minted, as the page shows it once: the plaintext
/// (only its hash is stored), the capabilities it carries, and the
/// requested ones its owner does not hold (`dropped`).
pub fn minted(issued: &Issued) -> Minted {
  Minted {
    plain_text_token: issued.token.plain_text_token.clone(),
    abilities: issued.abilities.clone(),
    dropped: issued.dropped.clone(),
    expires_at: issued.token.access_token.expires_at.as_ref().map(php::to_iso8601_string),
  }
}

/// Agent tokens, newest first, with their owner; only `owner`'s when
/// given. Mobile app sessions are not agent tokens and are left out.
///
/// PORT NOTE: the model has no `tokenable` relation (auth.md section 3), so each token comes with its owner as a
/// pair. The owner is `None` for a missing or trashed user, as the `tokenable` relation of PHP gave null.
pub async fn list(owner: Option<&User>) -> laravel::Result<Vec<(PersonalAccessToken, Option<User>)>> {
  let tokens = PersonalAccessToken::query()
    .filter(PersonalAccessToken::tokenable_type.eq(sanctum::TOKENABLE_TYPE))
    .filter(owner.map(|owner| PersonalAccessToken::tokenable_id.eq(owner.id)))
    .order_by(PersonalAccessToken::id.desc())
    .limit(LIST_LIMIT)
    .get()
    .await?;

  // `->with('tokenable:id,name,role,is_banned')`: one query for the owners of the page, before the reject as in PHP.
  // PERF(port): PHP selected four columns of the owner, this loads the whole user.
  // PORT NOTE: the caller prints only `id`, `name`, `role` and `is_banned` of the owner, as ApiTokenAdminController
  // does. The whole `User` must not be serialized (DECISIONS.md, Wire format).
  let mut ids: Vec<i64> = tokens.iter().map(|token| token.tokenable_id).collect();
  ids.sort_unstable();
  ids.dedup();
  let tokenables = if ids.is_empty() {
    Vec::new()
  } else {
    User::query().filter(User::id.is_in(ids) & User::not_trashed()).get().await?
  };

  Ok(
    tokens
      .into_iter()
      .filter(|token| !token_abilities::is_mobile_token(Some(token)))
      .map(|token| {
        let tokenable = tokenables.iter().find(|user| user.id == token.tokenable_id).cloned();

        (token, tokenable)
      })
      .collect(),
  )
}

/// A token `actor` may manage: any user's for a superadmin, otherwise
/// only their own. Someone else's token is a 404, not a 403, so ids
/// cannot be probed.
pub async fn find_manageable_or_fail(actor: &User, id: i64) -> laravel::Result<PersonalAccessToken> {
  PersonalAccessToken::query()
    .filter(PersonalAccessToken::tokenable_type.eq(sanctum::TOKENABLE_TYPE))
    .filter((!actor.is_super_admin()).then(|| PersonalAccessToken::tokenable_id.eq(actor.id)))
    .find_or_fail(id)
    .await
}

// PORT STATUS
//   source:     app/Services/Users/ApiTokens.php (73 lines)
//   confidence: medium
//   todos:      0
//   notes:      a module of free functions (no state, DECISIONS "Structure"), so ApiTokenAdminController calls crate::services::users::api_tokens::list(..) with no Inject; minted(&token_issuer::Issued) takes the PHP `$issued` array as the struct of token_issuer.rs and returns the Serialize struct Minted; list returns Vec<(PersonalAccessToken, Option<User>)>, the owner loaded with one is_in query as auth.md line 175 says, and the handler prints only id, name, role and is_banned of it; find_manageable_or_fail is a 404 through the framework's ModelNotFound; no `laravel::prelude` import, as the pilot's query files (poll_directory.rs); not from verified.md: `.find_or_fail(id)` on a filtered query (database model/query.rs:381; verified has it on the model), `.filter(bool.then(|| condition))` (Option<C>: IntoCondition, db/builder/expr.rs:1435; verified 11.5 has `option.map`), `.limit(u64 const)`, php::to_iso8601_string through `Option::map` of a fn generic over `&impl PhpDate`
//   review:     4 fixed, 0 rejected
