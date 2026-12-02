use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("tierlist_social_states", |table| {
      table.string("group_key").length(32).default("").after("poll_id");
    })
    .await?;
  tx.schema()
    .alter("tierlist_social_states", |table| {
      table.unique(["poll_id", "group_key"]);
    })
    .await?;
  tx.schema()
    .alter("tierlist_social_states", |table| {
      // TODO(port): unverified, drop_unique with an index name, on SQLite and MySQL. On MySQL the poll_id foreign key
      // then rests on the (poll_id, group_key) unique made above, as in PHP.
      table.drop_unique("tierlist_social_states_poll_id_unique");
    })
    .await?;

  tx.schema()
    .alter("tierlist_social_posts", |table| {
      table.string("group_key").length(32).nullable().after("poll_id");
    })
    .await?;

  // Existing rows hold the combined all-groups snapshot; per-group
  // detection rebaselines silently on its first run (FR-003).
  tx.query("DELETE FROM tierlist_social_states").delete().await?;

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_08_31_150000_add_group_key_to_tierlist_social_tables.php (49 lines)
//   confidence: high
//   todos:      1
//   notes:      DB::table()->delete() became tx.query("DELETE ..").delete() (migrations.md 8.3, neutral/query.rs:543). drop_unique on SQLite is a plain `drop index`, no table rebuild (compile.rs:269-281, 1114-1123). down() dropped.
//   review:     4 fixed, 1 rejected
