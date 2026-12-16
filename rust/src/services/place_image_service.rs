//! PORT NOTE: `PlaceImageService` has no constructor and no state, so it is a module of free functions (services.md,
//! DECISIONS.md Structure). A method that writes the photo row takes `&mut PlacePhoto`.
//!
//! PORT NOTE: Intervention with the GD driver is the `image` crate, and `WebpEncoder` is libwebp through the `webp`
//! crate (crates.md 3.1). The pixels and bytes differ from GD's, so a test checks the type, the size and that the
//! result decodes, never the bytes. The decode, scale and encode work is CPU-bound, so each step runs in
//! `laravel::task::spawn_blocking` with bytes in and out.
//!
//! PORT NOTE: every media disk has `'throw' => false` and `'report' => false` (config/filesystems.php). Where PHP
//! ignored the bool of a `put` or a `delete`, the port ignores the `Result` with `let _ =`. Where PHP checked it, the
//! port checks `is_err()`. `exists` keeps its `?`: PHP's `exists` does not read `throw`
//! (FilesystemAdapter.php:229-232), and the S3 adapter of the production `r2` disk throws on a failed check
//! (AwsS3V3Adapter.php:118-125).

use std::path::Path;

use image::DynamicImage;
use image::imageops::FilterType;
use laravel::db::{self, col, values};
use laravel::http::UploadedFile;
use laravel::model::{create, update};
use laravel::storage::{self, Disk};
use laravel::time::Timestamp;
use laravel::validation::invalid;

use crate::config::filesystems::Media;
use crate::models::place_photo::PlacePhoto;
use crate::support::images::image_sanitizer;
use crate::support::images::unprocessable_image::UnprocessableImage;

/// Longest edge of the kept master: twice the display size, enough to re-derive it.
pub const MASTER_EDGE: u32 = 3200;

pub const DISPLAY_EDGE: u32 = 1600;

const MASTER_SUFFIX: &str = "_master.webp";

/// PORT NOTE: PHP `$disk->get()` reads a file of any size. The framework's `get` refuses one over 8 MiB, and a raw
/// original stored before uploads were re-encoded can reach 12 MiB (`PlaceRules::MAX_PHOTO_KILOBYTES`), so every read
/// here goes through `get_with_limit` with no limit (not in verified.md: http storage/disk.rs:337, which applies the
/// limit to the size and to the bytes read).
const NO_LIMIT: u64 = u64::MAX;

/// The path columns that `write_set` returns (PHP: an array with these three keys).
struct PhotoPaths {
  original_path: String,
  display_path: String,
  thumb_path: String,
}

// Stores original + display webp + thumb webp on the media disk and creates the PlacePhoto row.
pub async fn store(file: &UploadedFile, place_id: i64, sort: i64) -> laravel::Result<PlacePhoto> {
  let paths = write_set(file, place_id).await?;

  create!(PlacePhoto {
    place_id,
    sort,
    original_path: paths.original_path,
    display_path: paths.display_path,
    thumb_path: paths.thumb_path,
  })
  .await
}

// Replaces a photo's files with a fresh upload. New filenames on purpose: stale
// CDN copies of the old paths keep serving regardless of cache-control, so the
// only reliable bust is a url whose path never existed before.
pub async fn replace(photo: &mut PlacePhoto, file: &UploadedFile) -> laravel::Result<()> {
  let old = [photo.original_path.clone(), photo.display_path.clone(), photo.thumb_path.clone()];
  let paths = write_set(file, photo.place_id).await?;
  // TODO(port): UNVERIFIED: `update!` on a `&mut PlacePhoto` binding, here and in `touch`. verified.md 11.4 has
  // `let mut post` only. The macro expands to `photo.update()` (model-macros write.rs:140), a `&mut self` method
  // (model-macros model.rs:789).
  update!(photo {
    original_path: paths.original_path,
    display_path: paths.display_path,
    thumb_path: paths.thumb_path,
  })
  .await?;
  let disk = disk()?;
  for path in &old {
    let _ = disk.delete(path).await;
  }

  Ok(())
}

// Regenerates display + thumb from the stored original (e.g. after a pipeline fix).
pub async fn reprocess(photo: &mut PlacePhoto) -> laravel::Result<()> {
  let disk = disk()?;
  if !disk.exists(&photo.original_path).await? {
    return Err(laravel::Error::msg(format!("original missing: {}", photo.original_path)));
  }
  let binary = disk.get_with_limit(&photo.original_path, NO_LIMIT).await?;
  // TODO(port): UNVERIFIED: `laravel::task::spawn_blocking` and the `.await??` of every call in this file. The form is
  // crates.md 3.1 and core task.rs:236: it returns a Tokio `JoinHandle`, so the first `?` is the join.
  let (display, thumb) = laravel::task::spawn_blocking(move || variants(image_sanitizer::load(&binary, DISPLAY_EDGE)?)).await??;
  let _ = disk.put(&photo.display_path, display).await;
  let _ = disk.put(&photo.thumb_path, thumb).await;
  // bump updated_at so the versioned urls bypass the immutable browser cache
  touch(photo).await?;

  Ok(())
}

