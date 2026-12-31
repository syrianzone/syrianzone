use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("candidates", |table| {
      // X username without the @. When the person has no account this
      // holds the official account of the ministry they work in.
      table.string("x_handle").length(16).nullable().after("title");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_08_31_120000_add_x_handle_to_candidates_table.php (24 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; after() is MySQL only.
//   review:     0 fixed, 0 rejected
