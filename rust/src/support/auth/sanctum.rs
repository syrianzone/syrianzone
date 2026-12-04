//! API tokens in the Laravel Sanctum format. Shared file with no PHP source of ours (DECISIONS.md, shared files): each
//! function is a port of `vendor/laravel/sanctum/src` 4.3.3 (`Guard.php`, `PersonalAccessToken.php`,
//! `HasApiTokens.php`, `NewAccessToken.php`, `Http/Middleware/EnsureFrontendRequestsAreStateful.php`).
//!
//! The plain token that a client holds is `<id>|<prefix><40 letters and digits><crc32b of the 40, 8 hex digits>`. The
//! `token` column holds the lowercase hex SHA-256 of everything after the first `|`. The tokens that the PHP app
//! minted keep working as they are.

use laravel::auth::RequestGuard;
use laravel::container::singleton;
use laravel::context;
use laravel::db;
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::time::Timestamp;

use crate::config::sanctum::Sanctum;
use crate::models::personal_access_token::PersonalAccessToken;
use crate::models::user::User;
use crate::support::agents::token_abilities;
use crate::support::php;

/// What Sanctum stores in `tokenable_type` for a user. The app has no morph map.
pub const TOKENABLE_TYPE: &str = "App\\Models\\User";

const CURRENT_ACCESS_TOKEN: &str = "sanctum.current_access_token";

/// The hosts of `config/sanctum.php` `stateful` when `SANCTUM_STATEFUL_DOMAINS` is unset.
const STATEFUL_DEFAULTS: [&str; 5] = ["localhost", "localhost:3000", "127.0.0.1", "127.0.0.1:8000", "::1"];

/// `Sanctum::$currentRequestHostPlaceholder`.
const CURRENT_REQUEST_HOST_PLACEHOLDER: &str = "__SANCTUM_CURRENT_REQUEST_HOST__";

/// Sanctum's `NewAccessToken`: `->accessToken` and `->plainTextToken`.
#[derive(Debug, Clone)]
pub struct NewAccessToken {
  pub access_token: PersonalAccessToken,
  pub plain_text_token: String,
}

/// The `sanctum` guard of `Guard::__invoke`: the session user first, then the bearer token.
#[singleton]
pub struct SanctumGuard;

impl RequestGuard for SanctumGuard {
  type User = User;

  async fn user(&self, request: &Request) -> laravel::Result<Option<User>> {
    // config('sanctum.guard') is ['web']: the session user wins over a bearer token. `request.user()` without a
    // session is a 500 (verified.md 12.5), so the session test comes first.
    if request.session().is_ok()
      && let Some(user) = request.user::<User>().await?
    {
      return Ok(Some(user));
    }

    Ok(resolve(request).await?.map(|(_, user)| user))
  }
}

/// The token branch of `Guard::__invoke`: the token of the request and its owner, or `None`. It makes the token the
/// current access token, as `withAccessToken` did.
pub async fn resolve(request: &Request) -> laravel::Result<Option<(PersonalAccessToken, User)>> {
  let Some(bearer) = bearer_token(request) else {
    return Ok(None);
  };

  let Some((token, user)) = authenticate(bearer, request.resembles("mcp") || request.resembles("mcp/*")).await? else {
    return Ok(None);
  };

  // PORT NOTE: `$accessToken->tokenable->withAccessToken($accessToken)`. A Rust user holds no token, so the id of the
  // token goes to the request context and `current_access_token` reads it. Only the id: hidden context values travel
  // into queued jobs, so the plain token must never go here. For the same reason a job that a token request
  // dispatches reads this token from `current_access_token()`, where the PHP job had a user without a token. No job
  // of the app calls it.
  context::add_hidden(CURRENT_ACCESS_TOKEN, token.id);

  Ok(Some((token, user)))
}

/// `Request::bearerToken()` of Laravel PHP, which `Guard::getTokenFromRequest` reads: the text after the last
/// `Bearer ` of the `Authorization` header, in any letter case, not trimmed, cut at the first comma.
///
/// PORT NOTE: not the framework's `request.bearer_token()`. That one wants the scheme at the start of the header,
/// trims the token and keeps a comma, so `Bearer 5|abc,x`, `Basic zz, Bearer 5|abc` and `Bearer  5|abc` (two spaces)
/// gave another answer than PHP. A header that is not visible ASCII is `None` in `request.header`: PHP read its bytes.
fn bearer_token(request: &Request) -> Option<String> {
  let header = request.header("authorization").unwrap_or_default();

  // `strripos($header, 'Bearer ')`. ASCII lowercase keeps every byte offset.
  let position = header.to_ascii_lowercase().rfind("bearer ")?;
  let header = &header[position + 7..];

  // `str_contains($header, ',') ? strstr($header, ',', true) : $header`.
  Some(header.split_once(',').map_or(header, |(before, _)| before).to_owned())
}

