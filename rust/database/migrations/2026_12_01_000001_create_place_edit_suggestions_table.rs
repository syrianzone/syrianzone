use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("place_edit_suggestions", |table| {
      table.id();
      table.foreign_id("place_id").references("places").cascade_on_delete();
      table.foreign_id("user_id").references("users").cascade_on_delete();
      table.string("name").length(160).nullable();
      table.string("category").length(64).nullable();
      table.text("description").nullable();
      table.decimal("lat", 10, 7).nullable();
      table.decimal("lng", 10, 7).nullable();
      table.text("note").nullable();
      table.string("status").length(20).default("pending");
      table.foreign_id("reviewed_by").nullable().references("users").null_on_delete();
      table.timestamp("reviewed_at").nullable();
      table.text("resolution_note").nullable();
      table.timestamps();

      table.index(["status", "created_at"]);
      table.index(["place_id", "status"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_12_01_000001_create_place_edit_suggestions_table.php (36 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped.
//   review:     0 fixed, 0 rejected
