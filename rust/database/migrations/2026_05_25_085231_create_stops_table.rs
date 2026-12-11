use laravel::db::{AnyTransaction, Driver};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("stops", |table| {
      table.string("id").primary();
      table.string("city_id");
      table.string("name_ar");
      table.geometry("geometry");
      table.timestamps();

      // TODO(port): unverified, foreign(column).references(table, [columns]).
      table.foreign("city_id").references("cities", ["id"]).cascade_on_delete();
    })
    .await?;

  // PORT NOTE: Laravel Rust has no geometry subtype, so MySQL gets PHP's point type by hand (DECISIONS.md).
  // MariaDB keeps plain geometry, where PHP made point too. Production is MySQL 8.4.
  if tx.driver() == Driver::MySql {
    // TODO(port): unverified, tx.query(..).statement() on MySQL (verified.md 18). The MySQL job of CI runs it.
    tx.query("ALTER TABLE stops MODIFY geometry POINT NOT NULL").statement().await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_05_25_085231_create_stops_table.php (26 lines)
//   confidence: high
//   todos:      2
//   notes:      down() dropped. geometry('geometry', 'point') is plain geometry plus a MySQL-only MODIFY (DECISIONS.md, Database; migrations.md section 7). Rust writes geometry for both MySQL and MariaDB (compile.rs:879), so MariaDB differs from PHP (PORT NOTE). foreign(c).references(table, [cols]) is blueprint.rs:512, 1309. 2026_05_26 and 2026_11_10 put the spatial index on this column.
//   review:     5 fixed, 0 rejected
