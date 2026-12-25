//! PORT NOTE: the class holds no state and no test swaps it, so it is a module of free functions (DECISIONS.md,
//! Structure): `DashboardController::updateAvatar` and `AccountDeletion` call `avatar_service::update` and
//! `avatar_service::delete_for_user` where PHP injected the class.
//!
//! PORT NOTE: Intervention with the GD driver is the `image` crate, and its WebP encoder is libwebp through the `webp`
//! crate (crates.md 3.1). The pixels differ from GD's, so a test checks the type and the size, never the bytes.

use std::io::Cursor;

use image::imageops::FilterType;
use image::metadata::Orientation;
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader};
use laravel::config::filesystems::DiskConfig;
use laravel::http::UploadedFile;
use laravel::model::update;
use laravel::storage::{self, Disk};
use laravel::stream::TryStreamExt;

use crate::config::filesystems::Media;
use crate::models::user::User;
use crate::support::php;

// Processes, stores, updates the user row, deletes the old file; returns the new public url.
pub async fn update(user: &mut User, file: &UploadedFile) -> laravel::Result<String> {
  let disk = storage::disk(&media_disk())?;

  // The pipeline is CPU-bound (crates.md 3.1). The outer `?` is the join, the inner one Intervention's exception.
  let contents = file.bytes().await?;
  let webp = laravel::task::spawn_blocking(move || encode(&contents)).await??;

  // Fresh uuid every upload: the CDN caches paths immutably and ignores query
  // strings, so only a never-seen path reliably busts.
  let path = format!("avatars/{}/{}.webp", user.id, laravel::str::uuid());
  // the disk is configured with throw=false, so writes fail by returning false
  if disk.put(&path, webp).await.is_err() {
    return Err(laravel::Error::msg(format!("failed writing {path}")));
  }

  let old = user.avatar_url.clone();
  let new_url = public_url(&disk, &path).await?;
  if let Err(error) = update!(user {
    avatar_url: new_url.as_str()
  })
  .await
  {
    // The file is already on disk but the row did not update: remove the
    // orphan so a failed upload does not leak R2 objects.
    let _ = disk.delete(&path).await;
    return Err(error);
  }

  // Only delete files we host; anything else (Google lh3 urls, null) is left
  // alone. Ownership is structural (/avatars/{id}/ in the url path) rather
  // than a prefix check against the current disk's base url, so avatars
  // uploaded before a MEDIA_DISK switch are still recognized and attempted.
  // throw=false on the disk means a failed or missing delete cannot bubble.
  let old_path = old.as_deref().and_then(php::parse_url).and_then(|parts| parts.path);
  let marker = format!("/avatars/{}/", user.id);
  if let Some(old_path) = old_path
    && let Some(pos) = old_path.find(&marker)
  {
    let _ = disk.delete(old_path[pos..].trim_start_matches('/')).await;
  }

  Ok(new_url)
}

/// Delete all hosted avatar files for a user. Called on account deletion so
/// avatars/{id}/* does not orphan on R2 (the privacy policy promises full
/// profile erasure; Google lh3 URLs are remote and need no cleanup).
///
/// PORT NOTE: `Storage::disk(..)` stood before the `try`, so a disk that does not resolve is still an error. Each
/// delete ignores its failure, as `$disk->delete($files)` did with `throw => false`.
pub async fn delete_for_user(user: &User) -> laravel::Result<()> {
  let disk = storage::disk(&media_disk())?;
  let prefix = format!("avatars/{}/", user.id);
  // TODO(port): `disk.files(..)` with `try_collect` is from the storage source (http storage/disk.rs:14, 697), not
  // from verified.md. Check with `storage::fake` that a user's avatars are deleted and another user's stay.
  let listed: laravel::Result<Vec<String>> = disk.files(&prefix).try_collect().await;
  match listed {
    Ok(files) => {
      if !files.is_empty() {
        for file in &files {
          let _ = disk.delete(file).await;
        }
      }
    }
    Err(error) => laravel::report(error),
  }

  Ok(())
}