/// `Guard::__invoke` after `getTokenFromRequest`. One lookup and one `last_used_at` write for each request, however
/// often it is asked: PHP's guard kept its user for the request.
///
/// PORT NOTE: `on_mcp` is `$request->is('mcp', 'mcp/*')` of `TokenAbilities::authenticates`, which PHP ran through
/// `Sanctum::authenticateAccessTokensUsing` (AppServiceProvider.php:75). It is an argument because the memo of
/// `#[laravel::once]` is keyed by owned values.
#[laravel::once]
async fn authenticate(bearer: String, on_mcp: bool) -> laravel::Result<Option<(PersonalAccessToken, User)>> {
  let Some(mut token) = find_token(&bearer).await? else {
    return Ok(None);
  };

  // `isValidAccessToken`. PORT NOTE: `hasValidProvider` passes always (the guard has no provider). A row whose
  // `tokenable_type` is not the user class had no `HasApiTokens` owner in PHP and failed `supportsTokens`.
  if expired(&token) || token.tokenable_type != TOKENABLE_TYPE {
    return Ok(None);
  }

  // `supportsTokens($accessToken->tokenable)`. Eloquent's `tokenable` relation applied the SoftDeletes scope: a
  // trashed or missing owner does not authenticate.
  let Some(user) = User::find(token.tokenable_id).await?.filter(|user| !user.trashed()) else {
    return Ok(None);
  };

  if !token_abilities::authenticates(&token, user.is_banned, on_mcp) {
    return Ok(None);
  }

  // PORT NOTE: `event(new TokenAuthenticated($accessToken))` has no listener in the app. It is not dispatched.
  // `updateLastUsedAt`. PORT NOTE: PHP restored the "modified records" state of the connection after this write, so
  // the request did not stick to the writer. The app has one database connection.
  update!(token {
    last_used_at: laravel::now()
  })
  .await?;

  Ok(Some((token, user)))
}

/// `PersonalAccessToken::findToken` with the format test of `Guard::isValidBearerToken`.
async fn find_token(bearer: &str) -> laravel::Result<Option<PersonalAccessToken>> {
  let Some((id, plain)) = bearer.split_once('|') else {
    // PHP `! empty($token)`: `"0"` is empty.
    if bearer.is_empty() || bearer == "0" {
      return Ok(None);
    }

    return PersonalAccessToken::first_where(PersonalAccessToken::token.eq(php::sha256_hex(bearer))).await;
  };

  // `ctype_digit($id) && ! empty($token)`.
  if id.is_empty() || !id.bytes().all(|byte| byte.is_ascii_digit()) || plain.is_empty() || plain == "0" {
    return Ok(None);
  }
  // An id past the range of the column finds no row in PHP.
  let Ok(id) = id.parse::<i64>() else {
    return Ok(None);
  };

  let token = PersonalAccessToken::find(id).await?;

  Ok(token.filter(|token| php::hash_equals(&token.token, &php::sha256_hex(plain))))
}

/// The two time tests of `Guard::isValidAccessToken`: the global `sanctum.expiration` and the token's `expires_at`.
///
/// PORT NOTE: a NULL `created_at` counts as not expired. PHP failed on it. Sanctum always writes the column.
fn expired(token: &PersonalAccessToken) -> bool {
  let config = laravel::config();
  let now = laravel::now().timestamp();

  // `! $this->expiration || $accessToken->created_at->gt(now()->subMinutes($this->expiration))`.
  let past_expiration = config
    .section::<Sanctum>()
    .expiration
    .is_some_and(|minutes| token.created_at.is_some_and(|at| at.plus(minutes.minutes()) <= now));

  // `! $accessToken->expires_at || ! $accessToken->expires_at->isPast()`.
  past_expiration || token.expires_at.is_some_and(|at| at < now)
}

/// `$user->currentAccessToken()` when it is a `PersonalAccessToken`: `None` for a session user and for `acting_as`.
pub async fn current_access_token() -> laravel::Result<Option<PersonalAccessToken>> {
  let Some(id) = context::get_hidden::<i64>(CURRENT_ACCESS_TOKEN) else {
    return Ok(None);
  };

  laravel::once_for(id, |id| async move { PersonalAccessToken::find(id).await }).await
}

/// `$request->user()` on an `/api` route that may be stateless: `None` for a guest, never the 500 of `Auth<User>`.
pub async fn optional_user(request: &Request) -> laravel::Result<Option<User>> {
  // `authenticated()` answers `false` without a session and without a guard user (http/auth/mod.rs:640 to 655).
  if !request.authenticated().await? {
    return Ok(None);
  }

  request.user::<User>().await
}

/// `$user->createToken($name, $abilities, $expiresAt)` of `HasApiTokens`.
///
/// PORT NOTE: PHP defaulted `$abilities` to `['*']`. Both callers of the app pass a list.
pub async fn create_token(user: &User, name: &str, abilities: &[String], expires_at: Option<Timestamp>) -> laravel::Result<NewAccessToken> {
  let plain_text_token = generate_token_string();

  let access_token = create!(PersonalAccessToken {
    tokenable_type: TOKENABLE_TYPE,
    tokenable_id: user.id,
    name,
    token: php::sha256_hex(&plain_text_token),
    abilities: db::Json(abilities.to_vec()),
    expires_at,
  })
  .await?;
  let plain_text_token = format!("{}|{plain_text_token}", access_token.id);

  Ok(NewAccessToken {
    access_token,
    plain_text_token,
  })
}

