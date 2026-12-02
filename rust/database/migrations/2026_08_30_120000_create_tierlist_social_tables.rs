use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("tierlist_social_states", |table| {
      table.uuid("id").primary();
      table.foreign_uuid("poll_id").unique().references("polls").cascade_on_delete();
      // TODO(port): unverified, char(..).length(N). This file has 5 of them.
      table.char("observed_hash").length(64);
      table.json("observed_snapshot");
      table.timestamp("observed_at");
      table.char("published_hash").length(64);
      table.json("published_snapshot");
      table.timestamp("published_at").nullable();
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("tierlist_social_posts", |table| {
      table.uuid("id").primary();
      table.foreign_uuid("poll_id").references("polls").cascade_on_delete();
      table.char("transition_hash").length(64).unique();
      table.char("before_hash").length(64);
      table.char("after_hash").length(64);
      table.json("before_snapshot");
      table.json("after_snapshot");
      table.text("text");
      table.string("status").length(32).default("pending").index();
      table.integer("attempts").unsigned().default(0);
      table.small_integer("last_http_status").unsigned().nullable();
      table.string("last_error").length(255).nullable();
      table.string("x_post_id").length(64).nullable().unique();
      table.timestamp("attempted_at").nullable();
      table.timestamp("posted_at").nullable();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_08_30_120000_create_tierlist_social_tables.php (48 lines)
//   confidence: high
//   todos:      1
//   notes:      pure schema; foreignUuid('poll_id')->unique()->constrained() became foreign_uuid().unique().references("polls") (polls.id is a uuid in the ported 2025_12_17_183437). The column unique makes the named index tierlist_social_states_poll_id_unique on SQLite too (compile.rs:559-565), which 2026_08_31_150000 drops. char(..).length(N) is UNVERIFIED in migrations.md section 4.
//   review:     2 fixed, 1 rejected
