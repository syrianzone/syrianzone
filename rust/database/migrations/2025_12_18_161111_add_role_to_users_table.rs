use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("users", |table| {
      // roles: 'superadmin', 'admin'
      table.string("role").default("admin").after("email");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_18_161111_add_role_to_users_table.php (22 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. The probe 9999_01_01_000005 is a no-op after this file. The default is 'admin' until 2026_09_26_233000 makes it 'user', and the probe tests read 'user'.
//   review:     0 fixed, 0 rejected
