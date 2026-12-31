use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("users", |table| {
      // TODO(port): users.permissions comes from 2026_07_21_130000, which is in unit w3-migrations-1 and is not ported yet.
      // Until it lands, MySQL fails this alter with an unknown column. SQLite ignores after().
      table.json("permission_scopes").nullable().after("permissions");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_22_000000_add_permission_scopes_to_users_table.php (22 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md. The file compiles alone, but the MySQL run needs 2026_07_21_130000 (wave 3) first.
//   review:     1 fixed, 1 rejected
