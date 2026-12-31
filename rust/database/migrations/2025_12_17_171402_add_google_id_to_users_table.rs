use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("users", |table| {
      table.string("google_id").nullable().after("email");
      table.string("avatar_url").nullable().after("google_id");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_17_171402_add_google_id_to_users_table.php (22 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped (its body was empty). .after(..) is not in verified.md (blueprint.rs:941): MySQL places the column, SQLite ignores it.
//   review:     0 fixed, 1 rejected
