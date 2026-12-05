use laravel::db::AnyTransaction;

/// Who deleted an account decides what a later sign-in does, and when it is erased. Both columns stay null on rows
/// deleted before this release, which keeps them out of the purge and on their old sign-in behaviour.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // PORT NOTE: the closure cannot await, so the hasColumn checks of the PHP closure are read first.
  let has_deleted_by = tx.schema().has_column("users", "deleted_by").await?;
  let has_purged_at = tx.schema().has_column("users", "purged_at").await?;
  // TODO(port): unverified, empty alter when both columns exist. The source pushes no DDL step for it (compile.rs:156-190).
  tx.schema()
    .alter("users", |table| {
      if !has_deleted_by {
        // `self` or `admin`; deleted_at is when the grace period began.
        table.string("deleted_by").length(16).nullable();
      }
      if !has_purged_at {
        table.timestamp("purged_at").nullable();
      }
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_30_100000_add_deletion_markers_to_users_table.php (37 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. If both columns exist the alter is empty (the TODO): by the source it runs no DDL, on SQLite only the sqlite_master read (schema.rs:520-531), the same no-op as PHP. No CI run proves it, and a fresh database never takes that path.
//   review:     2 fixed, 0 rejected
