use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("guess_who_categories", |table| {
      table.id();
      table.string("name_ar");
      table.string("name_en");
      table.string("slug").unique();
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("guess_who_characters", |table| {
      table.id();
      table.foreign_id("category_id").references("guess_who_categories").cascade_on_delete();
      table.string("name_ar");
      table.string("name_en");
      table.string("image_path");
      // e.g. {"gender": "male", "glasses": true}
      table.json("attributes").nullable();
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("guess_who_games", |table| {
      table.id();
      table.uuid("room_code").unique();
      table.foreign_id("category_id").references("guess_who_categories").cascade_on_delete();
      // local session UUID
      table.string("player_1_session");
      table.string("player_2_session").nullable();
      table.foreign_id("player_1_character_id").nullable().references("guess_who_characters");
      table.foreign_id("player_2_character_id").nullable().references("guess_who_characters");
      // lobby, selecting, playing, finished
      table.string("status").default("lobby");
      table.string("winner_session").nullable();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_06_06_203000_create_guess_who_tables.php (50 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained('t') is references("t"); the two character keys have no delete action, as in PHP.
//   review:     0 fixed, 0 rejected
