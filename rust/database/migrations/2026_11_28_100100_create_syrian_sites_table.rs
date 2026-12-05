use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_table("syrian_sites").await? {
    return Ok(());
  }

  tx.schema()
    .create("syrian_sites", |table| {
      table.id();
      table.string("slug").unique();
      table.string("name");
      table.text("description").nullable();
      table.string("url").length(2048);
      table.string("category").nullable().index();
      table.json("tags").nullable();
      table.string("icon_url").length(2048).nullable();
      table.boolean("is_active").default(true).index();
      table.integer("sort_order").unsigned().default(0).index();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_28_100100_create_syrian_sites_table.php (34 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped.
//   review:     0 fixed, 0 rejected
