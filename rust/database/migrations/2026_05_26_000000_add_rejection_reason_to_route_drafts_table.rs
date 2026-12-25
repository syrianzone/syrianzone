use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("route_drafts", |table| {
      table.text("rejection_reason").nullable().after("status");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_26_000000_add_rejection_reason_to_route_drafts_table.php (22 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped (forward-only). after() acts on MySQL only (blueprint.rs:941, compile.rs:696-702).
//   review:     0 fixed, 0 rejected
