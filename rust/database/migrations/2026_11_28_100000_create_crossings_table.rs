use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_table("crossings").await? {
    return Ok(());
  }

  tx.schema()
    .create("crossings", |table| {
      table.id();
      table.string("slug").unique();
      table.string("name_ar");
      table.string("name_en").nullable();
      table.string("country").nullable().index();
      table.string("governorate").nullable().index();
      table.string("type").length(32).default("crossing").index();
      table.string("status").length(32).default("open").index();
      table.string("hours_ar").length(500).nullable();
      table.text("notes_ar").nullable();
      table.string("phone").length(64).nullable();
      table.decimal("lat", 10, 7).nullable();
      table.decimal("lng", 10, 7).nullable();
      table.integer("sort_order").unsigned().default(0).index();
      table.boolean("is_active").default(true).index();
      table.json("meta").nullable();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_28_100000_create_crossings_table.php (40 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped.
//   review:     0 fixed, 0 rejected
