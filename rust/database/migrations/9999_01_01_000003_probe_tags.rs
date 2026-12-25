use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_tags", |table| {
      table.id();
      table.string("name").length(50).unique();
    })
    .await?;

  // The pivot table of a many-to-many relation, with extra columns.
  tx.schema()
    .create("probe_post_tag", |table| {
      table.foreign_id("post_id").references("probe_posts").cascade_on_delete();
      table.foreign_id("tag_id").references("probe_tags").cascade_on_delete();
      table.boolean("pinned").default(false);
      table.string("note").nullable();
      table.timestamps();

      table.primary(["post_id", "tag_id"]);
    })
    .await
}
