use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_authors", |table| {
      table.id();
      table.string("name");
      table.string("slug").length(100).unique();
      table.text("bio").nullable();
      table.timestamps();
    })
    .await
}
