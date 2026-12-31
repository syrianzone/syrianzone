use laravel::db::{self, AnyTransaction};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if !tx.schema().has_table("phonebook_categories").await? || !tx.schema().has_table("phonebook_entries").await? {
    return Ok(());
  }

  if tx.schema().has_column("phonebook_entries", "source_url").await? {
    tx.schema()
      .alter("phonebook_entries", |table| {
        // TODO(port): unverified, change() on an existing column. Every test boot runs this alter on both drivers, but no
        // test checks that SQLite's rebuild of phonebook_entries keeps the category_id foreign key with its cascade.
        table.string("source_url").length(500).nullable().change();
      })
      .await?;
  }

  // PERF(port): PhonebookCategory::query()->doesntExist() asked EXISTS. COUNT(*) into i64 is the verified scalar form
  // (verified.md 11.7). The model has no global scope, so the query has no filter.
  if db::query!(tx, "SELECT COUNT(*) FROM phonebook_categories")
    .scalar::<i64>()
    .await?
    .unwrap_or(0)
    == 0
  {
    return Ok(());
  }

  // TODO(port): calls crate::seeders::phonebook_seeder::sync_verified_phonebook(), not ported yet (w7-seeders-root-1).
  // Read its real signature when it lands. It must run on `tx`: on SQLite the widened source_url is not committed yet,
  // and PHP ran no transaction here.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_28_200500_sync_verified_phonebook_entries.php (38 lines)
//   confidence: medium
//   todos:      2
//   notes:      class C (migrations.md 8.3). The table guard and the guarded alter (string source_url 500, nullable, change) are ported. change() is blueprint.rs:1029 (its doc example is this exact chain), not verified.md, and it has never run on MySQL or SQLite. The guard holds on every fresh database, so each CI test boot is its first run, on both drivers. MySQL writes alter table .. modify (compile.rs:375-381). SQLite rebuilds phonebook_entries from its stored SQL, keeps the old table constraints, the category_id foreign key with on delete cascade included (sqlite.rs:423), and recreates the indexes (sqlite.rs:72-100). No test checks that. The data step is a no-op until database/seeders/phonebook_seeder.rs lands: the empty phonebook_categories guard returns on a fresh database, and on a populated one PhonebookSeeder::syncVerifiedPhonebook() is only a TODO, which must take tx. down() is a no-op in PHP and is dropped.
//   review:     2 fixed, 0 rejected
