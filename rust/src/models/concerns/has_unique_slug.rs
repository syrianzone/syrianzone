use std::future::Future;

use laravel::db::{self, Builder};
use laravel::model::Model;

/// Generated slugs that never collide, for models with a unique `slug` column.
///
/// For slugs the admin did not type: a typed slug is validated as unique and
/// refused with a 422 instead. Without this, a second record with the same
/// name produced the same slug and failed on the unique index with a 500.
///
/// PORT NOTE: a PHP trait with static methods is a Rust trait with default functions. A trait cannot call the
/// generated `Self::query()` or name the column `Self::slug`, so each model gives `where_slug`. The futures are
/// written as `impl Future + Send`, because an `async fn` in a public trait fails `clippy -D warnings`.
pub trait HasUniqueSlug: Model {
  /// The `slug` column's length.
  const SLUG_MAX_LENGTH: usize = 255;

  /// Inserts tried before a slug conflict is given up on.
  const SLUG_INSERT_ATTEMPTS: u32 = 5;

  /// PHP `static::query()->where('slug', $slug)`. The model writes `Self::query().filter(Self::slug.eq(slug))`.
  fn where_slug(slug: &str) -> Builder<Self>;

  /// The base slug, or base-2, base-3, ... until one no row uses. The base is
  /// shortened so the suffix always fits in the column.
  fn unique_slug(base: &str) -> impl Future<Output = laravel::Result<String>> + Send {
    async move {
      let base = crate::support::php::substr(base, 0, Some(Self::SLUG_MAX_LENGTH as i64)).trim_end_matches('-');
      let mut slug = base.to_owned();
      let mut suffix = 2;

      while Self::where_slug(&slug).exists().await? {
        let tail = format!("-{suffix}");
        suffix += 1;
        slug = format!(
          "{}{tail}",
          crate::support::php::substr(base, 0, Some((Self::SLUG_MAX_LENGTH - tail.len()) as i64)).trim_end_matches('-')
        );
      }

      Ok(slug)
    }
  }

  /// Create a record with this slug. A typed slug is used as given; a
  /// generated one is made unique, and if a concurrent request takes it
  /// between the check and the insert, the next free suffix is tried. Each
  /// attempt runs in its own savepoint, so a lost race inside a surrounding
  /// transaction rolls back only that attempt.
  ///
  /// PORT NOTE: PHP takes the array `$attributes` and calls `static::create(['slug' => ..] + $attributes)`. A
  /// generic function cannot write `create!` for `Self`, so the caller gives `create`, which gets the slug and
  /// runs its own `create!(Model { slug, .. })`. It can run up to `SLUG_INSERT_ATTEMPTS` times, inside the savepoint.
  /// PHP built `$attributes` once, before the call. So the caller computes every attribute value before it calls
  /// this function, also a query such as `Crossing::max('sort_order')` (CivicEditor.php:57) and
  /// `SyrianSite::max('sort_order')` (CivicEditor.php:124), and the closure only moves those values and the slug
  /// into `create!`.
  fn create_with_unique_slug<F, Fut>(slug: &str, generated: bool, create: F) -> impl Future<Output = laravel::Result<Self>> + Send
  where
    F: Fn(String) -> Fut + Send + Sync,
    Fut: Future<Output = laravel::Result<Self>> + Send,
  {
    async move {
      if !generated {
        return create(slug.to_owned()).await;
      }

      let mut attempt = 1;
      loop {
        let candidate = Self::unique_slug(slug).await?;

        // TODO(port): unverified at run time, a unique violation from create! through db::transaction.
        // is_unique_violation downcasts to sqlx::Error (db/diagnostics.rs:276) through anyhow context
        // (core/error.rs:238), and the framework tests it only on a plain insert. If the error is wrapped in another
        // type on the way, a lost race returns Err at once and never retries. The port of
        // tests/Feature/CivicAdminSlugTest.php must pin the retry and the give-up after SLUG_INSERT_ATTEMPTS.
        match db::transaction(async |_| create(candidate).await).await {
          Ok(model) => return Ok(model),
          Err(error) if db::is_unique_violation(&error) => {
            if attempt >= Self::SLUG_INSERT_ATTEMPTS {
              return Err(error);
            }
          }
          Err(error) => return Err(error),
        }

        attempt += 1;
      }
    }
  }
}

// PORT STATUS
//   source:     app/Models/Concerns/HasUniqueSlug.php (68 lines)
//   confidence: high
//   todos:      1
//   notes:      a trait over laravel::model::Model with one required fn where_slug(slug) -> Builder<Self>; Crossing implements it and the file compiled in CI with the pilot, Send bounds of the default bodies included; create_with_unique_slug takes a closure Fn(String) -> Future in place of the PHP attributes array, and the only caller (CivicEditor.php:45 and :116, for Crossing and SyrianSite) computes the attribute values before the call; open at run time: the retry on a unique violation through db::transaction, and the savepoint of a nested db::transaction (database.md, not verified.md), which the port of CivicAdminSlugTest must test.
//   review:     0 fixed, 0 rejected (earlier runs: 1 fixed, 1 rejected; 4 fixed, 0 rejected)
