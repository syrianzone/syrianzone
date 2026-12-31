use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("answer_social_posts", |table| {
      table.uuid("id").primary();
      // Apache Answer ids are numeric strings up to 20 digits; 32 leaves headroom.
      table.string("answer_id").length(32).unique();
      table.string("question_id").length(32);
      table.string("title");
      table.string("url");
      table.text("caption");
      table.string("status").length(16).default("sending").index();
      table.string("x_post_id").nullable().unique();
      table.text("last_error").nullable();
      table.timestamp("posted_at").nullable();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_01_120000_create_answer_social_posts_table.php (31 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema.
//   review:     0 fixed, 0 rejected
