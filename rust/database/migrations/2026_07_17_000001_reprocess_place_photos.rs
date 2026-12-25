use laravel::db::{self, AnyTransaction};

#[derive(db::FromRow)]
struct Row {
  id: i64,
}

// Data migration: photos uploaded while production lacked ext-exif were encoded
// with their portrait orientation ignored. Regenerate display/thumb from the
// stored originals once, on the first boot of the image that carries ext-exif.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // TODO(port): PHP returned here when ext-exif was not loaded, after
  // Log::warning('reprocess_place_photos: ext-exif missing, skipping reprocess'), because a reprocess without exif
  // would rewrite the same wrong pixels. Rust has no extension to test. crates.md (ext-exif row, a research appendix)
  // says the `image` decoder reads the orientation, but `image` is not a dependency yet and no image code is verified
  // (verified.md 18). When place_image_service lands, confirm that its pipeline applies the EXIF orientation before
  // the reprocess call below runs with no guard.

  // PERF(port): PlacePhoto::query()->cursor() read one row at a time.
  let photos = db::query!(tx, "SELECT id FROM place_photos").select_as::<Row>().await?;
  for photo in photos {
    // TODO(port): calls crate::services::place_image_service::reprocess(&photo), not ported yet. It takes the
    // crate::models::place_photo::PlacePhoto model (also not ported), so load the model here when both land. PHP
    // caught every error of the call and logged at warning level
    // "reprocess_place_photos: photo {id} failed: {message}", so that a broken photo does not break the deploy;
    // places:reprocess-photos can retry it. Until then the loop does nothing. The migrator records the stem all the
    // same, so a database that had place_photos rows when it ran this stub needs a new forward migration (or
    // places:reprocess-photos) to get the reprocess: an edit of this file does not reach it.
    let _ = photo.id;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_07_17_000001_reprocess_place_photos.php (36 lines)
//   confidence: medium
//   todos:      2
//   notes:      down() dropped. No schema. The loop reads place_photos ids on tx with no model and is empty on a fresh database. Not ported: the ext-exif guard (a TODO, it rests on crates.md alone) and the reprocess call (a TODO, the loop body does nothing and logs nothing). migrations.md 8.3 lists this file as a plain no-op; the coordinator note asked for the loop. db::query!(tx, ..) expands to tx.query(..) (database-macros src/query.rs:51), AnyTransaction::query returns AnyQuery (db/neutral/transaction.rs:63) and select_as is on AnyQuery (db/neutral/query.rs:275).
//   review:     9 fixed, 0 rejected
