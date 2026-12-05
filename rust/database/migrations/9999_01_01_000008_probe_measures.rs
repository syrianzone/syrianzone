use laravel::db::AnyTransaction;

/// The column types that SQLite and MySQL treat differently, for the MySQL probes, and the table of the tests of
/// `src/support/eloquent.rs` and `src/support/pagination.rs`.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_measures", |table| {
      // $table->uuid('id')->primary(), the key of a `HasUuids` model
      table.uuid("id").primary();
      table.string("code").length(40).unique();
      table.string("name");
      table.integer("votes").default(0);
      // $table->decimal('lat', 10, 7)->nullable(), which PHP casts to `float`
      table.decimal("lat", 10, 7).nullable();
      table.decimal("price", 12, 2).nullable();
      table.double("score").nullable();
      table.big_integer("big").unsigned().default(0);
      table.json("meta").nullable();
      // A JSON list in a TEXT column: PHP casts it to `array` all the same.
      table.text("tags").nullable();
      table.enumeration("kind", ["bus", "micro"]).default("bus");
      table.date("seen_on").nullable();
      table.date_time("starts_at").nullable();
      table.timestamp("checked_at").nullable();
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("probe_people", |table| {
      table.id();
      table.string("name");
    })
    .await
}
