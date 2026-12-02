use laravel::config::app::Environment;
use laravel::db::AnyTransaction;

/// Automatically import the initial researched promises dataset and sync known Tierlist/Official speakers on deploy.
/// Skipped during unit/feature tests so RefreshDatabase starts with a clean `promises` table.
pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if matches!(laravel::config().app.env, Environment::Testing) {
    return Ok(());
  }

  // TODO(port): Artisan::call('promises:import-research') becomes crate::console::import_promises_research::run, the body
  // of the ported command (DECISIONS, Database). That path is a placeholder until w8-console-commands-1 lands: read the
  // real signature then. Until it lands this migration does nothing outside tests. PHP ignored the exit code here.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_09_130000_seed_promises_research_and_speakers.php (26 lines)
//   confidence: medium
//   todos:      1
//   notes:      class B (migrations.md 8.2). runningUnitTests() is APP_ENV=testing: laravel::config::app is a public re-export (laravel-rust src/config.rs:46-50), Environment is core config/app.rs:97. DECISIONS, Database: a migration that calls Artisan::call keeps its TODO until the command unit lands (w8-console-commands-1).
//   review:     2 fixed, 1 rejected
