use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("guess_who_games", |table| {
      // Whose turn it is, by session id. Null until both players have chosen a secret; the server owns the turn now
      // (see the migration plan), so out-of-turn moves can be refused.
      table.string("turn_session").nullable().after("status");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_30_120000_add_turn_session_to_guess_who_games.php (24 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md.
//   review:     0 fixed, 1 rejected
