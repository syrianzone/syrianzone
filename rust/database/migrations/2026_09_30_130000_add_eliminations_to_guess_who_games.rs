use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("guess_who_games", |table| {
      // Each player's eliminated characters, kept server-side so a refresh resumes the board and only the count is
      // shared with the opponent.
      table.json("player_1_eliminated").nullable().after("player_2_character_id");
      table.json("player_2_eliminated").nullable().after("player_1_eliminated");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_30_130000_add_eliminations_to_guess_who_games.php (24 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md. MySQL adds the columns one statement each, in this order (compile.rs:166-179), so the second after() finds the first column.
//   review:     0 fixed, 1 rejected