/// Public URL for a stored avatar. Local disks resolve to a root-relative
/// /storage/... path instead of Storage::url(), which prefixes APP_URL,
/// a misconfigured APP_URL (path suffix, trailing slash) would otherwise
/// produce broken absolute URLs like /api//storage/.... CDN (s3/r2)
/// disks still need their absolute URL.
async fn public_url(disk: &Disk, path: &str) -> laravel::Result<String> {
  let disk_name = media_disk();
  // TODO(port): the field path `config.filesystems.disks`, the `DiskConfig::Local` variant and `Disk` as a named type
  // are from the framework source (core config/filesystems.rs:46, 102; http storage/disk.rs:67), not from
  // verified.md. Check that a local media disk gives `/storage/avatars/..`.
  // In a block, so the config handle does not live across the await below.
  let local = {
    let config = laravel::config();
    matches!(config.filesystems.disks.get(disk_name.as_str()), Some(DiskConfig::Local(_)))
  };
  if local {
    return Ok(format!("/storage/{}", path.trim_start_matches('/')));
  }

  // TODO(port): UNVERIFIED (verified.md 18): `disk.url` on an S3 disk was never probed. PHP joined the disk's `url`
  // and the path. The path here is ASCII, so only the base of the URL can differ.
  disk.url(path).await
}

// ***** config and Intervention calls (no PHP source) *****

/// `config('filesystems.media_disk')`.
fn media_disk() -> String {
  let config = laravel::config();
  config.section::<Media>().disk.clone()
}

/// `ImageManager::usingDriver(Gd)->decodeBinary($bytes)->cover(256, 256)->encode(new WebpEncoder(quality: 80))`.
///
/// PORT NOTE: the decode applies the EXIF orientation of a JPEG, as Intervention's default `autoOrientation` did
/// (vendor/intervention/image/src/Drivers/Gd/Decoders/BinaryImageDecoder.php:85, 95). `cover` is `resize_to_fill`.
/// GD cannot decode an animated WebP, and the image crate would take its first frame, so it is refused with GD's
/// text, as image_sanitizer.rs does.
fn encode(contents: &[u8]) -> laravel::Result<Vec<u8>> {
  // TODO(port): UNVERIFIED (verified.md 18): no probe ran these calls. They are the forms of the green
  // image_sanitizer.rs and place_image_service.rs; `image::guess_format` is from image-0.25.10 io/free_functions.rs.
  let format = image::guess_format(contents)?;
  if format == ImageFormat::WebP && contents.get(12..16) == Some(&b"VP8X"[..]) && contents.get(20).is_some_and(|flags| flags & 0x02 != 0) {
    return Err(laravel::Error::msg("Failed to decode unsupported image format from binary data"));
  }

  let mut decoder = ImageReader::with_format(Cursor::new(contents), format).into_decoder()?;
  let orientation = if format == ImageFormat::Jpeg {
    decoder.orientation().unwrap_or(Orientation::NoTransforms)
  } else {
    Orientation::NoTransforms
  };
  let mut image = DynamicImage::from_decoder(decoder)?;
  image.apply_orientation(orientation);

  let rgba = image.resize_to_fill(256, 256, FilterType::Lanczos3).to_rgba8();
  let webp = webp::Encoder::from_rgba(rgba.as_raw(), rgba.width(), rgba.height())
    .encode_simple(false, 80.0)
    .map_err(|_| laravel::Error::msg("webp encode failed"))?;

  // WebPMemory holds a raw pointer, so it is not Send: copy it out.
  Ok(webp.to_vec())
}

// PORT STATUS
//   source:     app/Services/AvatarService.php (93 lines)
//   confidence: medium
//   todos:      4
//   notes:      module of free fns: update(&mut User, &UploadedFile) -> laravel::Result<String> (the handler passes a mutable owned user; update! writes avatar_url through the &mut binding, as User::trash does) and delete_for_user(&User) -> laravel::Result<()>, both async; the media disk is the Media section of config/filesystems.rs; public_url reads DiskConfig::Local from config.filesystems.disks, as upload_geojson_to_r2.rs reads DiskConfig::S3; a failed put is the PHP RuntimeException text, a failed delete is ignored; TODOs: disk.files with try_collect, the config.filesystems.disks read with DiskConfig::Local and Disk as a type, disk.url, and the image calls; also not from verified.md: let chains, and spawn_blocking with `??` (as the green square_webp_image_service.rs)
//   review:     1 fixed, 0 rejected