/// Whether the stored original is one this app encoded (see write_set), not a raw upload.
pub fn has_sanitized_original(photo: &PlacePhoto) -> bool {
  photo.original_path.ends_with(MASTER_SUFFIX)
}

/// Replaces a raw-upload original (stored before uploads were re-encoded) with
/// a sanitized master under a fresh name, and deletes the raw file. The public
/// display and thumb files are untouched, and so is updated_at, which versions
/// their urls.
///
/// Fails when the original is missing or cannot be decoded (PHP: `\RuntimeException`).
pub async fn sanitize_original(photo: &mut PlacePhoto) -> laravel::Result<()> {
  let disk = disk()?;
  let old = photo.original_path.clone();
  if !disk.exists(&old).await? {
    return Err(laravel::Error::msg(format!("original missing: {old}")));
  }

  let binary = disk.get_with_limit(&old, NO_LIMIT).await?;
  let master = laravel::task::spawn_blocking(move || encode_master(&image_sanitizer::load(&binary, MASTER_EDGE)?)).await??;
  // PHP dirname() is "." for a bare file name, where Path::parent gives "".
  let dir = Path::new(&old)
    .parent()
    .and_then(Path::to_str)
    .filter(|dir| !dir.is_empty())
    .unwrap_or(".");
  let new = format!("{dir}/{}{MASTER_SUFFIX}", laravel::str::uuid());
  if disk.put(&new, master).await.is_err() {
    return Err(laravel::Error::msg(format!("failed writing {new}")));
  }

  // only if the row still names the file we read: a concurrent replace or
  // delete of this photo wins, and the master we just wrote is then the orphan
  // PORT NOTE: PHP `PlacePhoto::query()->toBase()` is the table builder: no timestamps, no model events.
  let moved = db::table("place_photos")
    .filter(col("id").eq(photo.id))
    .filter(col("original_path").eq(old.as_str()))
    .update(values! { original_path: new.as_str() })
    .await?;
  if moved != 1 {
    let _ = disk.delete(&new).await;

    return Ok(());
  }

  // PORT NOTE: `syncOriginalAttribute` has no counterpart: the field is set in memory only (models.md section 6).
  photo.original_path = new;
  let _ = disk.delete(&old).await;

  Ok(())
}

// Rotates 90 degrees clockwise using the display as source: the escape hatch for
// photos whose original is gone (thumb is re-derived so its crop follows the rotation).
pub async fn rotate_clockwise(photo: &mut PlacePhoto) -> laravel::Result<()> {
  let disk = disk()?;
  if !disk.exists(&photo.display_path).await? {
    return Err(laravel::Error::msg(format!("display missing: {}", photo.display_path)));
  }
  // PORT NOTE: PHP `get` gave null for a failed read and `decodeBinary(null)` threw a TypeError, a 500 past the
  // `catch (\RuntimeException)` of `rotatePhoto`. Here the read error is a storage error, not an `ImageException`.
  let binary = disk.get_with_limit(&photo.display_path, NO_LIMIT).await?;
  // PORT NOTE: source looks wrong. Intervention 4 documents rotate() as clockwise, but rotate(-90) hands
  // fmod(-90, 360) * -1 = 90 to imagerotate, which turns counter-clockwise
  // (vendor/intervention/image/src/Drivers/Gd/Modifiers/RotateModifier.php:76-79). `rotate270` keeps the PHP
  // pixels: a quarter turn counter-clockwise. The Pest test checks only the size.
  let rotated = laravel::task::spawn_blocking(move || encode_webp(&decode_binary(&binary)?.rotate270(), 80.0)).await??;
  let _ = disk.put(&photo.display_path, &rotated).await;
  let thumb =
    laravel::task::spawn_blocking(move || encode_webp(&decode_binary(&rotated)?.resize_to_fill(400, 400, FilterType::Lanczos3), 75.0)).await??;
  let _ = disk.put(&photo.thumb_path, thumb).await;
  touch(photo).await?;

  Ok(())
}

// Deletes the three files for a photo from the media disk (row deletion is the caller's job).
pub async fn delete_files(photo: &PlacePhoto) -> laravel::Result<()> {
  let disk = disk()?;
  for path in [&photo.original_path, &photo.display_path, &photo.thumb_path] {
    let _ = disk.delete(path).await;
  }

  Ok(())
}