/// `HasApiTokens::generateTokenString`: the prefix, 40 random letters and digits, and their `crc32b` checksum.
fn generate_token_string() -> String {
  let config = laravel::config();
  let token_prefix = &config.section::<Sanctum>().token_prefix;
  let token_entropy = laravel::str::random(40);

  format!("{token_prefix}{token_entropy}{:08x}", php::crc32(&token_entropy))
}

/// `EnsureFrontendRequestsAreStateful::fromFrontend`: whether `Referer` or `Origin` names a stateful host.
pub fn from_frontend(request: &Request) -> bool {
  // `$request->headers->get('referer') ?: $request->headers->get('origin')`: an empty or `"0"` referer is falsy.
  let referer = request.header("referer").filter(|referer| !referer.is_empty() && *referer != "0");
  let Some(domain) = referer.or_else(|| request.header("origin")) else {
    return false;
  };

  let domain = domain.replacen("https://", "", 1);
  let domain = domain.replacen("http://", "", 1);
  let domain = if domain.ends_with('/') { domain } else { format!("{domain}/") };

  stateful(request).iter().any(|uri| domain.resembles(&format!("{}/*", php::trim(uri))))
}

/// `array_filter(config('sanctum.stateful', []))`, with the request host in place of Sanctum's placeholder.
fn stateful(request: &Request) -> Vec<String> {
  let config = laravel::config();
  let sanctum = config.section::<Sanctum>();
  let truthy = |uri: &String| !uri.is_empty() && uri != "0";

  // SANCTUM_STATEFUL_DOMAINS is set: the list is the variable and nothing else. An entry that is the placeholder is
  // the request host, as in the `map` of `fromFrontend`.
  if !sanctum.stateful.is_empty() {
    return sanctum
      .stateful
      .iter()
      .filter(|uri| truthy(uri))
      .map(|uri| {
        if uri == CURRENT_REQUEST_HOST_PLACEHOLDER {
          http_host(request)
        } else {
          uri.clone()
        }
      })
      .collect();
  }

  // The default of `config/sanctum.php`: the fixed hosts, `Sanctum::currentApplicationUrlWithPort()` and
  // `Sanctum::currentRequestHost()`.
  let mut hosts: Vec<String> = STATEFUL_DEFAULTS.iter().map(|host| (*host).to_owned()).collect();

  if !config.app.url.is_empty() {
    let parts = php::parse_url(&config.app.url);
    let host = parts.as_ref().and_then(|parts| parts.host.clone()).unwrap_or_default();
    // `parse_url($appUrl, PHP_URL_PORT) ? ':'.$port : ''`: port 0 is falsy.
    let port = parts.and_then(|parts| parts.port).filter(|port| *port != 0);

    hosts.push(match port {
      Some(port) => format!("{host}:{port}"),
      None => host,
    });
  }

  hosts.push(http_host(request));

  hosts.into_iter().filter(truthy).collect()
}

/// `$request->getHttpHost()`: the host of the request, with its port when the client sent one.
///
/// PORT NOTE: `origin()` is not Symfony's `getHttpHost()`. Symfony drops the standard port of the scheme, and
/// `origin()` keeps the port that the client sent in `Host` (a browser sends none for 80 and 443). Without a valid
/// `Host`, `X-Forwarded-Host` of a trusted proxy or URI authority, `origin()` answers `localhost`
/// (http/request.rs:1024 to 1063), which is in the default list: such a request with a `Referer` of `localhost` is
/// stateful here. Symfony fell back to SERVER_NAME and SERVER_ADDR.
fn http_host(request: &Request) -> String {
  let origin = request.origin();
  let http_host = origin.split_once("://").map_or(origin.as_str(), |(_, rest)| rest);

  http_host.split('/').next().unwrap_or_default().to_owned()
}

// PORT STATUS
//   source:     vendor/laravel/sanctum/src (Guard.php 176, PersonalAccessToken.php 93, HasApiTokens.php 112, NewAccessToken.php, EnsureFrontendRequestsAreStateful.php 93 lines; shared file, no PHP source in app/)
//   confidence: medium
//   todos:      0
//   notes:      names of auth.md section 3; token_abilities::authenticates takes its real (token, owner_is_banned: bool, on_mcp) and the guard refuses a missing or trashed owner before it, so the port TODO in token_abilities.rs and the one in resolve_api_user.rs can go (those files are not of this unit and still carry them); resolve sets the current access token, user() only maps it; bearer_token is a port of PHP Request::bearerToken over request.header, not the framework's request.bearer_token(); not from verified.md: #[laravel::once] on authenticate (result Result<Option<(PersonalAccessToken, User)>> must be Clone), laravel::once_for, context::add_hidden/get_hidden (docs/context.md: code later in the request reads the value, and a_valid_token_authenticates asserts it across middleware and handler), request.authenticated(), request.origin(), Timestamp.plus(i64.minutes()), `&str.resembles`, let chain in user(); tested by tests/foundation/auth.rs.
//   review:     7 fixed, 1 rejected
