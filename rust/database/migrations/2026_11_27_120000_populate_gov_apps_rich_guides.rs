use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if !tx.schema().has_table("gov_apps").await? || !tx.schema().has_column("gov_apps", "overview_ar").await? {
    return Ok(());
  }

  // TODO(port): calls crate::seeders::gov_apps_seeder::apply_guides(None), not ported yet (w8-seeders-root-to-staging-1).
  // Read its real signature when it lands. It must run on `tx`: on SQLite the guide columns are not committed yet, and
  // PHP ran no transaction here. With no argument it creates no row on an empty gov_apps table, so a fresh database
  // gets nothing from it.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_27_120000_populate_gov_apps_rich_guides.php (23 lines)
//   confidence: medium
//   todos:      1
//   notes:      class C (migrations.md 8.3). No schema. The has_table and has_column guard is ported; GovAppsSeeder::applyGuides() stays a TODO until database/seeders/gov_apps_seeder.rs exists, and it must take tx. The call is missing, so the compile phase cannot check its signature yet. down() is a no-op in PHP and is dropped.
//   review:     1 fixed, 0 rejected
