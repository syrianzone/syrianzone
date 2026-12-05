use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("static_sites", |table| {
      table.id();
      table.string("slug").unique();
      table.string("name");
      table.string("path");
      table.boolean("is_visible").default(true);
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_17_165418_create_static_sites_table.php (25 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. Pure schema, every form is in verified.md 11.1.
//   review:     0 fixed, 0 rejected
