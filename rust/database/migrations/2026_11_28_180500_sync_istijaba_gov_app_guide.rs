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

  // TODO(port): calls crate::seeders::gov_apps_seeder::apply_guides(Some(true)), not ported yet
  // (w8-seeders-root-to-staging-1). Read its real signature when it lands. It must run on `tx`. createMissing: true
  // makes it insert the self-contained guide entries that have no row; the guard above lets it run only when gov_apps
  // already has rows.

  // TODO(port): calls crate::seeders::gov_apps_seeder::load_guides(), not ported yet. Everything below reads its
  // `istijaba` entry, so it waits for it. PHP, in this order, on the row of GovApp::find('istijaba') (id = 'istijaba'
  // AND deleted_at IS NULL), returning when the guide is not a JSON array or object (PHP is_array, a list passes too)
  // or the row is missing:
  //   1. links: when links.official of the row is blank and links.official of the guide is filled, set it to the
  //      trimmed guide value as text (the row's links is used when it decodes to a JSON array or object, any other
  //      value counts as empty).
  //   2. faqs: when the faqs column exists, the guide's faqs is a JSON array or object (PHP is_array) and the row has
  //      fewer items (count of the row's faqs, null counts as 0), take the values of the guide's faqs in order
  //      (array_values: a map becomes a list of its values).
  //   3. requirements: the same rule as faqs, on the requirements column and the guide's requirements.
  //   4. verified_at: when the column exists, the row value is blank and the guide value is filled, take the guide
  //      value as text.
  //   5. When a value changed (isDirty): $istijaba->save(), then forget the cache key
  //      crate::services::gov_apps::gov_app_service::APPS_CACHE_KEY ('govapps:db_apps_v2', not ported yet). The save
  //      goes through the model, so it also does this, and a raw write does none of it (verified.md trap 22):
  //      a. updated_at moves.
  //      b. The `saving` hook of FoldsSearchColumns (crate::models::concerns::folds_search_columns, not ported yet)
  //         writes each fold column of gov_apps again from its source column (SearchFold::columnsFor).
  //      c. The `updated` handler of crate::observers::index_now::gov_app_observer (not ported yet) queues
  //         '/govapps/istijaba' and '/govapps' for IndexNow when the row is public now (is_active and hasRichGuide:
  //         overview_ar filled and features has 3 items or more) or was public in its original values.
  // Port it as db::query!(tx, ..) on gov_apps with no model, as the other data migrations do, and call the ported
  // fold and IndexNow code after the write. Dropping b or c needs a PORT NOTE.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_28_180500_sync_istijaba_gov_app_guide.php (72 lines)
//   confidence: medium
//   todos:      2
//   notes:      class C. migrations.md 8.3 says no-op; the coordinator override keeps the guard and the data step as TODOs. No schema. The guard returns on a fresh database (gov_apps is empty). scalar on db::query!(tx, ..) is from the framework source (db/neutral/query.rs:304), not from verified.md, as in the sibling files 2026_11_26_120000 and 2026_11_28_212000. The sync after it needs GovAppsSeeder::applyGuides and loadGuides (database/seeders/gov_apps_seeder.rs), the fold hook and the IndexNow observer, none ported, so it is two TODOs that list the PHP steps; on a database with rows this file changes nothing until they land. down() is a no-op in PHP and is dropped.
//   review:     4 fixed, 0 rejected
