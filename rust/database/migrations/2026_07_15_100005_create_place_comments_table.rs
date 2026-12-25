use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("place_comments", |table| {
      table.id();
      table.foreign_id("place_id").references("places").cascade_on_delete();
      table.foreign_id("user_id").references("users").cascade_on_delete();
      table.string("body").length(500);
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_15_100005_create_place_comments_table.php (23 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() written out as references("places") and references("users"). Every form is in verified.md 11.1. 2026_07_16_200002 drops this table again.
//   review:     0 fixed, 0 rejected
