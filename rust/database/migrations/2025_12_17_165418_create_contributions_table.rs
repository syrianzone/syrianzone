use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("contributions", |table| {
      table.id();
      table.foreign_id("contributor_id").references("contributors").cascade_on_delete();
      table.string("repository");
      // PR, Issue, etc.
      table.string("type");
      table.string("url").nullable();
      table.text("description").nullable();
      table.date("date");
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_17_165418_create_contributions_table.php (27 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() is references("contributors"), onDelete('cascade') is cascade_on_delete(). Every form is in verified.md 11.1.
//   review:     0 fixed, 0 rejected
