use laravel::db::AnyTransaction;

/// The wildlife guide's species, editable without a pull request (docs/modules/wildlife.md). Each row holds the record
/// in the shape of resources/data/wildlife.json twice over: `record` is what the public pages show, `draft` is an edit
/// waiting for someone with `wildlife.publish`.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("wildlife_species", |table| {
      table.id();
      table.string("slug").length(80).unique();
      table.integer("position").unsigned().default(0).index();
      table.json("record").nullable();
      table.json("draft").nullable();
      table.boolean("is_hidden").default(false);
      table.integer("version").unsigned().default(1);
      table.foreign_id("draft_updated_by").nullable().references("users").null_on_delete();
      table.timestamp("draft_updated_at").nullable();
      table.foreign_id("published_by").nullable().references("users").null_on_delete();
      table.timestamp("published_at").nullable();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_27_120000_create_wildlife_species_table.php (37 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped.
//   review:     0 fixed, 0 rejected
