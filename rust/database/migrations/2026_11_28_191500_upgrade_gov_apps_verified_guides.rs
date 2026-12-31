use laravel::db::{self, AnyTransaction};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // PORT NOTE: migrations.md 8.3 lists this file as a no-op. The coordinator overrides it: the PHP guard is ported and
  // the data step behind it stays a TODO. The guard returns on a fresh database (gov_apps is empty).
  // PERF(port): GovApp::withTrashed()->doesntExist() asked EXISTS. COUNT(*) into i64 is the scalar form of verified.md
  // 11.7, which shows it without `tx`. The `tx` form is from the framework source, not from verified.md:
  // db::query!(tx, ..) starts from tx.query(..) (database-macros src/query.rs:51), which gives an AnyQuery
  // (db/neutral/transaction.rs:63), and scalar is on AnyQuery (db/neutral/query.rs:304). withTrashed() counts every
  // row, so the query has no deleted_at filter.
  if !tx.schema().has_table("gov_apps").await?
    || !tx.schema().has_column("gov_apps", "overview_ar").await?
    || db::query!(tx, "SELECT COUNT(*) FROM gov_apps").scalar::<i64>().await?.unwrap_or(0) == 0
  {
    return Ok(());
  }

  // TODO(port): calls crate::seeders::gov_apps_seeder::sync_verified_guides(), not ported yet
  // (w8-seeders-root-to-staging-1). Read its real signature when it lands. It must run on `tx`.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_28_191500_upgrade_gov_apps_verified_guides.php (28 lines)
//   confidence: medium
//   todos:      1
//   notes:      class C. migrations.md 8.3 says no-op; the coordinator override keeps the guard and the call as a TODO. No schema. The guard returns on a fresh database (gov_apps is empty). scalar on db::query!(tx, ..) is from the framework source (db/neutral/query.rs:304), not from verified.md. GovAppsSeeder::syncVerifiedGuides() stays a TODO until database/seeders/gov_apps_seeder.rs exists, and it must take tx. down() is a no-op in PHP and is dropped.
//   review:     1 fixed, 0 rejected
