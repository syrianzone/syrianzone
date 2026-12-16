use laravel::db::AnyTransaction;

/// `daily_ranks` held a per-day snapshot of the leaderboard standings. Nothing reads it: the leaderboard sums
/// `daily_scores`, the DailyRank model was removed, and only the staging seeder ever wrote it. It is dropped rather
/// than carried through every future poll-schema change.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema().drop_if_exists("daily_ranks").await
}

// PORT STATUS
//   source:     database/migrations/2026_11_13_000000_drop_daily_ranks_table.php (36 lines)
//   confidence: high
//   todos:      0
//   notes:      down() (which recreated the table) dropped, forward-only.
//   review:     0 fixed, 0 rejected
