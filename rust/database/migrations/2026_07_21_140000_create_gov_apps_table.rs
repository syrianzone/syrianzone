use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("gov_apps", |table| {
      table.string("id").primary();
      table.string("name");
      table.string("name_ar").nullable();
      table.text("description").nullable();
      table.text("description_ar").nullable();
      table.string("icon").nullable();
      table.json("images").nullable();
      table.json("links").nullable();
      table.integer("order_column").default(0);
      table.boolean("is_active").default(true);
      table.timestamps();
      table.soft_deletes();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_21_140000_create_gov_apps_table.php (31 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped (forward-only).
//   review:     0 fixed, 0 rejected
