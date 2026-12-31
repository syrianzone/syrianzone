use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("route_drafts", |table| {
      table.string("route_id").nullable().after("user_id");
      // TODO(port): unverified, foreign(column).references(table, [columns]), and an alter that adds a column and a
      // foreign key together. SQLite rebuilds route_drafts for it (compile.rs:163).
      table.foreign("route_id").references("routes", ["id"]).null_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_17_000000_add_route_id_to_route_drafts_table.php (24 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. Not in verified.md: after (blueprint.rs:941, MySQL only, no TODO as in the other units) and foreign(c).references(table, [cols]) (blueprint.rs:512, 1309, the TODO). The foreign key makes SQLite rebuild route_drafts. The migrator runs a transaction step with SQLite foreign keys off and checks every reference before the commit (migrations.rs:283, schema.rs:407), so the rebuild is allowed. No test ran it: check the SQLite job and the MySQL job in CI.
//   review:     1 fixed, 0 rejected
