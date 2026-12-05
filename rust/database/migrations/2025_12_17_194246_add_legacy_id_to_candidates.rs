use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("candidates", |table| {
      table.string("legacy_id").length(50).nullable().after("id").index();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_17_194246_add_legacy_id_to_candidates.php (22 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. .after(..) is not in verified.md (blueprint.rs:941): MySQL places the column, SQLite ignores it.
//   review:     0 fixed, 2 rejected
