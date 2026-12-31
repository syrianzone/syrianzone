//! The user provider of the session guard. Shared file with no PHP source of ours (DECISIONS.md, shared files).
//!
//! PHP used Eloquent's provider (`config/auth.php`, driver `eloquent`), and the `SoftDeletes` scope of `User` made a
//! soft-deleted user a guest. The framework's `model::Users<User>` finds trashed rows, so this provider adds the
//! scope by hand (DECISIONS.md, Database). The Sanctum guard reads the session user through it, and filters the owner
//! of a token the same way (`support::auth::sanctum`).

use laravel::auth::UserProvider;
use laravel::container::singleton;
use laravel::db;
use laravel::hash::PasswordHash;

use crate::models::user::User;

/// Eloquent's user provider plus the `SoftDeletes` scope. Register it with `auth.session::<Users>()`.
#[singleton]
pub struct Users;

impl UserProvider for Users {
  type User = User;

  /// `EloquentUserProvider::retrieveById` (and `retrieveByToken`): a soft-deleted user is not found.
  async fn find(&self, id: &i64) -> laravel::Result<Option<User>> {
    User::query().filter(User::id.eq(*id) & User::not_trashed()).first().await
  }

  /// `EloquentUserProvider::retrieveByCredentials`: the user of an email, with the `SoftDeletes` scope.
  ///
  /// PORT NOTE: the app has no password login. The only caller is `auth.attempt` of the framework probes
  /// (src/probe/auth.rs), which exist in the test environment only. An `Ok(None)` here made every password login
  /// of tests/probe fail.
  async fn find_for_login(&self, login: &str) -> laravel::Result<Option<User>> {
    User::query().filter(User::email.eq(login) & User::not_trashed()).first().await
  }

  /// `EloquentUserProvider::rehashPasswordIfRequired`: stores the new hash and `updated_at`, as `forceFill(..)->save()`.
  ///
  /// PORT NOTE: a raw write, so the `saving`, `updating`, `updated` and `saved` events of `User` do not fire. PHP
  /// fired them. The framework calls this from `Auth::update_password` and the password reset, which the app does
  /// not use: its own password writes (`UserAdminService`, the account purge) are model writes.
  async fn update_password(&self, user: &User, password: &PasswordHash) -> laravel::Result<()> {
    let id = user.id;
    let password: &str = password.as_ref();
    let now = laravel::now().timestamp();
    db::query!("update users set password = {password}, updated_at = {now} where id = {id}")
      .update()
      .await?;

    Ok(())
  }

  /// `EloquentUserProvider::updateRememberToken`: writes the token and leaves `updated_at` alone, as PHP did.
  ///
  /// PORT NOTE: a raw write, so the model events of `User` do not fire. PHP's `save()` fired them here too.
  async fn update_remember_token(&self, user: &User, token: &str) -> laravel::Result<()> {
    let id = user.id;
    db::query!("update users set remember_token = {token} where id = {id}").update().await?;

    Ok(())
  }
}

// PORT STATUS
//   source:     vendor/laravel/framework/src/Illuminate/Auth/EloquentUserProvider.php (shared file, no PHP source in app/)
//   confidence: medium
//   todos:      0
//   notes:      app.rs must register it with auth.session::<Users>() in place of model::Users<User> (auth.md section 4); the four methods are the framework's own example (http/auth/mod.rs:311 to 332), with the hash bound as &str through AsRef<str>; find_for_login is the Eloquent lookup by email (auth.md section 4 said Ok(None), which broke auth.attempt of the probes); update_password also writes updated_at, and both writes are raw SQL that fire no User event (PORT NOTEs); not from verified.md: impl UserProvider, db::query! with a `&str`, a Timestamp and an i64 in an UPDATE; tests/foundation/auth.rs calls the methods on the unit struct, the session path waits for app.rs.
//   review:     2 fixed, 0 rejected
