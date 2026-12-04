//! Turns uploaded bytes into a bitmap that is safe to re-encode and store.
//!
//! An upload is never stored as sent: the file a visitor can fetch is always
//! one this app encoded, so it carries no metadata (EXIF position, device,
//! time) and no trailing payload, and its type is the one we chose.
//!
//! PORT NOTE: Intervention with the GD driver is the `image` crate (crates.md 3.1). The pixels differ from GD's, so
//! a test checks the type, the size and that the result decodes, never the bytes.

use std::io::Cursor;
use std::sync::atomic::{AtomicI64, Ordering};

use image::imageops::FilterType;
use image::metadata::Orientation;
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits};

use crate::support::images::unprocessable_image::UnprocessableImage;
use crate::support::validation::dimensions;

/// `IMAGETYPE_JPEG`, `IMAGETYPE_PNG`, `IMAGETYPE_WEBP`.
const TYPES: [ImageFormat; 3] = [ImageFormat::Jpeg, ImageFormat::Png, ImageFormat::WebP];

/// Headroom kept free for the request itself and for the encoders.
const RESERVE_BYTES: i64 = 24 * 1024 * 1024;

/// PHP's `memory_limit` in bytes, `-1` for none.
///
/// PORT NOTE: the `ini_get` row of src/support/php.rs drops such a branch, but
/// tests/Feature/Places/PlacesHardeningTest.php:82 lowers the limit and asserts the refusal, and the suite is the
/// contract (DECISIONS). Production PHP ran with `-1` (Dockerfile:73) and nothing in the app sets it, so production
/// never refuses here. The value is process-wide, as the ini value was for one PHP worker: tests that run beside the
/// one that lowers it see it too.
///
/// TODO(port): the twin of PlacesHardeningTest.php:82 must put the old value back in a drop guard, so that a failed
/// assert restores it too. It can still fail a test that runs beside it in the same binary: at 48 MiB a square bitmap
/// over about 1700 x 1700 is refused. So that twin runs alone: its own test binary, or one mutex that every upload
/// test of the binary takes. A thread-local does not help, because `load` runs inside `spawn_blocking`.
static MEMORY_LIMIT: AtomicI64 = AtomicI64::new(-1);

/// Decode a JPEG, PNG or WebP, scale it down to fit `max_edge` and apply
/// its EXIF orientation. Encoding the result drops every metadata block.
///
/// The full-size bitmap is decoded once and rotated only after scaling: a
/// rotation at full size doubles the peak memory, which is what took a
/// large upload over the limit. A bitmap that cannot fit is refused before
/// the decoder allocates it, because running out of memory cannot be caught.
///
/// Fails with `UnprocessableImage`. The work is CPU-bound: a caller runs it inside `laravel::task::spawn_blocking`
/// (crates.md 3.1).
pub fn load(binary: &[u8], max_edge: u32) -> laravel::Result<DynamicImage> {
  // TODO(port): UNVERIFIED (verified.md 18): no probe compiled this file. These calls are outside crates.md 3.1 and
  // were read from the image-0.25.10 source only: `image::guess_format`
  // (io/free_functions.rs:138), `ImageReader::with_format` (io/image_reader_type.rs:101), `Limits::reserve`
  // (io/limits.rs:99), `metadata::Orientation` (metadata.rs:24). The chain `into_decoder`, `orientation`, `total_bytes`,
  // `from_decoder` is unprobed too (image_reader_type.rs:219, io/decoder.rs:53 and 66, images/dynimage.rs:243).
  // TODO(port): which files decode is compared with GD for an animated WebP only. CMYK JPEG, 12-bit JPEG and 16-bit
  // PNG are not probed against GD (no zune-jpeg source on the worker).
  // PORT NOTE: `getimagesizefromstring` is `dimensions::image_size` for the size and `image::guess_format` for the
  // type, both from the magic bytes and the header.
  let (width, height, format) = match (dimensions::image_size(binary), image::guess_format(binary)) {
    (Some((width, height)), Ok(format)) if TYPES.contains(&format) && width >= 1 && height >= 1 => (width, height, format),
    _ => {
      return Err(
        UnprocessableImage {
          message: "not a JPEG, PNG or WebP image".to_owned(),
        }
        .into(),
      );
    }
  };

  if !fits_in_memory(width, height, max_edge) {
    return Err(
      UnprocessableImage {
        message: format!("{width}x{height} does not fit in memory"),
      }
      .into(),
    );
  }

  // PORT NOTE: GD cannot decode an animated WebP and the image crate would take its first frame, so the port refuses
  // it with the text that PHP 8.4.24 gave in a probe. The flag is bit 0x02 of the VP8X chunk (image-webp-0.2.4
  // src/extended.rs:221).
  if format == ImageFormat::WebP && binary.get(12..16) == Some(&b"VP8X"[..]) && binary.get(20).is_some_and(|flags| flags & 0x02 != 0) {
    return Err(
      UnprocessableImage {
        message: "cannot be decoded: Failed to decode unsupported image format from binary data".to_owned(),
      }
      .into(),
    );
  }

  // PORT NOTE: the text after "cannot be decoded: " is the image crate's, not Intervention's, and a refusal of
  // `Limits` in `decode` also comes out here. Only the warning of `places:sanitize-originals` prints it.
  decode(binary, format, max_edge).map_err(|error| {
    laravel::Error::from(UnprocessableImage {
      message: format!("cannot be decoded: {error}"),
    })
  })
}

