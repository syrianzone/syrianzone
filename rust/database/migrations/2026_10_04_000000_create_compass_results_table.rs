use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // One row per completed compass run. `answers` holds the raw responses so a run can be resumed / re-scored;
  // `scores`/`align` are the computed vectors (denormalised for fast listing). `share_id` is the account-independent
  // share key: identical version+answers hash to the same key for every user.
  tx.schema()
    .create("compass_results", |table| {
      table.id();
      table.foreign_id("user_id").nullable().references("users").cascade_on_delete();
      table.string("version").length(16); // short | standard | full
      table.string("share_id").length(40).nullable();
      table.json("answers");
      table.json("scores");
      table.json("align");
      table.string("top_figure").nullable();
      table.decimal("top_score", 5, 4).nullable();
      table.string("spectrum").length(64).nullable();
      table.decimal("consistency", 5, 4).nullable();
      table.small_integer("answered").unsigned().default(0);
      table.timestamps();

      table.index(["user_id", "created_at"]);
      table.unique("share_id"); // account-independent share key (nullable = private)
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_10_04_000000_create_compass_results_table.php (38 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() is references("users"). unique('share_id') keeps the single string, so the index name stays compass_results_share_id_unique.
//   review:     0 fixed, 0 rejected
