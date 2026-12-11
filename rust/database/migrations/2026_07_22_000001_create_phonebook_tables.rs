use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("phonebook_categories", |table| {
      // e.g., emergency, governorates, embassies, services
      table.string("id").length(64).primary();
      table.string("label_ar");
      table.string("label_en");
      table.string("icon").length(64).nullable();
      table.integer("order_column").default(0);
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("phonebook_entries", |table| {
      table.string("id").length(128).primary();
      table.string("category_id").length(64);
      // TODO(port): unverified, foreign(column).references(table, [columns]).
      table
        .foreign("category_id")
        .references("phonebook_categories", ["id"])
        .cascade_on_delete();
      table.string("name_ar");
      table.string("name_en").nullable();
      table.string("number");
      table.boolean("is_whatsapp").default(false);
      table.string("source_url").nullable();
      table.integer("order_column").default(0);
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_22_000001_create_phonebook_tables.php (41 lines)
//   confidence: high
//   todos:      1
//   notes:      pure schema; foreign()->references('id')->on(t) became foreign(c).references(t, ["id"]) per migrations.md section 5, UNVERIFIED there (blueprint.rs:512, 1309), so it carries a TODO.
//   review:     2 fixed, 0 rejected
