use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  let has_official_entity_id = tx.schema().has_column("gov_apps", "official_entity_id").await?;
  let has_overview_ar = tx.schema().has_column("gov_apps", "overview_ar").await?;
  let has_features = tx.schema().has_column("gov_apps", "features").await?;
  let has_requirements = tx.schema().has_column("gov_apps", "requirements").await?;
  let has_faqs = tx.schema().has_column("gov_apps", "faqs").await?;
  let has_verified_at = tx.schema().has_column("gov_apps", "verified_at").await?;

  tx.schema()
    .alter("gov_apps", |table| {
      if !has_official_entity_id {
        table.string("official_entity_id").length(128).nullable().after("description_ar").index();
      }
      if !has_overview_ar {
        table.text("overview_ar").nullable().after("official_entity_id");
      }
      if !has_features {
        table.json("features").nullable().after("overview_ar");
      }
      if !has_requirements {
        table.json("requirements").nullable().after("features");
      }
      if !has_faqs {
        table.json("faqs").nullable().after("requirements");
      }
      if !has_verified_at {
        table.date("verified_at").nullable().after("faqs");
      }
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_22_100000_add_guide_fields_to_gov_apps_table.php (45 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. PHP's in-closure Schema::hasColumn guards read as flags before alter (migrations.md section 6). after() is read from blueprint.rs:941 and compile.rs:698 (MySQL only), it is not in verified.md. after() and index() both return &mut ColumnDefinition (blueprint.rs:941, 996), as in 2025_12_17_194246.
//   review:     0 fixed, 1 rejected
