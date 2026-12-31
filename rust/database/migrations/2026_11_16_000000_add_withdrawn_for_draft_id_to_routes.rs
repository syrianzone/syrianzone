use laravel::db::AnyTransaction;

/// Which pending edit took a live route off the map.
///
/// A transit editor's edit withdraws the route it targets until the edit is reviewed; rejecting or withdrawing that
/// edit puts the route back. Without a record of which draft caused the withdrawal, ending the review of any other
/// suggestion for the same route could republish it while the edit that withdrew it was still pending. Restoration now
/// requires this column to name the draft whose review ended; any other status change clears it.
///
/// Additive and nullable, so the previous release keeps working during a blue/green switch (ADR-0003).
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("routes", |table| {
      table.big_integer("withdrawn_for_draft_id").unsigned().nullable().after("status");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_16_000000_add_withdrawn_for_draft_id_to_routes.php (35 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. unsignedBigInteger is big_integer().unsigned(). after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md.
//   review:     1 fixed, 0 rejected
