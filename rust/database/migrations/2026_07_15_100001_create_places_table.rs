use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("places", |table| {
      table.id();
      table.foreign_id("user_id").references("users").cascade_on_delete();
      table.string("name").length(160);
      table.string("category").length(32).index();
      table.text("description");
      table.decimal("lat", 10, 7);
      table.decimal("lng", 10, 7);
      table.enumeration("status", ["pending", "approved", "rejected"]).default("pending");
      table.text("rejection_reason").nullable();
      table.integer("likes_count").unsigned().default(0);
      table.integer("saves_count").unsigned().default(0);
      table.integer("comments_count").unsigned().default(0);
      table.timestamp("approved_at").nullable();
      table.timestamps();
      table.index(["lat", "lng"]);
      table.index(["status", "category"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_15_100001_create_places_table.php (34 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() written out as references("users"). unsignedInteger is integer().unsigned() (migrations.md section 4): both parts are in verified.md 11.1, the pair is not. integer() makes Type::Integer, so unsigned() is valid (blueprint.rs:858) and compiles to "int unsigned" on MySQL only (compile.rs:835).
//   review:     0 fixed, 1 rejected
