use laravel::db::AnyTransaction;

/// Brings place reports back (dropped in 2026_07_16_200003). Google Play's user-generated-content policy requires an
/// in-app way to flag content, and the mobile app shares this endpoint with the web.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("place_reports", |table| {
      table.id();
      table.foreign_id("place_id").references("places").cascade_on_delete();
      table.foreign_id("user_id").references("users").cascade_on_delete();
      table.string("reason").length(32);
      table.text("details").nullable();
      // open | resolved | dismissed
      table.string("status").length(16).default("open");
      table.timestamps();
      table.unique(["place_id", "user_id"]);
      table.index(["status", "created_at"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_11_120000_recreate_place_reports_table.php (34 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() with no argument written out as references("places") and references("users").
//   review:     0 fixed, 0 rejected
