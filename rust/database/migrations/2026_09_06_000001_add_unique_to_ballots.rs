use laravel::db::{AnyTransaction, Driver};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // Deduplicate existing rows (keep earliest) so the unique index can be created
  // safely on production data that was written before the constraint existed.
  if tx.driver() == Driver::MySql {
    tx.query(
      "DELETE b1 FROM ballots b1 INNER JOIN ballots b2 ON b1.poll_id = b2.poll_id AND b1.vote_day = b2.vote_day AND b1.voter_key = b2.voter_key AND b1.id > b2.id",
    )
    .statement()
    .await?;
  } else {
    // PORT NOTE: PHP grouped the duplicates and deleted each group in a loop. One correlated DELETE gives the same
    // result: the lowest id of each (poll_id, vote_day, voter_key) stays.
    tx.query(
      "DELETE FROM ballots WHERE EXISTS (SELECT 1 FROM ballots b2 WHERE b2.poll_id = ballots.poll_id AND b2.vote_day = ballots.vote_day AND b2.voter_key = ballots.voter_key AND b2.id < ballots.id)",
    )
    .delete()
    .await?;
  }

  tx.schema()
    .alter("ballots", |table| {
      // TODO(port): unverified, .name(..) on an index definition.
      table.unique(["poll_id", "vote_day", "voter_key"]).name("ballots_poll_day_voter_unique");
      table.index(["poll_id", "vote_day"]).name("ballots_poll_day_index");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_06_000001_add_unique_to_ballots.php (46 lines)
//   confidence: high
//   todos:      1
//   notes:      PHP 'mysql' only, so Driver::MySql only; the non-MySQL group-by loop became one DELETE .. WHERE EXISTS (migrations.md 8.3). The key columns are NOT NULL, so both forms keep MIN(id) of each group. Named indexes use IndexDefinition::name (blueprint.rs:1231), UNVERIFIED in migrations.md section 5. down() dropped.
//   review:     2 fixed, 2 rejected
