use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("places", |table| {
      // TODO(port): unverified, drop_column with a list of columns.
      table.drop_column(["likes_count", "comments_count"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_16_200004_drop_place_counters_from_places_table.php (20 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. drop_column is not in verified.md (blueprint.rs:555, docs/schema.md), so it has the TODO. The PHP arrow fn is a block with a semicolon: the closure of alter is FnOnce(&mut Blueprint) and returns (). IntoColumns is implemented for [T; N] with T: Into<String> (blueprint.rs:1586), and DropColumns is not must_use.
//   review:     0 fixed, 1 rejected