/// Writes master + variants, verified; returns the path columns.
///
/// The upload itself is never stored. The kept "original" is a master this app
/// encoded: no EXIF (position, device, time), no trailing bytes, always WebP
/// whatever the client named the file. Its name shares nothing with the public
/// display/thumb names, so it cannot be found from them.
async fn write_set(file: &UploadedFile, place_id: i64) -> laravel::Result<PhotoPaths> {
  let dir = format!("places/{place_id}");
  let uuid = laravel::str::uuid().to_string();
  let original_path = format!("{dir}/{}{MASTER_SUFFIX}", laravel::str::uuid());
  let display_path = format!("{dir}/{uuid}_display.webp");
  let thumb_path = format!("{dir}/{uuid}_thumb.webp");
  let disk = disk()?;
  let mut written: Vec<String> = Vec::new();

  // encode everything before the first write: a photo that cannot be processed
  // is refused as a validation error and leaves nothing on the disk
  // A failed read is a 500, as in PHP: the warning of `file_get_contents` was an ErrorException
  // (HandleExceptions.php:75), and `getRealPath()` false was a ValueError.
  let binary = file.bytes().await?;
  let image = match laravel::task::spawn_blocking(move || image_sanitizer::load(&binary, MASTER_EDGE)).await? {
    Ok(image) => image,
    Err(error) if error.is::<UnprocessableImage>() => {
      invalid!(photo => "تعذرت معالجة الصورة، جرّب صورة بأبعاد أصغر أو بصيغة JPG");
    }
    Err(error) => return Err(error),
  };
  // `variants` takes the bitmap by value, so it is freed there, as PHP's unset($image) freed it.
  let (master, display, thumb) = laravel::task::spawn_blocking(move || -> laravel::Result<(Vec<u8>, Vec<u8>, Vec<u8>)> {
    let master = encode_master(&image)?;
    let (display, thumb) = variants(image)?;

    Ok((master, display, thumb))
  })
  .await??;

  // PORT NOTE: the `try` block is an async block, and its `Err` is the `catch (\Throwable $e)`.
  let result: laravel::Result<()> = async {
    // the disk is configured with throw=false, so writes fail by returning false;
    // a silently missing original is unrecoverable data loss, fail the upload instead
    if disk.put(&original_path, master).await.is_err() {
      return Err(laravel::Error::msg(format!("failed writing {original_path}")));
    }
    written.push(original_path.clone());

    if disk.put(&display_path, display).await.is_err() {
      return Err(laravel::Error::msg(format!("failed writing {display_path}")));
    }
    written.push(display_path.clone());
    if disk.put(&thumb_path, thumb).await.is_err() {
      return Err(laravel::Error::msg(format!("failed writing {thumb_path}")));
    }
    written.push(thumb_path.clone());

    Ok(())
  }
  .await;
  if let Err(error) = result {
    // Clean up partial writes so the caller's transaction rollback leaves no orphan files.
    for path in &written {
      let _ = disk.delete(path).await;
    }
    return Err(error);
  }

  Ok(PhotoPaths {
    original_path,
    display_path,
    thumb_path,
  })
}

fn disk() -> laravel::Result<Disk> {
  // `laravel::config()` is bound first: a section borrowed from the temporary does not compile (verified.md trap 16).
  let config = laravel::config();
  let media_disk = &config.section::<Media>().disk;

  storage::disk(media_disk)
}

fn encode_master(image: &DynamicImage) -> laravel::Result<Vec<u8>> {
  encode_webp(image, 90.0)
}

/// Scales the given bitmap down in place.
///
/// Returns the display webp and the thumb webp.
///
/// PORT NOTE: `ImageManager::usingDriver(Driver::class)` has no counterpart: `decode_binary` is its `decodeBinary`.
fn variants(mut image: DynamicImage) -> laravel::Result<(Vec<u8>, Vec<u8>)> {
  // the thumb crops the 1600px display copy (~20MB decode), never a second
  // full-size decode: that blew the 256M limit in production
  // `scaleDown` never enlarges, and `resize` would.
  if image.width() > DISPLAY_EDGE || image.height() > DISPLAY_EDGE {
    image = image.resize(DISPLAY_EDGE, DISPLAY_EDGE, FilterType::Lanczos3);
  }
  let display = encode_webp(&image, 80.0)?;
  let thumb = encode_webp(&decode_binary(&display)?.resize_to_fill(400, 400, FilterType::Lanczos3), 75.0)?;

  Ok((display, thumb))
}

