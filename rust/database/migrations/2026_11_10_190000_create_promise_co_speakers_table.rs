use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("promise_co_speakers", |table| {
      table.id();
      table.foreign_uuid("promise_id").references("promises").cascade_on_delete();
      table.foreign_uuid("speaker_id").references("promise_speakers").cascade_on_delete();
      table.string("speaker_title").nullable();
      table.tiny_integer("sort").unsigned().default(0);

      table.unique(["promise_id", "speaker_id"]);
      table.index("speaker_id");
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_10_190000_create_promise_co_speakers_table.php (27 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped. foreign_uuid is blueprint.rs:376.
//   review:     0 fixed, 0 rejected
