use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("users", |table| {
      table.json("settings").nullable().after("permissions");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_23_000000_add_settings_to_users_table.php (22 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; after() is MySQL only and ignored on SQLite.
//   review:     0 fixed, 0 rejected
