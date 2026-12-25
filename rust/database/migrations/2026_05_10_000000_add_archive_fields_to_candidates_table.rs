use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // PORT NOTE: the closure cannot await, so the hasColumn checks of the PHP closure are read first.
  let has_status = tx.schema().has_column("candidates", "status").await?;
  let has_term_started_at = tx.schema().has_column("candidates", "term_started_at").await?;
  let has_term_ended_at = tx.schema().has_column("candidates", "term_ended_at").await?;
  let has_archive_reason = tx.schema().has_column("candidates", "archive_reason").await?;
  let has_successor_id = tx.schema().has_column("candidates", "successor_id").await?;

  tx.schema()
    .alter("candidates", |table| {
      if !has_status {
        // TODO(port): unverified, enumeration as a native ENUM on MySQL (verified.md 18).
        table.enumeration("status", ["active", "archived"]).default("active").after("category");
        table.index("status");
      }
      if !has_term_started_at {
        table.date("term_started_at").nullable().after("status");
      }
      if !has_term_ended_at {
        table.date("term_ended_at").nullable().after("term_started_at");
      }
      if !has_archive_reason {
        table.string("archive_reason").length(200).nullable().after("term_ended_at");
      }
      if !has_successor_id {
        table.uuid("successor_id").nullable().after("archive_reason");
        // TODO(port): unverified, foreign(column).references(table, [columns]), and an alter that adds a foreign key.
        // SQLite rebuilds candidates for it (compile.rs:163).
        table.foreign("successor_id").references("candidates", ["id"]).null_on_delete();
      }
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_05_10_000000_add_archive_fields_to_candidates_table.php (50 lines)
//   confidence: high
//   todos:      2
//   notes:      down() dropped. The hasColumn guards are flags read before the alter (migrations.md section 6, PORT NOTE). foreign(c).references(table, [cols]) is blueprint.rs:512, 1309; MySQL writes enum(..) (compile.rs:853), as PHP did. after() acts on MySQL only (compile.rs:696-702). With all five columns present the alter is empty, a path a fresh database never takes.
//   review:     4 fixed, 0 rejected
