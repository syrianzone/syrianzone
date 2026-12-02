use laravel::config::app::Environment;
use laravel::db::AnyTransaction;

/// Automatically import the researched Government CVs dataset and link known Tierlist/Official/Speaker/House records
/// on deploy. Skipped during unit/feature tests so RefreshDatabase starts with clean govt_cvs tables.
pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if matches!(laravel::config().app.env, Environment::Testing) {
    return Ok(());
  }

  // TODO(port): path under the PHP root. database_path(p) is base_path.join("database").join(p), but the Rust base path
  // is rust/ and rust/database/seeders/data has no link to database/seeders/data. Until it has one, this guard always
  // returns early and hides the importer call below.
  if !laravel::config()
    .app
    .base_path
    .join("database")
    .join("seeders/data/govtcvs_research.json")
    .is_file()
  {
    return Ok(());
  }

  // TODO(port): Artisan::call('govtcvs:import-research') becomes crate::console::import_govt_cvs_research::run, the body
  // of the ported command (DECISIONS, Database). That path is a placeholder until w9-console-commands-1 lands: read the
  // real signature then. PHP threw RuntimeException("govtcvs:import-research failed: " . trim(Artisan::output())) on a
  // non-zero exit code; port that as return Err(laravel::Error::msg(format!("govtcvs:import-research failed: {}", output.trim()))).
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_19_110000_seed_govt_cvs_research.php (33 lines)
//   confidence: medium
//   todos:      2
//   notes:      class B (migrations.md 8.2). runningUnitTests() is APP_ENV=testing: laravel::config::app is a public re-export (laravel-rust src/config.rs:46-50), Environment is core config/app.rs:97. database_path() is App::base_path (core config/app.rs:52, php-to-rust.md). DECISIONS, Database: a migration that calls Artisan::call keeps its TODO until the command unit lands (w9-console-commands-1).
//   review:     3 fixed, 1 rejected
