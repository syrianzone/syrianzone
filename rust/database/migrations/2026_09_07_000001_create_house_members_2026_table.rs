use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("house_members_2026", |table| {
      table.id();
      table.string("name_ar");
      table.string("governorate_ar").nullable();
      table.string("district").nullable();
      table.string("town").nullable();
      // M|F
      table.string("gender").length(2).nullable();
      table.integer("birth_year").nullable();
      table.integer("age").nullable();
      table.string("selection_method").nullable();
      table.string("category").nullable();
      table
        .enumeration("status", ["active", "resigned", "dead", "inactive"])
        .default("active")
        .index();
      table.string("member_number").nullable().unique();
      table.string("management_position").nullable();
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_07_000001_create_house_members_2026_table.php (33 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; enum became enumeration.
//   review:     0 fixed, 0 rejected
