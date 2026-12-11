use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("official_entities", |table| {
      table.string("id").primary(); // Entity ID e.g. 'gov-damascus'
      table.string("category_id").index();
      table.string("name");
      table.string("name_ar");
      table.text("description").nullable();
      table.text("description_ar").nullable();
      table.string("image").nullable();
      table.json("socials").nullable();
      table.integer("order_column").default(0);
      table.boolean("is_active").default(true);
      table.timestamps();

      // TODO(port): unverified, foreign(column).references(table, [columns]).
      table.foreign("category_id").references("official_categories", ["id"]).cascade_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_21_120001_create_official_entities_table.php (35 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. foreign(c).references(table, [cols]) is not in verified.md (blueprint.rs:512, 1309, docs/schema.md), so it has the TODO. onDelete('cascade') is cascade_on_delete. IntoColumns takes a &str and an array (blueprint.rs:1574, 1586), and references() uses up the must_use ForeignColumns.
//   review:     0 fixed, 1 rejected
