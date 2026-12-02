//! Square WebP uploads for the directory modules.
//!
//! SyOfficialAdminController::uploadImage and GovAppsAdminController::uploadIcon
//! were near-identical ~50-line GD blocks differing only in their path prefix.
//! Both are now here, parameterised by directory, so the two admin surfaces and
//! the agent tools cannot drift on image handling.
//!
//! Falls back to storing the original upload when GD is unavailable or the bytes
//! are not decodable, rather than failing the admin's save. Callers get a usable
//! URL either way.
//!
//! PORT NOTE: ext-gd is the `image` crate, and `imagewebp` is libwebp through the `webp` crate (crates.md 3.1). The
//! pixels differ from GD's, so a test checks the type, the size and that the result decodes, never the bytes.

use std::io::Cursor;

use image::ImageReader;
use image::imageops::FilterType;
use laravel::container::singleton;
use laravel::http::UploadedFile;
use laravel::storage;
use laravel::validation::invalid;

use crate::config::filesystems::Media;
use crate::support::validation::dimensions;

pub const SIZE: u32 = 200;

pub const QUALITY: f32 = 85.0;

pub const MAX_PIXELS: u64 = 24_000_000;

// The values of the PHP constants, the index 2 of getimagesizefromstring().
const IMAGETYPE_GIF: i64 = 1;
const IMAGETYPE_JPEG: i64 = 2;
const IMAGETYPE_PNG: i64 = 3;
const IMAGETYPE_WEBP: i64 = 18;

const ALLOWED_TYPES: [i64; 4] = [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF];

/// PORT NOTE: a `#[singleton]` struct without state because tests swap it (DECISIONS.md, Structure).
///
/// TODO(port): DirectoryToolsTest mocks `storeSquareWebpFromBytes` with a fixed URL for bytes that are not an image.
/// This struct has no seam for that. The port of the test sends a real image body and fakes the disk, as the TODO of
/// safe_remote_image_fetcher.rs says, or this struct gets a test constructor with a fixed answer.
#[derive(Debug, Default)]
pub struct SquareWebpImageService;

// TODO(port): a `#[singleton]` function without arguments is not in verified.md. The framework's own test has the
// form (laravel-rust-0.1.3/tests/container_discovery.rs:57), as safe_remote_image_fetcher.rs uses it.
#[singleton]
async fn square_webp_image_service() -> laravel::Result<SquareWebpImageService> {
  Ok(SquareWebpImageService)
}

impl SquareWebpImageService {
  /// Store `file` as a square WebP under "<directory>/<basename>_<ts>.webp".
  /// Fails closed if the upload cannot be decoded or exceeds pixel bounds.
  ///
  /// `directory` is the path prefix, e.g. 'syofficial/entities'.
  /// Returns the public URL, suitable for storing on a model column.
  pub async fn store_square_webp(&self, file: &UploadedFile, directory: &str, basename: &str) -> laravel::Result<String> {
    let contents = file.bytes().await.ok();

    let Some(contents) = contents.filter(|contents| !contents.is_empty()) else {
      invalid!(image => ["تعذر قراءة الصورة المرفوعة."]);
    };

    let stored = self.store_square_webp_from_bytes(contents, directory, basename).await?;
    let Some(stored) = stored else {
      invalid!(image => ["تعذر فك ترميز الصورة المرفوعة أو أنها تتجاوز الحد الأقصى للأبعاد."]);
    };

    Ok(stored)
  }

  /// Store raw image bytes as a square WebP under "<directory>/<basename>_<ts>.webp",
  /// returning the public URL or None if the bytes cannot be decoded.
  pub async fn store_square_webp_from_bytes(&self, contents: Vec<u8>, directory: &str, basename: &str) -> laravel::Result<Option<String>> {
    // The pipeline is CPU-bound (crates.md 3.1). The outer `?` is the join, the inner one the RuntimeException.
    let webp = laravel::task::spawn_blocking(move || Self::encode_square_webp_bytes(&contents)).await??;

    let Some(webp) = webp else {
      return Ok(None);
    };

    let disk = self.resolve_disk();
    let file_name = format!(
      "{}/{basename}_{}.webp",
      directory.trim_matches('/'),
      laravel::now().timestamp().as_second()
    );

    // PORT NOTE: the 'public' visibility argument is dropped: the framework never sets object ACLs (services.md).
    // PORT NOTE: PHP ignored a failed write (`'throw' => false`) and still returned the URL. Here it is an error.
    storage::disk(&disk)?.put(&file_name, webp).await?;

    // TODO(port): `disk.url` is UNVERIFIED (verified.md 18, http/storage/web.rs:186).
    Ok(Some(storage::disk(&disk)?.url(&file_name).await?))
  }

  /// Centre-crop to a square and encode as WebP, or None when not possible.
  ///
  /// PORT NOTE: protected in PHP and without a caller there too.
  #[allow(dead_code)]
  async fn encode_square_webp(&self, file: &UploadedFile) -> laravel::Result<Option<Vec<u8>>> {
    let Ok(contents) = file.bytes().await else {
      return Ok(None);
    };

    Ok(laravel::task::spawn_blocking(move || Self::encode_square_webp_bytes(&contents)).await??)
  }

