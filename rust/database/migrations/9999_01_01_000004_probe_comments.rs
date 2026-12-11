use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_comments", |table| {
      // $table->uuid('id')->primary()
      table.uuid("id").primary();
      table.foreign_id("post_id").references("probe_posts").cascade_on_delete();
      table.foreign_id("user_id").nullable().references("users").null_on_delete();
      table.text("body");
      table.boolean("approved").default(false);
      table.timestamps();

      table.index(["post_id", "created_at"]);
    })
    .await
}
