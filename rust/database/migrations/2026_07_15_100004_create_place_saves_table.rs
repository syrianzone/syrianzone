use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("place_saves", |table| {
      table.id();
      table.foreign_id("place_id").references("places").cascade_on_delete();
      table.foreign_id("user_id").references("users").cascade_on_delete();
      table.timestamps();
      table.unique(["place_id", "user_id"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_15_100004_create_place_saves_table.php (23 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() written out as references("places") and references("users"). Every form is in verified.md 11.1.
//   review:     0 fixed, 0 rejected
