use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if !tx.schema().has_column("candidate_groups", "is_default").await? {
    tx.schema()
      .alter("candidate_groups", |table| {
        table.boolean("is_default").default(false).after("sort_order");
      })
      .await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2025_12_18_103603_add_is_default_to_candidate_groups_table.php (26 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. The hasColumn guard stays around the alter, as in PHP. .after(..) is not in verified.md (blueprint.rs:941).
//   review:     0 fixed, 1 rejected
