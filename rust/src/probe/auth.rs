use laravel::auth::{Access, Auth, Authenticate, RequestGuard, policy};
use laravel::container::singleton;
use laravel::db;
use laravel::hash::Password;
use laravel::http::{Next, middleware};
use laravel::model::{create, model, update};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use super::models::{Post, Status};
use crate::models::user::User;

// ***** session login and logout (web routes) *****

/// The one handler marked as the login page. `Authenticate` sends a browser guest here. Only one handler of the
/// application may carry this mark.
#[laravel::auth::page(login)]
pub async fn show_login() -> &'static str {
  "probe login page"
}

#[laravel::input]
#[validate(anyone)]
pub struct Login {
  #[transform(lowercase)]
  #[validate(required, email)]
  email: String,
  #[validate(required)]
  password: Password,
  #[serde(default)]
  remember: bool,
}

pub async fn login(auth: Auth<User>, form: Valid<Login>) -> laravel::Result<Redirect> {
  auth.attempt(&form.email, &form.password).remember(form.remember).await?;

  Ok(Redirect::intended(dashboard, ()))
}

/// PHP `Auth::login($user)`: log in a user without a password check.
pub async fn login_as(auth: Auth<User>, user: User) -> laravel::Result<Redirect> {
  auth.login(&user).await?;

  Ok(redirect!(dashboard))
}

pub async fn logout(auth: Auth<User>) -> laravel::Result<Redirect> {
  auth.logout().await?;

  Ok(redirect!(show_login))
}

/// `Authenticated<User>` needs a user: a guest never reaches the handler.
pub async fn dashboard(user: Authenticated<User>) -> Json<Value> {
  Json(json!({ "id": user.id, "email": user.email, "role": user.role }))
}

/// The same on the API group with a session. A handler that `route!` or `redirect!` names can serve only one URI, and
/// `dashboard` is the target of the login redirect, so this route has a handler of its own.
pub async fn api_dashboard(user: Authenticated<User>) -> Json<Value> {
  Json(json!({ "id": user.id, "email": user.email, "role": user.role }))
}

/// `Auth<User>` is the optional form: `user()` is `None` for a guest.
pub async fn whoami(auth: Auth<User>) -> laravel::Result<Json<Value>> {
  let user = auth.user().await?;

  Ok(Json(json!({
    "guest": user.is_none(),
    "id": user.as_ref().map(|user| user.id),
    "check": auth.check().await?,
  })))
}

// ***** policies *****

pub struct PostPolicy;

#[policy]
impl PostPolicy {
  /// A `bool` denial answers 403 with "This action is unauthorized."
  pub fn update(user: &User, post: &Post) -> bool {
    user.role == "superadmin" || post.reviewed_by == Some(user.id)
  }

  /// An `Access` denial carries its own message.
  pub fn publish(user: &User, post: &Post) -> Access {
    if post.status == Status::Archived {
      return Access::deny("An archived post cannot be published.");
    }
    if user.role == "superadmin" {
      Access::allow()
    } else {
      Access::deny("Only a superadmin can publish.")
    }
  }

  /// An ability without a model, the nearest thing to `Gate::define`.
  pub fn view_admin(user: &User) -> bool {
    user.role == "superadmin"
  }
}

pub async fn publish(user: Authenticated<User>, mut post: Post) -> laravel::Result<Json<Post>> {
  user.authorize(PostPolicy::publish, &post).await?;

  update!(post { status: Status::Published }).await?;

  Ok(Json(post))
}

pub async fn admin(user: Authenticated<User>) -> laravel::Result<Json<Value>> {
  user.authorize(PostPolicy::view_admin, ()).await?;

  Ok(Json(json!({ "admin": true })))
}

/// `can` answers a `bool` and never fails the request.
pub async fn abilities(user: Authenticated<User>, post: Post) -> laravel::Result<Json<Value>> {
  Ok(Json(json!({
    "update": user.can(PostPolicy::update, &post).await?,
    "publish": user.can(PostPolicy::publish, &post).await?,
    "view_admin": user.can(PostPolicy::view_admin, ()).await?,
  })))
}

// ***** API tokens in the Laravel Sanctum format *****

/// What Sanctum stores in `tokenable_type` for a user.
pub const TOKENABLE_TYPE: &str = "App\\Models\\User";

