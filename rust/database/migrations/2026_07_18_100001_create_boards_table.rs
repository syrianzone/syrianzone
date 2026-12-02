use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // One row per user holding the whole layout document. A row-per-widget schema would need ordering columns and a
  // transaction on every drag, and buys nothing at this scale.
  tx.schema()
    .create("boards", |table| {
      table.id();
      table.foreign_id("user_id").unique().references("users").cascade_on_delete();
      table.small_integer("version").unsigned().default(1);
      table.json("document");
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_18_100001_create_boards_table.php (26 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() written out as references("users"), with unique() before it (migrations.md section 5). unsignedSmallInteger is small_integer().unsigned(): both parts are in verified.md 11.1, the pair is not. small_integer() makes Type::Integer, so unsigned() is valid (blueprint.rs:155, 858). ColumnDefinition::unique returns the column, and references is a method of the column (blueprint.rs:990, 1058).
//   review:     0 fixed, 1 rejected
