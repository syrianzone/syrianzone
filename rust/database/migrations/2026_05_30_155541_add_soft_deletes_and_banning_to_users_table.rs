use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("users", |table| {
      table.soft_deletes();
      table.boolean("is_banned").default(false);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_30_155541_add_soft_deletes_and_banning_to_users_table.php (24 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. soft_deletes() makes only the nullable deleted_at column (verified.md 11.1).
//   review:     0 fixed, 0 rejected
