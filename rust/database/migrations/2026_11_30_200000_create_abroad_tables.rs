use laravel::db::AnyTransaction;

/// The Syrians-abroad directory (/abroad): host countries and the resources listed for them. A resource with no country
/// applies to Syrians anywhere. First rows come from resources/data/abroad.json (datasets:seed-once abroad).
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if !tx.schema().has_table("abroad_countries").await? {
    tx.schema()
      .create("abroad_countries", |table| {
        table.id();
        table.string("slug").length(64).unique();
        // TODO(port): unverified, char column with length (blueprint.rs:191, 882)
        table.char("iso2").length(2).unique();
        table.string("name_ar");
        table.string("name_en");
        table.integer("sort_order").unsigned().default(0).index();
        table.boolean("is_active").default(true).index();
        table.timestamps();
      })
      .await?;
  }

  if !tx.schema().has_table("abroad_resources").await? {
    tx.schema()
      .create("abroad_resources", |table| {
        table.id();
        table.string("slug").length(96).unique();
        table
          .foreign_id("abroad_country_id")
          .nullable()
          .references("abroad_countries")
          .null_on_delete();
        table.string("kind").length(32).index();
        table.string("name_ar");
        table.string("name_original").nullable();
        // BCP 47 language of name_original, so screen readers pronounce it right.
        table.string("name_original_lang").length(8).nullable();
        table.string("publisher").nullable();
        table.string("url").length(2048);
        table.json("languages");
        table.json("topics");
        table.text("description_ar");
        table.json("channels").nullable();
        table.string("internal_path").nullable();
        table.boolean("sensitive").default(false);
        table.string("source_url").length(2048);
        table.date("verified_at");
        table.string("verified_via").length(16);
        // Monthly automated link check (abroad:check-links): ok, blocked, broken or unreachable (see CheckAbroadLinks).
        table.string("link_status").length(16).nullable().index();
        table.small_integer("link_http_status").unsigned().nullable();
        table.timestamp("link_checked_at").nullable();
        table.integer("sort_order").unsigned().default(0).index();
        table.boolean("is_active").default(true).index();
        table.timestamps();
      })
      .await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_30_200000_create_abroad_tables.php (67 lines)
//   confidence: high
//   todos:      1
//   notes:      pure schema; down() dropped. char("iso2").length(2) is not in verified.md and no CI run has compiled it (the TODO): check that MySQL gets char(2). No PHP migration drops a key or index of these tables by name.
//   review:     2 fixed, 1 rejected
