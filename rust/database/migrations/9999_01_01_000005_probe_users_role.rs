use laravel::db::AnyTransaction;

/// Adds a column to an existing table. The check makes the migration a no-op once the ported users migration has
/// created the column.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_column("users", "role").await? {
    return Ok(());
  }

  tx.schema()
    .alter("users", |table| {
      table.string("role").length(32).default("user");
    })
    .await
}
