use laravel::db::AnyTransaction;

/// Loads the species in resources/data/wildlife.json into the new table, once. From then on the table is the source of
/// truth and the file is the seed a fresh database starts from (`wildlife:export` refreshes it).
pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // TODO(port): calls crate::services::wildlife::wildlife_importer::WildlifeImporter::import_if_empty, not ported yet
  // (w9-services-wildlife-1). This is not a no-op like a class C backfill: PHP imports every species of the seed file
  // here. Until the call lands a fresh database has an empty wildlife_species table, and WildlifeDataTest,
  // WildlifeRoutesTest, MirrorWildlifeImagesTest and Agent/WildlifeToolsTest fail, because they read seeded species.
  // When it lands, read its real signature, name `tx`, and drop the count it returns, as PHP did. Its queries should
  // run on `tx` (migrations.md 8.1 rule 1). A pool query that joins the migration's transaction is documented
  // (docs/migrations.md:68, database db/query.rs:82) but has no CI proof. The importer is a #[singleton] (DECISIONS),
  // and a migration reaches one only through `laravel::resolve::<WildlifeImporter>().await?` (laravel-rust
  // src/lib.rs:149, core container/mod.rs:234, returns Result<Inject<T>>), which also has no CI proof: flag that call
  // as unverified when you write it.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_27_120100_import_wildlife_species.php (22 lines)
//   confidence: low
//   todos:      1
//   notes:      class A (migrations.md 8.2). No schema. The body is a stub: the importer call stays a TODO until src/services/wildlife/wildlife_importer.rs exists, so every fresh database differs from PHP (no wildlife rows) and the tests that read seeded species fail until then. down() keeps edits in PHP and is dropped.
//   review:     4 fixed, 3 rejected
