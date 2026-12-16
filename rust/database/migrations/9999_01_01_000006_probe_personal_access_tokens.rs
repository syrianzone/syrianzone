use laravel::db::AnyTransaction;

/// The table of Laravel Sanctum, column for column. The check makes the migration a no-op once the ported migration
/// has created the table.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_table("personal_access_tokens").await? {
    return Ok(());
  }

  tx.schema()
    .create("personal_access_tokens", |table| {
      table.id();
      table.morphs("tokenable");
      table.text("name");
      table.string("token").length(64).unique();
      table.text("abilities").nullable();
      table.timestamp("last_used_at").nullable();
      table.timestamp("expires_at").nullable().index();
      table.timestamps();
    })
    .await
}
