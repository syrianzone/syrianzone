use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("contributors", |table| {
      table.id();
      table.string("name");
      table.string("avatar_url").nullable();
      table.string("profile_url").nullable();
      table.integer("total_contributions").default(0);
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_17_165415_create_contributors_table.php (25 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. Pure schema, every form is in verified.md 11.1.
//   review:     0 fixed, 0 rejected
