use laravel::db::{AnyTransaction, Driver};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  let is_mysql = matches!(tx.driver(), Driver::MySql | Driver::MariaDb);

  tx.schema()
    .alter("stops", |table| {
      if is_mysql {
        // TODO(port): unverified, spatial_index on MySQL. No other ported file uses it, and SQLite rejects it (compile.rs:572).
        table.spatial_index("geometry");
      }
      table.index("city_id");
    })
    .await?;

  // TODO(port): unverified, an alter whose closure adds nothing, as here on SQLite. The source pushes no DDL step for it
  // (compile.rs:156-190).
  tx.schema()
    .alter("route_geometries", |table| {
      if is_mysql {
        table.spatial_index("geometry");
      }
    })
    .await?;

  tx.schema()
    .alter("routes", |table| {
      table.index(["city_id", "status"]);
    })
    .await?;

  tx.schema()
    .alter("route_stop", |table| {
      table.index("stop_id");
      table.index("route_id");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_26_000000_add_transit_performance_indexes.php (54 lines)
//   confidence: high
//   todos:      2
//   notes:      down() dropped. spatial_index is blueprint.rs:489; MySQL and MariaDB write add spatial index (compile.rs:552), named stops_geometry_spatialindex, the name 2026_11_10 looks up. The empty alter on SQLite runs only the sqlite_master read (schema.rs:520-531), the same no-op as PHP.
//   review:     3 fixed, 0 rejected
