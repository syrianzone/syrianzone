use laravel::db::{self, AnyTransaction};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // PERF(port): PhonebookCategory::query()->doesntExist() asked EXISTS. COUNT(*) into i64 is the verified scalar form
  // (verified.md 11.7). The model has no global scope, so the query has no filter.
  if !tx.schema().has_table("phonebook_categories").await?
    || !tx.schema().has_table("phonebook_entries").await?
    || db::query!(tx, "SELECT COUNT(*) FROM phonebook_categories")
      .scalar::<i64>()
      .await?
      .unwrap_or(0)
      == 0
  {
    return Ok(());
  }

  // TODO(port): calls crate::seeders::phonebook_seeder::sync_verified_phonebook(), not ported yet (w7-seeders-root-1).
  // Read its real signature when it lands. It must run on `tx`.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_28_212000_refine_verified_phonebook_hotlines.php (27 lines)
//   confidence: medium
//   todos:      1
//   notes:      class C (migrations.md 8.3). No schema. The guard is ported and returns on a fresh database (phonebook_categories is empty), as PHP does. On a populated database the file does nothing, unlike PHP, until PhonebookSeeder::syncVerifiedPhonebook() lands in database/seeders/phonebook_seeder.rs; the call must take tx. down() is a no-op in PHP and is dropped.
//   review:     1 fixed, 0 rejected
