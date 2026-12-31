//! Sanctum's `personal_access_tokens` row. Shared file with no PHP source of ours (DECISIONS.md, shared files): the
//! struct is the one that passed in CI (verified.md 12.4), with the accessor that auth.md section 3 fixes.

use laravel::db;
use laravel::model::model;
use laravel::time::Timestamp;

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

impl PersonalAccessToken {
  /// PHP `$token->abilities ?? []`.
  ///
  /// PORT NOTE: a row with invalid JSON in `abilities` fails the read. PHP gave `null`. Sanctum only writes valid JSON.
  pub fn abilities_list(&self) -> Vec<String> {
    self.abilities.as_ref().map(|abilities| abilities.0.clone()).unwrap_or_default()
  }
}

// PORT STATUS
//   source:     vendor/laravel/sanctum/src/PersonalAccessToken.php (shared file, not in manifest.tsv)
//   confidence: medium
//   todos:      0
//   notes:      written by unit w0-support-root-to-api_docs-1 because token_abilities.rs needs it and no unit owned it; same struct as probe/auth.rs (two #[model] structs on one table); db::Json is sqlx::types::Json, a tuple struct with a public field (laravel-rust-database-0.1.3/src/db.rs:384); abilities_list is not yet seen by the compiler
