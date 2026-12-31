use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_table("gov_apps").await? && !tx.schema().has_column("gov_apps", "notice").await? {
    tx.schema()
      .alter("gov_apps", |table| {
        table.json("notice").nullable().after("faqs");
      })
      .await?;
  }

  if !tx.schema().has_table("gov_apps").await? || !tx.schema().has_column("gov_apps", "notice").await? {
    return Ok(());
  }

  // PORT NOTE: migrations.md 8.3 says to drop the `sham` update. The coordinator overrides it: a data step that needs
  // app code that is not ported stays a TODO. A fresh database has no `sham` row, so the step writes nothing there.
  // TODO(port): calls crate::seeders::gov_apps_seeder::load_guides(), not ported yet (w8-seeders-root-to-staging-1).
  // Everything below reads guides.sham.notice, so it waits for it. PHP, in this order:
  //   1. Return when guides.sham.notice is not a JSON array or object (PHP is_array, a list passes too).
  //   2. Read the row of GovApp::find('sham') (id = 'sham' AND deleted_at IS NULL).
  //   3. When the row exists and its notice decodes to null through the `array` cast (SQL NULL, '', the JSON text
  //      `null` or invalid JSON, so not only `notice IS NULL`): set notice to the guide notice as JSON, $sham->save(),
  //      then forget the cache key crate::services::gov_apps::gov_app_service::APPS_CACHE_KEY ('govapps:db_apps_v2',
  //      not ported yet). The save goes through the model, so it also does this, and a raw write does none of it
  //      (verified.md trap 22):
  //      a. updated_at moves.
  //      b. The `saving` hook of FoldsSearchColumns (crate::models::concerns::folds_search_columns, not ported yet)
  //         writes each fold column of gov_apps again from its source column (SearchFold::columnsFor).
  //      c. The `updated` handler of crate::observers::index_now::gov_app_observer (not ported yet) queues
  //         '/govapps/sham' and '/govapps' for IndexNow when the row is public now (is_active and hasRichGuide:
  //         overview_ar filled and features has 3 items or more) or was public in its original values.
  // Port it as db::query!(tx, ..) on gov_apps with no model, as the other data migrations do, and call the ported
  // fold and IndexNow code after the write. Dropping b or c needs a PORT NOTE.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_28_225000_add_notice_to_gov_apps_table.php (47 lines)
//   confidence: medium
//   todos:      1
//   notes:      The guarded alter (json notice, nullable, after faqs) and the second guard are ported and should compile. The sham notice backfill needs GovAppsSeeder::loadGuides (database/seeders/gov_apps_seeder.rs), the fold hook and the IndexNow observer, none ported, and is a TODO that lists the PHP steps (coordinator override of migrations.md 8.3, which drops it); it writes nothing on a fresh database. after() is from blueprint.rs:941 (MySQL only), not verified.md. down() dropped.
//   review:     2 fixed, 1 rejected
