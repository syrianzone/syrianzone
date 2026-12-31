use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("route_drafts", |table| {
      table.integer("color_index").nullable().after("price");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_06_000002_add_color_index_to_route_drafts.php (22 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; after() is MySQL only.
//   review:     0 fixed, 0 rejected
