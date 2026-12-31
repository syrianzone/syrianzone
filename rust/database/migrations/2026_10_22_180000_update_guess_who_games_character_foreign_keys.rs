use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("guess_who_games", |table| {
      // TODO(port): unverified, drop_foreign with the columns of the foreign key.
      table.drop_foreign(["player_1_character_id"]);
      table.drop_foreign(["player_2_character_id"]);

      // TODO(port): unverified, foreign(column).references(table, [columns]).
      table
        .foreign("player_1_character_id")
        .references("guess_who_characters", ["id"])
        .null_on_delete();

      table
        .foreign("player_2_character_id")
        .references("guess_who_characters", ["id"])
        .null_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_10_22_180000_update_guess_who_games_character_foreign_keys.php (41 lines)
//   confidence: high
//   todos:      2
//   notes:      down() dropped. drop_foreign and foreign(c).references(table, [cols]) are not in verified.md (blueprint.rs:660, 512, 1309). The dropped names are guess_who_games_player_N_character_id_foreign, the names that 2026_06_06_203000 gave. SQLite rebuilds the table.
//   review:     0 fixed, 0 rejected
