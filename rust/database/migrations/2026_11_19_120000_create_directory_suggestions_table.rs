use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("directory_suggestions", |table| {
      table.id();
      table.string("module").length(32).index();
      table.string("kind").length(16).index(); // add | edit
      table.string("target_id").length(128).nullable().index();
      table.string("target_label").length(255).nullable();
      table.string("title").length(200);
      table.json("payload").nullable();
      table.text("details");
      table.string("source_url").length(2048).nullable();
      table.foreign_id("user_id").nullable().references("users").null_on_delete();
      table.string("status").length(16).default("pending").index(); // pending | accepted | dismissed
      table.foreign_id("reviewed_by").nullable().references("users").null_on_delete();
      table.timestamp("reviewed_at").nullable();
      table.text("resolution_note").nullable();
      table.timestamps();

      table.index(["module", "status", "created_at"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_19_120000_create_directory_suggestions_table.php (36 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped.
//   review:     0 fixed, 0 rejected
