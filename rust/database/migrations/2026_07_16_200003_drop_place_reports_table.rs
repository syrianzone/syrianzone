use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema().drop_if_exists("place_reports").await
}

// PORT STATUS
//   source:     database/migrations/2026_07_16_200003_drop_place_reports_table.php (26 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped (it recreated place_reports). drop_if_exists is not in verified.md: laravel-rust-database db/schema.rs:188, docs/schema.md. 2026_11_11_120000 creates the table again. It returns Change, whose await gives Result<()> (schema.rs:373). migrations.md section 3 does not mark it UNVERIFIED, so it has no TODO.
//   review:     0 fixed, 1 rejected
