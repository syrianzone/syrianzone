use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("route_drafts", |table| {
      table.id();
      table.foreign_id("user_id").references("users").cascade_on_delete();
      table.string("city_id");
      // TODO(port): unverified, foreign(column).references(table, [columns]).
      table.foreign("city_id").references("cities", ["id"]).cascade_on_delete();
      table.string("name_ar");
      table.string("name_en").nullable();
      table.integer("price").nullable();
      table.text("notes").nullable();
      table.json("geojson");
      // TODO(port): unverified, enumeration as a native ENUM on MySQL (verified.md 18).
      table.enumeration("status", ["pending", "approved", "rejected"]).default("pending");
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_25_091557_create_route_drafts_table.php (30 lines)
//   confidence: high
//   todos:      2
//   notes:      down() dropped. constrained() written out as references("users"). foreign(c).references(table, [cols]) is blueprint.rs:512, 1309; MySQL writes enum(..) (compile.rs:853), as PHP did.
//   review:     3 fixed, 0 rejected