  /// PORT NOTE: no `&self`, so that `spawn_blocking` can run it. The `function_exists` guard is dropped: the crates
  /// are always there. The Err is the PHP RuntimeException.
  fn encode_square_webp_bytes(contents: &[u8]) -> laravel::Result<Option<Vec<u8>>> {
    // PORT NOTE: `getimagesizefromstring` is `dimensions::image_size` for the size and `image_type` for the type,
    // both from the magic bytes and the header.
    let info = dimensions::image_size(contents).zip(image_type(contents));
    let Some(((info_width, info_height), kind)) = info else {
      return Ok(None);
    };
    if !ALLOWED_TYPES.contains(&kind) || info_width == 0 || info_height == 0 || (u64::from(info_width) * u64::from(info_height)) > MAX_PIXELS {
      return Ok(None);
    }

    // PORT NOTE: GD cannot decode an animated WebP and the image crate would take its first frame, so the port
    // refuses it as image_sanitizer.rs does. The flag is bit 0x02 of the VP8X chunk.
    if kind == IMAGETYPE_WEBP && contents.get(12..16) == Some(&b"VP8X"[..]) && contents.get(20).is_some_and(|flags| flags & 0x02 != 0) {
      return Ok(None);
    }

    // TODO(port): UNVERIFIED: no probe compiled the `image` and `webp` calls of this file, and neither crate is in
    // Cargo.toml yet. The forms are those of crates.md 3.1, plus `crop_imm`, `resize_exact` and `into_rgba8`
    // (image-0.25 images/dynimage.rs), which were not read from source: the crate source is not on the worker.
    // TODO(port): which files decode is not compared with GD (CMYK JPEG, 16-bit PNG). The default `Limits` of
    // `ImageReader::decode` (512 MiB) also refuse here, where PHP had no memory limit. MAX_PIXELS keeps a bitmap at
    // 192 MB or less.
    let Some(source) = ImageReader::new(Cursor::new(contents))
      .with_guessed_format()
      .ok()
      .and_then(|reader| reader.decode().ok())
    else {
      return Ok(None);
    };

    let width = source.width();
    let height = source.height();
    let side = width.min(height);
    let start_x = (width - side) / 2;
    let start_y = (height - side) / 2;

    // Fill with fully-transparent white before resampling. Without this the
    // corners keep whatever was in the freshly allocated bitmap, which shows
    // up as a dark fringe on logos with alpha. Matches the behaviour the two
    // controllers had before this was extracted.
    //
    // PORT NOTE: there is no canvas to fill. With alpha blending off, `imagecopyresampled` overwrote every pixel of
    // the canvas with the resampled source and its alpha, which is what `resize_exact` returns.
    // PORT NOTE: the filter is Lanczos3 (crates.md 3.1), GD resampled with a box average.
    let canvas = source
      .crop_imm(start_x, start_y, side, side)
      .resize_exact(SIZE, SIZE, FilterType::Lanczos3)
      .into_rgba8();

    // `WebPMemory` is not Send: it is copied out here, before any await of the caller.
    let webp = webp::Encoder::from_rgba(canvas.as_raw(), canvas.width(), canvas.height())
      .encode_simple(false, QUALITY)
      .map(|memory| memory.to_vec());

    match webp {
      Ok(webp) if !webp.is_empty() => Ok(Some(webp)),
      _ => Err(laravel::Error::msg("Failed to encode image as WebP.")),
    }
  }

  /// Prefer the configured media disk, falling back to public when unset so a
  /// misconfigured MEDIA_DISK cannot break admin uploads.
  fn resolve_disk(&self) -> String {
    // PORT NOTE: the 'r2' default of the PHP `config()` call never applied: config/filesystems.php always sets
    // `media_disk`, with the default 'public' that the `Media` section has.
    let config = laravel::config();
    let disk = config.section::<Media>().disk.clone();

    if config.filesystems.disks.contains_key(&disk) {
      disk
    } else {
      "public".to_owned()
    }
  }
}

/// The type that `getimagesizefromstring()` names, by the same magic bytes as `dimensions::image_size`.
///
/// PORT NOTE: a copy of the private function of safe_remote_image_fetcher.rs, without BMP, which ALLOWED_TYPES
/// refuses in any case.
fn image_type(bytes: &[u8]) -> Option<i64> {
  if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
    return Some(IMAGETYPE_PNG);
  }
  if bytes.starts_with(b"\xFF\xD8\xFF") {
    return Some(IMAGETYPE_JPEG);
  }
  if bytes.starts_with(b"GIF") {
    return Some(IMAGETYPE_GIF);
  }
  if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP".as_slice()) {
    return Some(IMAGETYPE_WEBP);
  }

  None
}

// PORT STATUS
//   source:     app/Services/Directories/SquareWebpImageService.php (166 lines)
//   confidence: medium
//   todos:      5
//   notes:      needs `image` and `webp` in Cargo.toml (crates.md lines 65 and 67); #[singleton] unit struct, taken as Inject<SquareWebpImageService>; store_square_webp(&UploadedFile, &str, &str) -> Result<String> and store_square_webp_from_bytes(Vec<u8>, &str, &str) -> Result<Option<String>> are async; SIZE is u32, QUALITY f32, MAX_PIXELS u64; a failed disk write is an Err where PHP returned the URL; image, webp, disk.url, config.filesystems.disks and the invalid! list form were never compiled
