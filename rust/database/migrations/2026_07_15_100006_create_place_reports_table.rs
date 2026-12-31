use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("place_reports", |table| {
      table.id();
      table.foreign_id("place_id").references("places").cascade_on_delete();
      table.foreign_id("user_id").references("users").cascade_on_delete();
      table.string("reason").length(32);
      table.text("details").nullable();
      table.enumeration("status", ["open", "resolved", "dismissed"]).default("open");
      table.timestamps();
      table.unique(["place_id", "user_id"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_15_100006_create_place_reports_table.php (26 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() written out as references("places") and references("users"). Every form is in verified.md 11.1. 2026_07_16_200003 drops this table, 2026_11_11_120000 creates it again.
//   review:     0 fixed, 0 rejected
