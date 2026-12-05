use laravel::db::AnyTransaction;

/// A table with a string primary key.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_sectors", |table| {
      // $table->string('id', 32)->primary()
      table.string("id").length(32).primary();
      table.string("label");
      table.integer("order_column").default(0);
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await
}
