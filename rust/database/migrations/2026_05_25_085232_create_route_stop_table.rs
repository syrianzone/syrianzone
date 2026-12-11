use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("route_stop", |table| {
      table.id();
      table.string("route_id");
      table.string("stop_id");
      table.integer("order");
      table.timestamps();

      // TODO(port): unverified, foreign(column).references(table, [columns]).
      table.foreign("route_id").references("routes", ["id"]).cascade_on_delete();
      table.foreign("stop_id").references("stops", ["id"]).cascade_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_25_085232_create_route_stop_table.php (27 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. onDelete('cascade') is cascade_on_delete. foreign(c).references(table, [cols]) is blueprint.rs:512, 1309.
//   review:     2 fixed, 0 rejected
