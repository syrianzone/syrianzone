use laravel::db::AnyTransaction;

/// Tracks when a duplicate Mishwar place has been merged into another approved place. Kept as a nullable additive
/// column (with status='rejected') so blue/green zero-downtime deploys stay compatible with the previous release.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("places", |table| {
      // TODO(port): unverified, an alter that adds a foreign key, here to its own table. SQLite rebuilds places for it
      // (compile.rs:163, 1114-1123), and every test migrates through this file.
      table
        .foreign_id("merged_into_id")
        .nullable()
        .after("approved_at")
        .references("places")
        .null_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_26_130000_add_merged_into_id_to_places_table.php (31 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. constrained('places') is references("places"). The alter with a foreign key is not in verified.md: by the source, SQLite rebuilds places and MySQL adds the constraint in place (the TODO). after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md.
//   review:     1 fixed, 0 rejected
