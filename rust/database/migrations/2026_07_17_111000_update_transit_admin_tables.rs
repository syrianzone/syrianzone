use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("routes", |table| {
      // TODO(port): unverified, change() on an existing column. On MySQL it must turn the enum into varchar(50) with
      // "alter table routes modify" (compile.rs:379). SQLite rebuilds routes, which route_drafts.route_id references.
      table.string("status").length(50).default("published").change();
    })
    .await?;

  tx.schema()
    .create("transit_route_logs", |table| {
      table.id();
      table.string("route_id").nullable();
      table.string("action"); // approved, disapproved, restored, hidden, combined, split, moved
      table.text("description");
      table.foreign_id("user_id").nullable().references("users").null_on_delete();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_17_111000_update_transit_admin_tables.php (33 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. change() is not in verified.md (blueprint.rs:1029, docs/schema.md, the TODO): it replaces the whole column, so the enum of routes.status becomes varchar(50). MySQL gets "alter table routes modify" with the full column definition (compile.rs:375). It was never run, so read the DDL in the MySQL job: PHP made varchar(50) NOT NULL DEFAULT 'published'. SQLite rebuilds routes, which route_drafts.route_id references since 2026_07_17_000000: the migrator has SQLite foreign keys off for the step and checks every reference before the commit (migrations.rs:283, schema.rs:407, sqlite.rs:265), so no on delete action runs. No test ran it: check both CI jobs. onDelete('set null') is null_on_delete.
//   review:     2 fixed, 0 rejected
