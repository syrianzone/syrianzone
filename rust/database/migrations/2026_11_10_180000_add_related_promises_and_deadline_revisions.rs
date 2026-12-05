use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("promises", |table| {
      table.date("original_deadline_date").nullable().after("deadline_reasoning");
      table.string("original_deadline_wording").nullable().after("original_deadline_date");
      table
        .tiny_integer("postponed_count")
        .unsigned()
        .default(0)
        .after("original_deadline_wording");
    })
    .await?;

  tx.schema()
    .create("promise_relations", |table| {
      table.foreign_uuid("promise_id").references("promises").cascade_on_delete();
      table.foreign_uuid("related_promise_id").references("promises").cascade_on_delete();
      table.string("relation_type").length(24).default("related");
      table.primary(["promise_id", "related_promise_id"]);
      table.index("related_promise_id");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_10_180000_add_related_promises_and_deadline_revisions.php (38 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. foreignUuid()->constrained('promises') is foreign_uuid().references("promises") (blueprint.rs:376). after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md. MySQL adds the columns one statement each, in this order (compile.rs:166-179), so each after() finds the column before it.
//   review:     1 fixed, 0 rejected
