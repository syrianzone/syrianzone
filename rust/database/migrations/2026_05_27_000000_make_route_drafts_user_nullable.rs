use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("route_drafts", |table| {
      // TODO(port): unverified, change() on an existing column. SQLite rebuilds route_drafts and must keep the user_id
      // foreign key with its cascade.
      table.foreign_id("user_id").nullable().change();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_27_000000_make_route_drafts_user_nullable.php (22 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. change() is blueprint.rs:1029. MySQL writes alter table .. modify (compile.rs:375-381). SQLite rebuilds the table and copies the old table constraints, the foreign key included (compile.rs:332-340, sqlite.rs:423-454). No test ran it.
//   review:     2 fixed, 0 rejected
