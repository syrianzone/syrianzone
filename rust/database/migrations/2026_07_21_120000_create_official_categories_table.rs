use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("official_categories", |table| {
      table.string("id").primary(); // Category key e.g. 'governorates', 'ministries'
      table.string("label_ar");
      table.string("label_en");
      table.string("icon").nullable();
      table.integer("order_column").default(0);
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_21_120000_create_official_categories_table.php (26 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. Every form is in verified.md 11.1 (the string primary key of probe_sectors).
//   review:     0 fixed, 0 rejected
