use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("polls", |table| {
      // TODO(port): unverified, an alter that adds a foreign key. SQLite rebuilds polls and routes for it (compile.rs:163).
      table.foreign_id("user_id").nullable().references("users").null_on_delete();
    })
    .await?;

  tx.schema()
    .alter("routes", |table| {
      table.foreign_id("user_id").nullable().references("users").null_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_30_155602_add_user_id_to_polls_and_routes_tables.php (32 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. constrained('users') is references("users"). verified.md 11.1 has this column form inside create only; in an alter the key becomes a Foreign command (blueprint.rs:86), so SQLite rebuilds the table (the TODO). Needs the polls table from an earlier ported migration.
//   review:     0 fixed, 0 rejected
