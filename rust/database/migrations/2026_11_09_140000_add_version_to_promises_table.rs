use laravel::db::AnyTransaction;

/// Optimistic locking for promise edits: every save of a promise's own fields bumps `version`, and a save that names
/// the version it read is refused once the promise has moved on. See PromiseEditor::saveIfUnchanged.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("promises", |table| {
      table.integer("version").unsigned().default(0).after("review_status");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_09_140000_add_version_to_promises_table.php (27 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped (forward-only). unsignedInteger is integer().unsigned(). after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md.
//   review:     1 fixed, 0 rejected
