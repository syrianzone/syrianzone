use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("pop_demographics", |table| {
      table.id();
      table.string("data_type").index();
      table.integer("source_id").index();
      table.string("city_name");
      table.integer("value");
      table.string("source_url").nullable();
      table.date("date").nullable();
      table.text("note").nullable();
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("pop_rainfall", |table| {
      table.id();
      table.string("pcode").index();
      table.year("year");
      table.float("rainfall");
      table.float("rainfall_avg");
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("pop_environmental_log", |table| {
      table.id();
      table.string("city_name").unique();
      table.float("lat");
      table.float("lon");
      table.big_integer("population_ref").nullable();
      table.json("current_conditions");
      table.json("forecast_summary");
      table.json("climate_trends");
      table.json("air_quality");
      table.json("drought_risk");
      table.json("historical_summary");
      table.timestamp("last_updated_at");
      table.timestamps();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_01_17_145122_create_population_atlas_tables.php (55 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. year and float are not in verified.md (blueprint.rs:338, 169): year is an integer on SQLite, float is float(53) on MySQL, as in PHP.
//   review:     0 fixed, 1 rejected
