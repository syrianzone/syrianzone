use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("users", |table| {
      table.id();
      table.string("name");
      table.string("email").unique();
      table.timestamp("email_verified_at").nullable();
      table.string("password");
      table.remember_token();
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("password_reset_tokens", |table| {
      table.string("email").primary();
      table.string("token");
      table.timestamp("created_at").nullable();
    })
    .await?;

  // PORT NOTE: the Rust session driver reads this table, so it keeps the framework's shape (DECISIONS.md, Database).
  // Two columns differ from PHP. user_id is a signed big integer, PHP has an unsigned one (foreignId). last_activity
  // is a timestamp, PHP has an integer of Unix seconds, so its index is on a datetime column.
  tx.schema()
    .create("sessions", |table| {
      table.string("id").primary();
      table.big_integer("user_id").nullable().index();
      table.string("ip_address").length(45).nullable();
      table.text("user_agent").nullable();
      table.long_text("payload");
      table.timestamp("last_activity").index();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/0001_01_01_000000_create_users_table.php (43 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. users equals PHP. password_reset_tokens is ported for parity, no code reads it. sessions keeps the skeleton shape (PORT NOTE): user_id is signed, and last_activity is a timestamp with its index, not an integer.
//   review:     1 fixed, 0 rejected
