use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // One bookmarked Ayah per row. Surah/Ayah follow quranic-vocab canonical terms; page/juz are context for jumping
  // back. Mirrors place_saves: unique per user+ayah, cascade on user delete (ayahs are static data).
  tx.schema()
    .create("quran_bookmarks", |table| {
      table.id();
      table.foreign_id("user_id").references("users").cascade_on_delete();
      table.tiny_integer("surah").unsigned();
      table.small_integer("ayah").unsigned();
      table.small_integer("page").unsigned();
      table.tiny_integer("juz").unsigned();
      table.timestamps();
      table.unique(["user_id", "surah", "ayah"]);
      table.index(["user_id", "created_at"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_10_100000_create_quran_bookmarks_table.php (31 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. constrained() is references("users"). unsignedTinyInteger and unsignedSmallInteger are tiny_integer().unsigned() and small_integer().unsigned(). small_integer and unsigned are in verified.md 11.1, tiny_integer is read from blueprint.rs:161.
//   review:     0 fixed, 1 rejected