#[model]
pub struct PersonalAccessToken {
  pub id: i64,
  pub tokenable_type: String,
  pub tokenable_id: i64,
  pub name: String,
  #[serde(skip)]
  pub token: String,
  // Sanctum keeps the JSON list in a TEXT column.
  pub abilities: Option<db::Json<Vec<String>>>,
  pub last_used_at: Option<Timestamp>,
  pub expires_at: Option<Timestamp>,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
}

/// Sanctum stores the lowercase hex SHA-256 of the part after the `|`.
pub fn hash_token(plain: &str) -> String {
  hex::encode(Sha256::digest(plain))
}

/// PHP `$user->createToken($name)`: returns the row and the `id|plaintext` string that the client keeps.
pub async fn issue_token(user: &User, name: &str, expires_at: Option<Timestamp>) -> laravel::Result<(PersonalAccessToken, String)> {
  let plain = laravel::str::random(40);
  let token = create!(PersonalAccessToken {
    tokenable_type: TOKENABLE_TYPE,
    tokenable_id: user.id,
    name,
    token: hash_token(&plain),
    abilities: db::Json(vec!["*".to_owned()]),
    expires_at,
  })
  .await?;
  let bearer = format!("{}|{plain}", token.id);

  Ok((token, bearer))
}

/// The framework has no token guard. This one reads `Authorization: Bearer <id>|<plaintext>`.
#[singleton]
pub struct TokenGuard;

impl RequestGuard for TokenGuard {
  type User = User;

  async fn user(&self, request: &Request) -> laravel::Result<Option<User>> {
    let Some(bearer) = request.bearer_token() else {
      return Ok(None);
    };
    let Some((id, plain)) = bearer.split_once('|') else {
      return Ok(None);
    };
    let Ok(id) = id.parse::<i64>() else {
      return Ok(None);
    };
    let Some(mut token) = PersonalAccessToken::find(id).await? else {
      return Ok(None);
    };
    if token.token != hash_token(plain) || token.tokenable_type != TOKENABLE_TYPE {
      return Ok(None);
    }
    if token.expires_at.is_some_and(|at| at < laravel::now().timestamp()) {
      return Ok(None);
    }
    let Some(user) = User::find(token.tokenable_id).await? else {
      return Ok(None);
    };

    update!(token {
      last_used_at: laravel::now()
    })
    .await?;

    Ok(Some(user))
  }
}

/// A route behind `Authenticate::via::<TokenGuard>()`: the user is where session auth puts it.
pub async fn me(Authenticated(user): Authenticated<User>) -> Json<User> {
  Json(user)
}

/// The same extractor on an API route without the guard. See the test for what it answers.
pub async fn me_without_guard(Authenticated(user): Authenticated<User>) -> Json<User> {
  Json(user)
}

/// The user of a route where a token is optional (PHP `api_user`).
#[derive(Debug, Clone)]
pub struct ApiUser(pub Option<User>);

/// Optional token auth. `Authenticate::via` can only reject, so this middleware runs the guard itself. It keeps the
/// result in a request extension for guests, and hands a request with a valid token to `Authenticate::via`, which
/// puts the user where `Auth<User>` and `Authenticated<User>` read it.
///
/// NOTE: `handle` is a method of the `laravel::http::Middleware` trait. Inside a `#[middleware]` function the trait is
/// in scope already, and importing it again is an `unused_imports` error under `clippy -D warnings`.
#[middleware]
pub async fn resolve_api_user(mut request: Request, next: Next) -> laravel::Result<Response> {
  let user = TokenGuard.user(&request).await?;
  let authenticated = user.is_some();
  request.extensions_mut().insert(ApiUser(user));

  if authenticated {
    return Authenticate::via::<TokenGuard>().handle(request, next).await;
  }

  Ok(next.run(request).await)
}

/// Reads the optional user from the extension. This works for a guest and for a token user.
pub async fn navigation(request: Request) -> Json<Value> {
  let user = request.extension::<ApiUser>().and_then(|api_user| api_user.0.as_ref());

  Json(json!({ "guest": user.is_none(), "id": user.map(|user| user.id) }))
}

/// Reads the optional user with `Auth<User>` on a stateless API route. See the test for what a guest gets.
pub async fn navigation_auth(auth: Auth<User>) -> laravel::Result<Json<Value>> {
  let user = auth.user().await?;

  Ok(Json(json!({ "guest": user.is_none(), "id": user.map(|user| user.id) })))
}
