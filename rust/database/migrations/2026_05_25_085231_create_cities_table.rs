use laravel::db::{AnyTransaction, Driver};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("cities", |table| {
      table.string("id").primary();
      table.string("name_ar");
      table.string("name_en");
      table.geometry("center");
      table.geometry("bounds");
      table.integer("zoom");
      table.string("status").default("active");
      table.timestamps();
    })
    .await?;

  // PORT NOTE: Laravel Rust has no geometry subtype, so MySQL gets PHP's point and polygon types by hand (DECISIONS.md).
  // MariaDB keeps plain geometry, where PHP made point and polygon too. Production is MySQL 8.4.
  if tx.driver() == Driver::MySql {
    // TODO(port): unverified, tx.query(..).statement() on MySQL (verified.md 18). The MySQL job of CI runs it.
    tx.query("ALTER TABLE cities MODIFY center POINT NOT NULL").statement().await?;
    tx.query("ALTER TABLE cities MODIFY bounds POLYGON NOT NULL").statement().await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_05_25_085231_create_cities_table.php (27 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. geometry('c', 'point'/'polygon') is plain geometry plus a MySQL-only MODIFY (DECISIONS.md, Database; migrations.md section 7). Rust writes geometry for both MySQL and MariaDB (compile.rs:879), so MariaDB differs from PHP (PORT NOTE). The MODIFY has not run yet (the TODO).
//   review:     3 fixed, 0 rejected
