use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("personal_access_tokens", |table| {
      table.id();
      table.morphs("tokenable");
      table.text("name");
      table.string("token").length(64).unique();
      table.text("abilities").nullable();
      table.timestamp("last_used_at").nullable();
      table.timestamp("expires_at").nullable().index();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_17_165237_create_personal_access_tokens_table.php (27 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. Same columns as the probe 9999_01_01_000006 (verified.md 11.1), which is a no-op after this file.
//   review:     0 fixed, 0 rejected
