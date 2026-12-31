use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("place_photos", |table| {
      table.id();
      table.foreign_id("place_id").references("places").cascade_on_delete();
      table.string("original_path");
      table.string("display_path");
      table.string("thumb_path");
      table.small_integer("sort").unsigned().default(0);
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_15_100002_create_place_photos_table.php (25 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() written out as references("places"). unsignedSmallInteger is small_integer().unsigned() (migrations.md section 4): both parts are in verified.md 11.1, the pair is not. small_integer() makes Type::Integer, so unsigned() is valid (blueprint.rs:155, 858).
//   review:     0 fixed, 1 rejected