/// The `try` block of `load`: Intervention's `decodeBinary`, `scaleDown` and `orient`.
fn decode(binary: &[u8], format: ImageFormat, max_edge: u32) -> image::ImageResult<DynamicImage> {
  let mut decoder = ImageReader::with_format(Cursor::new(binary), format).into_decoder()?;
  // `autoOrientation: false`: read the orientation now and apply it after scaling.
  // PORT NOTE: from a JPEG only. Intervention sets EXIF for JPEG and TIFF only
  // (vendor/intervention/image/src/Drivers/Gd/Decoders/BinaryImageDecoder.php:85, and TIFF is not in TYPES), and a
  // failed `exif_read_data` gives no data (Drivers/AbstractDecoder.php:58-62). The image crate would also read a WebP.
  let orientation = if format == ImageFormat::Jpeg {
    decoder.orientation().unwrap_or(Orientation::NoTransforms)
  } else {
    Orientation::NoTransforms
  };
  // TODO(port): new behavior, the coordinator keeps or drops this line: a bound that production PHP never had
  // (`memory_limit = -1`). A bitmap over 512 MiB is refused as "cannot be decoded", where PHP decoded it.
  // `ImageReader::decode` makes this check
  // before it allocates, and `from_decoder` does not (io/image_reader_type.rs:319). The upload rules keep it out of
  // reach: their largest bitmap is 8000 x 8000 (GovtCvRules.php:225) at 8 bytes per pixel, 512,000,000 bytes, under
  // the default 512 MiB. Only a legacy original in `places:sanitize-originals` can reach it. The 256 MiB of crates.md
  // 3.1 is not used: a 16-bit PNG of 6000 x 6000 (PlaceRules.php:36) would exceed it.
  Limits::default().reserve(decoder.total_bytes())?;
  let mut image = DynamicImage::from_decoder(decoder)?;
  // `scaleDown` never enlarges, and `resize` would.
  // PORT NOTE: the short edge is `round(h * E / w)` here (math/utils.rs:56) and `round(E / (w / h))` in Intervention
  // (Geometry/Tools/Resizer.php:141, 232). Float error can split an exact .5: a probe on PHP 8.4.24 gave 3200x5 for
  // 6400x11 where the image crate gives 3200x6. No test checks a scaled size, and no size is stored.
  if image.width() > max_edge || image.height() > max_edge {
    image = image.resize(max_edge, max_edge, FilterType::Lanczos3);
  }
  image.apply_orientation(orientation);

  Ok(image)
}

/// GD holds a truecolor bitmap at 4 bytes per pixel; the scaled copy exists
/// alongside the full one for a moment.
fn fits_in_memory(width: u32, height: u32, max_edge: u32) -> bool {
  let Some(limit) = memory_limit() else {
    return true;
  };

  let scaled_edge = i64::from(max_edge.min(width.max(height)));
  let needed = ((i64::from(width) * i64::from(height) * 4) as f64 * 1.1) as i64 + scaled_edge * scaled_edge * 4 + RESERVE_BYTES;

  // PORT NOTE: Rust has no `memory_get_usage(true)`, so the usage term is 0 and the limit is the budget of this
  // decode alone. The Rust twin of PlacesHardeningTest.php:82 sets 48 MiB where PHP set the usage plus 48 MiB.
  needed <= limit
}

/// PORT NOTE: the setting holds bytes, not the ini text, so the `''` case and the `g`, `m` and `k` suffixes are gone.
fn memory_limit() -> Option<i64> {
  let raw = MEMORY_LIMIT.load(Ordering::Relaxed);
  if raw == -1 {
    return None;
  }

  Some(raw)
}

/// `ini_set('memory_limit', ..)` for a test: sets the limit in bytes and returns the old one.
pub fn set_memory_limit(bytes: i64) -> i64 {
  MEMORY_LIMIT.swap(bytes, Ordering::Relaxed)
}

// PORT STATUS
//   source:     app/Support/Images/ImageSanitizer.php (89 lines)
//   confidence: medium
//   todos:      4
//   notes:      `image` 0.25 is in Cargo.toml with the crates.md 3.1 features; the image calls were read from the image-0.25.10 source, never compiled; `load` is sync and CPU-bound, takes `max_edge: u32`, returns `laravel::Result<DynamicImage>` with UnprocessableImage as the error; `set_memory_limit` is the `ini_set('memory_limit')` seam for the PlacesHardeningTest twin; an animated WebP is refused as GD refused it; no PHP test and no caller matches the text of an UnprocessableImage message (grep of app/ and tests/), so the image crate's text after `cannot be decoded: ` breaks nothing; the lowered memory limit is process-wide and can fail a parallel test with a large bitmap, so its twin restores it in a guard and runs alone; `Limits::default().reserve(..)` in `decode` is a 512 MiB bound that PHP did not have (TODO); the signatures were read again in image-0.25.10 (`reserve(&mut self, u64)`, `total_bytes(&self) -> u64`, `from_decoder(impl ImageDecoder)`) but CI has not compiled them
//   review:     14 fixed, 2 rejected
