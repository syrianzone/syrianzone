use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema().drop_if_exists("place_comments").await
}

// PORT STATUS
//   source:     database/migrations/2026_07_16_200002_drop_place_comments_table.php (23 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped (it recreated place_comments). drop_if_exists is not in verified.md: laravel-rust-database db/schema.rs:188, docs/schema.md. It returns Change, whose await gives Result<()> (schema.rs:373). migrations.md section 3 does not mark it UNVERIFIED, so it has no TODO.
//   review:     0 fixed, 1 rejected
