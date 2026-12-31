//! Helpers shared by the test modules. A helper that no module uses fails `clippy -D warnings` with `dead_code`, so
//! keep this file to what the tests call.

use app::models::user::User;
use app::probe::auth::issue_token;
use app::probe::models::{Author, Post};
use laravel::model::create;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;

/// A user with the default role.
pub async fn user() -> laravel::Result<User> {
  User::factory().create().await
}

/// A user with a role, through a factory override.
pub async fn user_with_role(role: &str) -> laravel::Result<User> {
  create!(User::factory() { role }).await
}

/// A user and a Sanctum-format bearer token for it.
pub async fn user_with_token() -> laravel::Result<(User, String)> {
  let user = user().await?;
  let (_, bearer) = issue_token(&user, "probe", None).await?;

  Ok((user, bearer))
}

pub async fn author(name: &str, slug: &str) -> laravel::Result<Author> {
  create!(Author { name, slug }).await
}

pub async fn post(author: &Author, title: &str, slug: &str) -> laravel::Result<Post> {
  create!(Post { author, title, slug }).await
}

/// The status and the body in one string, for assertions on the exact wire format.
pub fn wire(response: &TestResponse) -> String {
  format!("{} {}", response.status().as_u16(), response.text())
}

/// The application as production runs it: `APP_DEBUG=false` changes the body of a 500.
pub fn production() -> Application {
  app::testing::configure().with_env("APP_DEBUG", "false").create()
}
