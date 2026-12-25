use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("fake_news_claim_stats", |table| {
      table.string("claim_id").length(32).primary();
      table.big_integer("true_count").unsigned().default(0);
      table.big_integer("false_count").unsigned().default(0);
    })
    .await?;

  tx.schema()
    .create("fake_news_score_stats", |table| {
      table.tiny_integer("score").unsigned().primary();
      table.big_integer("runs_count").unsigned().default(0);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_25_100000_create_fake_news_test_stats_tables.php (28 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped.
//   review:     0 fixed, 0 rejected
