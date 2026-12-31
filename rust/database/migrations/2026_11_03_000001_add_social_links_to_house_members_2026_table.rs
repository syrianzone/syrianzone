use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("house_members_2026", |table| {
      table.string("facebook_url").nullable().after("management_position");
      table.string("twitter_url").nullable().after("facebook_url");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_03_000001_add_social_links_to_house_members_2026_table.php (23 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md. MySQL adds the columns one statement each, in this order (compile.rs:166-179), so the second after() finds the first column.
//   review:     0 fixed, 1 rejected
