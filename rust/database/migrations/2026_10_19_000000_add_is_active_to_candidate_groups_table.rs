use laravel::db::AnyTransaction;

/// A category (candidate group) can now be disabled instead of deleted.
///
/// Disabling keeps the row and its candidates, so history, scores and images survive, while taking the category off
/// the public tierlist and out of the vote path. Deletion stays available and remains the only way to remove data.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if !tx.schema().has_column("candidate_groups", "is_active").await? {
    tx.schema()
      .alter("candidate_groups", |table| {
        // Default true so every existing category stays published.
        table.boolean("is_active").default(true).after("is_default").index();
      })
      .await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_10_19_000000_add_is_active_to_candidate_groups_table.php (35 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. The hasColumn guard stays around the alter, as in PHP. after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md.
//   review:     0 fixed, 1 rejected
