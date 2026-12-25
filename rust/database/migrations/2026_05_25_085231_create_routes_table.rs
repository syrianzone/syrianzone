use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("routes", |table| {
      table.string("id").primary();
      table.string("city_id");
      table.string("name_ar");
      table.string("name_en").nullable();
      table.integer("color_index").default(0);
      table.integer("price_old").nullable();
      table.integer("price_new").nullable();
      // TODO(port): unverified, enumeration as a native ENUM on MySQL (verified.md 18).
      table.enumeration("status", ["draft", "published"]).default("published");
      table.timestamps();

      // TODO(port): unverified, foreign(column).references(table, [columns]).
      table.foreign("city_id").references("cities", ["id"]).cascade_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_25_085231_create_routes_table.php (30 lines)
//   confidence: high
//   todos:      2
//   notes:      down() dropped. onDelete('cascade') is cascade_on_delete. foreign(c).references(table, [cols]) is blueprint.rs:512, 1309; MySQL writes enum(..) (compile.rs:853), as PHP did.
//   review:     3 fixed, 0 rejected