/// PHP `$photo->touch()`.
///
/// PORT NOTE: `laravel::now()` has a fraction of a second, and an `update!` that names `updated_at` puts the value
/// in the model as given (database model/update.rs:474-486), while the column keeps whole seconds
/// (DB_TIME_PRECISION=0). PHP's model held the second it stored, so the value is cut to the second first. A touch in
/// the stored second then changes nothing and writes nothing (update.rs:466), as PHP's `save()` wrote nothing and
/// fired no `updated` for a model that was not dirty (Model.php:1399).
async fn touch(photo: &mut PlacePhoto) -> laravel::Result<()> {
  let now = Timestamp::from_second(laravel::now().timestamp().as_second())?;
  update!(photo { updated_at: now }).await?;

  Ok(())
}

// ***** Intervention calls *****

// TODO(port): UNVERIFIED (verified.md 18: images not probed). No probe compiled these calls. They were read from the
// crate sources: `image::load_from_memory` (image-0.25.10 images/dynimage.rs:1676), `resize`, `resize_to_fill`,
// `rotate270`, `to_rgba8` (dynimage.rs:875, 943, 1135, 304), `webp::Encoder::from_rgba` and `encode_simple`
// (webp-0.3.1 encoder.rs:50, 67). services/directories/square_webp_image_service.rs uses the same webp calls.

/// PHP `Intervention\Image\Exceptions\ImageException`: a failed decode or encode of `decode_binary` or `encode_webp`.
/// It extends `\Exception`, not `\RuntimeException`, so the `catch (\RuntimeException)` of
/// `PlaceModerationService::rotatePhoto` let it through as a 500. The other errors that PHP's `rotateClockwise` threw
/// were `\RuntimeException`s (the missing display, a failed check of the S3 adapter, the `QueryException` of
/// `touch()`), all but a failed read (see `rotate_clockwise`), so that catch is `Err(error) if !error.is::<ImageException>()`.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct ImageException {
  pub message: String,
}

/// `$manager->decodeBinary($bytes)`. Every input here is a WebP this app wrote, which carries no EXIF orientation.
fn decode_binary(bytes: &[u8]) -> laravel::Result<DynamicImage> {
  Ok(image::load_from_memory(bytes).map_err(|error| ImageException { message: error.to_string() })?)
}

/// `->encode(new WebpEncoder(quality: $q))`. The image crate writes only lossless WebP, so lossy goes through libwebp
/// (crates.md 3.1).
fn encode_webp(image: &DynamicImage, quality: f32) -> laravel::Result<Vec<u8>> {
  let rgba = image.to_rgba8();
  let memory = webp::Encoder::from_rgba(rgba.as_raw(), rgba.width(), rgba.height())
    .encode_simple(false, quality)
    .map_err(|_| ImageException {
      message: "webp encode failed".to_owned(),
    })?;

  // WebPMemory holds a raw pointer, so it is not Send: copy it out.
  Ok(memory.to_vec())
}

// PORT STATUS
//   source:     app/Services/PlaceImageService.php (201 lines)
//   confidence: medium
//   todos:      3
//   notes:      module of free fns: store(&UploadedFile, i64, i64) -> Result<PlacePhoto>, replace(&mut PlacePhoto, &UploadedFile), reprocess(&mut PlacePhoto), has_sanitized_original(&PlacePhoto) -> bool (sync), sanitize_original(&mut PlacePhoto), rotate_clockwise(&mut PlacePhoto), delete_files(&PlacePhoto), all async returning laravel::Result; MASTER_EDGE and DISPLAY_EDGE are u32 (image_sanitizer::load takes u32); a failed decode of an upload is invalid!(photo => ..) (422); touch() is the private fn touch, update!(photo { updated_at }) with laravel::now() cut to the whole second; decode and encode errors are the pub struct ImageException (PHP Intervention ImageException, not a \RuntimeException), every other error stays untyped, so place_moderation_service.rs rotate_photo can port `catch (\RuntimeException)` as `Err(e) if !e.is::<place_image_service::ImageException>()` and let ImageException through as a 500 (its TODO waits on this); a failed read of the display is a storage error where PHP gave a TypeError (PORT NOTE); TODOs: spawn_blocking with `.await??` (core task.rs:236, crates.md 3.1), update! on a &mut binding (model-macros write.rs:140), the image and webp calls; not from verified.md and not marked: disk.get_with_limit (http storage/disk.rs:337), disk.put of a &Vec<u8> (Contents for &Vec<u8>), Error::is (as the green http/middleware/throttle.rs:192), laravel::str::uuid() (support/php.rs:58, models/place_photo.rs), Timestamp::from_second with `?` (jiff-1.0.3 timestamp.rs:583, `?` on a jiff error as support/php/date.rs:46).
//   review:     4 fixed, 2 rejected
