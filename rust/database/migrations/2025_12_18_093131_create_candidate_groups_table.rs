use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("candidate_groups", |table| {
      table.uuid("id").primary();
      table.foreign_uuid("poll_id").references("polls").cascade_on_delete();
      table.string("name");
      // e.g. 'minister', 'governor', mainly for internal mapping/legacy support and icons
      table.string("key").nullable().index();
      table.integer("sort_order").default(0);
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_18_093131_create_candidate_groups_table.php (25 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() is references("polls"). foreign_uuid is not in verified.md (blueprint.rs:376, docs/schema.md#foreign-keys).
//   review:     0 fixed, 0 rejected
