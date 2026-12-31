use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("guess_who_games", |table| {
      // TODO(port): unverified, change() on an existing column. SQLite rebuilds guess_who_games and must keep the
      // category_id foreign key with its cascade.
      table.foreign_id("category_id").nullable().change();
      table.json("character_ids").nullable().after("category_id");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_06_06_205500_update_guess_who_games_for_selections.php (23 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. change() is blueprint.rs:1029. MySQL writes alter table .. modify, then add .. after (compile.rs:375-381, 696-702). SQLite rebuilds the table for the change and adds character_ids at the end; the rebuild copies the old table constraints, the foreign keys included (compile.rs:332-340, sqlite.rs:423-454). No test ran it.
//   review:     2 fixed, 0 rejected
