use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema().drop_if_exists("static_sites").await
}

// PORT STATUS
//   source:     database/migrations/2026_05_30_155627_remove_static_sites_table.php (25 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped (it recreated static_sites). drop_if_exists is not in verified.md: schema.rs:188, and compile.rs:37-44 writes drop table if exists, as PHP did. migrations.md section 3 does not mark it UNVERIFIED, so it has no TODO.
//   review:     0 fixed, 1 rejected
