//! Two forms that the shipped docs or skills suggest and that should not compile. This file exists for one CI round,
//! to record the compiler's words.

use laravel::prelude::*;

use crate::models::User;

/// The `auth-and-authorization` skill names `Option<Authenticated<User>>` for routes that allow guests.
pub async fn optional_user(user: Option<Authenticated<User>>) -> &'static str {
  if user.is_some() { "user" } else { "guest" }
}

/// An input without `anyone`, `authenticated` or `authorize`.
#[laravel::input]
pub struct Unauthorized {
  #[validate(required)]
  pub name: String,
}

pub async fn unauthorized_input(Valid(input): Valid<Unauthorized>) -> String {
  input.name
}
