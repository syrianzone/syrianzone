use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("route_geometries", |table| {
      table.id();
      table.string("route_id");
      // Can be LINESTRING or MULTILINESTRING
      table.geometry("geometry");
      table.timestamps();

      // TODO(port): unverified, foreign(column).references(table, [columns]).
      table.foreign("route_id").references("routes", ["id"]).cascade_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_25_085233_create_route_geometries_table.php (25 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. geometry stays plain geometry, as in PHP (migrations.md section 7). foreign(c).references(table, [cols]) is blueprint.rs:512, 1309.
//   review:     2 fixed, 0 rejected
