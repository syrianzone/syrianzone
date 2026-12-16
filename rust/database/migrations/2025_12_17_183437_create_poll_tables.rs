use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // PORT NOTE: PHP runs these drops between Schema::disableForeignKeyConstraints() and enableForeignKeyConstraints().
  // The schema of a migration's transaction cannot change the foreign key checks, so the toggle is gone. The drops
  // keep the PHP order, children first.
  tx.schema().drop_if_exists("daily_ranks").await?;
  tx.schema().drop_if_exists("daily_scores").await?;
  tx.schema().drop_if_exists("ballot_items").await?;
  tx.schema().drop_if_exists("ballots").await?;
  tx.schema().drop_if_exists("candidates").await?;
  tx.schema().drop_if_exists("polls").await?;
  tx.schema().drop_if_exists("poll_tables").await?;
  tx.schema().drop_if_exists("votes").await?;
  tx.schema().drop_if_exists("questions").await?;

  tx.schema()
    .create("polls", |table| {
      table.uuid("id").primary();
      table.string("slug").length(100).unique();
      table.string("title").length(200);
      table.string("timezone").length(64).default("Europe/Amsterdam");
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("candidates", |table| {
      table.uuid("id").primary();
      table.uuid("poll_id");
      table.string("name").length(200);
      table.string("title").length(200).nullable();
      table.text("image_url").nullable();
      table.string("category").length(32).default("minister");
      table.integer("sort").default(0);
      table.timestamps();

      // TODO(port): unverified, foreign(column).references(table, [columns]). This file has 8 of them.
      table.foreign("poll_id").references("polls", ["id"]).cascade_on_delete();
    })
    .await?;

  tx.schema()
    .create("ballots", |table| {
      table.uuid("id").primary();
      table.uuid("poll_id");
      table.timestamp("vote_day");
      table.string("voter_key").length(128);
      table.string("ip_hash").length(128).nullable();
      table.text("user_agent").nullable();
      table.timestamps();

      table.foreign("poll_id").references("polls", ["id"]).cascade_on_delete();
    })
    .await?;

  tx.schema()
    .create("ballot_items", |table| {
      table.uuid("id").primary();
      table.uuid("ballot_id");
      table.uuid("candidate_id");
      // S|A|B|C|D|F
      table.string("tier").length(1);
      table.integer("position").default(0);

      table.foreign("ballot_id").references("ballots", ["id"]).cascade_on_delete();
      table.foreign("candidate_id").references("candidates", ["id"]).cascade_on_delete();
    })
    .await?;

  tx.schema()
    .create("daily_scores", |table| {
      table.uuid("poll_id");
      table.uuid("candidate_id");
      table.timestamp("day");
      table.integer("votes").default(0);
      table.integer("score").default(0);
      // TODO(port): unverified, use_current() on a timestamp column.
      table.timestamp("updated_at").use_current();

      table.primary(["poll_id", "candidate_id", "day"]);
      table.foreign("poll_id").references("polls", ["id"]).cascade_on_delete();
      table.foreign("candidate_id").references("candidates", ["id"]).cascade_on_delete();
    })
    .await?;

  tx.schema()
    .create("daily_ranks", |table| {
      table.uuid("poll_id");
      table.uuid("candidate_id");
      table.timestamp("day");
      table.integer("rank");
      table.integer("votes");
      table.integer("score");
      // TODO(port): unverified, use_current() on a timestamp column.
      table.timestamp("created_at").use_current();

      table.primary(["poll_id", "candidate_id", "day"]);
      table.foreign("poll_id").references("polls", ["id"]).cascade_on_delete();
      table.foreign("candidate_id").references("candidates", ["id"]).cascade_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_17_183437_create_poll_tables.php (105 lines)
//   confidence: high
//   todos:      3
//   notes:      down() dropped. Not in verified.md: drop_if_exists, foreign(c).references(table, [cols]), use_current (schema.rs:188, blueprint.rs:512, 1309, 825). The two forms that migrations.md marks UNVERIFIED carry a TODO, and they are the only open items. The foreign key toggle is gone (PORT NOTE).
//   review:     3 fixed, 1 rejected
