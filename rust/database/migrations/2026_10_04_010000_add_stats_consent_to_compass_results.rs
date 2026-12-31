use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("compass_results", |table| {
      // Anonymous-stats opt-in. Rows counted in statistics must have this true.
      table.boolean("stats_consent").default(false).after("answered");
      // Distinguishes an account-saved run from an anonymous stats submission (user_id = null && stats_consent = true).
      table.index(["stats_consent", "created_at"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_10_04_010000_add_stats_consent_to_compass_results.php (26 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md. The index keeps its default name compass_results_stats_consent_created_at_index.
//   review:     0 fixed, 1 rejected
