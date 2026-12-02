use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("hotels", |table| {
      table.id();
      table.uuid("hala_syria_id").unique();
      table.string("name").length(255);
      table.string("name_ar").length(255).nullable();
      table.string("city").length(100).index();
      table.string("city_ar").length(100).nullable();
      table.string("city_slug").length(100);
      table.string("slug").length(255).unique();
      table.decimal("lat", 10, 7);
      table.decimal("lng", 10, 7);
      table.tiny_integer("star_rating").nullable();
      table.decimal("rating", 3, 1).nullable();
      table.integer("review_count").unsigned().default(0);
      table.decimal("now_show_rate", 10, 2).nullable();
      table.string("currency").length(5).default("USD");
      table.string("address").length(500).nullable();
      table.string("address_ar").length(500).nullable();
      table.string("phone").length(50).nullable();
      table.string("email").length(255).nullable();
      table.text("description").nullable();
      table.text("description_ar").nullable();
      table.json("images").nullable();
      table.boolean("has_restaurant").default(false);
      table.boolean("has_swimming_pool").default(false);
      table.boolean("has_spa").default(false);
      table.boolean("has_fitness_center").default(false);
      table.boolean("has_parking").default(false);
      table.boolean("has_airport_shuttle").default(false);
      table.boolean("has_bar").default(false);
      table.boolean("has_room_service").default(false);
      table.string("source_url").length(1000);
      table.timestamp("last_synced_at").nullable();
      table.timestamps();

      table.index(["lat", "lng"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_07_25_100001_create_hotels_table.php (54 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; unsignedInteger became integer().unsigned().
//   review:     0 fixed, 0 rejected
