//! The `dimensions` rule of Laravel PHP for an uploaded image, which Laravel Rust does not have. The app uses the
//! four bounds only (`min_width`, `min_height`, `max_width`, `max_height`), in 8 rules files.
//!
//! ```ignore
//! use laravel::http::UploadedFile;
//!
//! use crate::support::validation::dimensions::Dimensions;
//!
//! #[laravel::input]
//! #[validate(authenticated)]
//! pub struct AvatarInput {
//!   // PHP: 'required|image|mimes:jpg,jpeg,png,webp|max:4096|dimensions:min_width=64,min_height=64,max_width=6000,max_height=6000'
//!   #[validate(
//!     required,
//!     image,
//!     Dimensions { min_width: Some(64), min_height: Some(64), max_width: Some(6000), max_height: Some(6000) }
//!       .message("أبعاد الصورة يجب أن تكون بين 64x64 و 6000x6000 بكسل")
//!   )]
//!   pub avatar: UploadedFile,
//!   // PHP: 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800'
//!   #[validate(image, Dimensions::max(4800, 4800), label = "ملف الأيقونة")]
//!   pub icon_file: Option<UploadedFile>,
//!   // PHP: 'photos.*' => 'required|image|..|dimensions:..', with the message 'photos.*.dimensions'
//!   #[default]
//!   #[validate(each(image, Dimensions::max(6000, 6000).message("أبعاد الصورة غير صالحة")))]
//!   pub photos: Vec<UploadedFile>,
//! }
//! ```
//!
//! Without `.message(..)` the error is the text of `lang/ar/validation.php`: `أبعاد :attribute غير صالحة.` The
//! `label` is the name of the field in the `attributes` array of that file (`icon_file` is `ملف الأيقونة`).
//!
//! As PHP `getimagesize`, the rule reads the header of the file and never decodes the pixels. It knows PNG, JPEG,
//! GIF, WebP and BMP, the formats that the `image` rule of Laravel Rust lets through. PHP also passes an SVG without
//! a look: the app puts `image` before every `dimensions`, and `image` refuses an SVG, so no request reaches that
//! branch.
//!
//! One difference stays. The `image` rule of Laravel PHP also accepts AVIF, HEIC and HEIF, and PHP 8.4 reads the
//! size of an AVIF. The `image` rule of Laravel Rust refuses all three, so `image_size` never sees one. An AVIF
//! upload that PHP validated answers 422 here: write one `PORT NOTE` on a field whose PHP rule is `image` without
//! `mimes` (`GovAppRules` `icon_file`, `GuessWhoRules` `image_file`, `SyOfficialRules` `image_file`).
//!
//! Golden values: `tests/fixtures/golden/dimensions.json`, written by `porting/golden/dimensions.php`.

use laravel::validation::{Field, Rule, RuleError, ValidationRule};

/// `__('validation.dimensions')` of `lang/ar/validation.php`.
pub const MESSAGE: &str = "أبعاد :attribute غير صالحة.";

/// Laravel `dimensions:min_width=..,min_height=..,max_width=..,max_height=..`. A bound that is `None` is not checked.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Dimensions {
  pub min_width: Option<u32>,
  pub min_height: Option<u32>,
  pub max_width: Option<u32>,
  pub max_height: Option<u32>,
}

impl Dimensions {
  /// Laravel `dimensions:max_width=W,max_height=H`.
  pub const fn max(width: u32, height: u32) -> Self {
    Self {
      min_width: None,
      min_height: None,
      max_width: Some(width),
      max_height: Some(height),
    }
  }

  /// Laravel `dimensions:min_width=W,min_height=H`.
  pub const fn min(width: u32, height: u32) -> Self {
    Self {
      min_width: Some(width),
      min_height: Some(height),
      max_width: None,
      max_height: None,
    }
  }

  /// The PHP message of the rule (`'avatar.dimensions' => '..'`), in place of `MESSAGE`.
  pub fn message(self, message: impl Into<String>) -> Rule {
    Rule::custom(self).message(message)
  }

  /// Whether an image of this size is inside the bounds: PHP `failsBasicDimensionChecks`, negated.
  pub fn allows(&self, width: u32, height: u32) -> bool {
    self.min_width.is_none_or(|min| width >= min)
      && self.min_height.is_none_or(|min| height >= min)
      && self.max_width.is_none_or(|max| width <= max)
      && self.max_height.is_none_or(|max| height <= max)
  }
}

impl ValidationRule for Dimensions {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    let Some(file) = field.value.and_then(|value| value.as_file()) else {
      return Err(field.reject(MESSAGE));
    };
    let bytes = file.bytes().await?;

    match image_size(&bytes) {
      Some((width, height)) if self.allows(width, height) => Ok(()),
      _ => Err(field.reject(MESSAGE)),
    }
  }
}

fn u16_le(bytes: &[u8], at: usize) -> u32 {
  u32::from(u16::from_le_bytes([bytes[at], bytes[at + 1]]))
}

fn u16_be(bytes: &[u8], at: usize) -> u32 {
  u32::from(u16::from_be_bytes([bytes[at], bytes[at + 1]]))
}

fn u32_le(bytes: &[u8], at: usize) -> u32 {
  u32::from_le_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]])
}

fn u32_be(bytes: &[u8], at: usize) -> u32 {
  u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]])
}

/// The size in the first frame header of a JPEG. The markers before it (EXIF, ICC, tables) are skipped by length.
fn jpeg_size(bytes: &[u8]) -> Option<(u32, u32)> {
  let mut at = 2;
  loop {
    while at < bytes.len() && bytes[at] != 0xFF {
      at += 1;
    }
    while at < bytes.len() && bytes[at] == 0xFF {
      at += 1;
    }
    let marker = *bytes.get(at)?;
    at += 1;
    match marker {
      // A start of frame: length, precision, height, width. PHP reads a number that the file does not have as 0
      // and still answers, so a file cut here has the size 0x0 or 0xH, which passes a rule with only `max` bounds.
      0xC0..=0xC3 | 0xC5..=0xC7 | 0xC9..=0xCB | 0xCD..=0xCF => {
        let number = |at: usize| if at + 2 <= bytes.len() { u16_be(bytes, at) } else { 0 };

        return Some((number(at + 5), number(at + 3)));
      }
      // The pixels start, or the image ends, before any frame header.
      0xD9 | 0xDA => return None,
      _ => {
        if at + 2 > bytes.len() {
          return None;
        }
        let length = u16_be(bytes, at) as usize;
        if length < 2 {
          return None;
        }
        at += length;
      }
    }
  }
}

/// PHP `getimagesizefromstring($bytes)` for PNG, JPEG, GIF, WebP and BMP: `(width, height)` from the header, or
/// `None` when the bytes are not one of them or the header is cut short.
pub fn image_size(bytes: &[u8]) -> Option<(u32, u32)> {
  if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
    return (bytes.len() >= 25).then(|| (u32_be(bytes, 16), u32_be(bytes, 20)));
  }
  if bytes.starts_with(b"\xFF\xD8\xFF") {
    return jpeg_size(bytes);
  }
  if bytes.starts_with(b"GIF") {
    return (bytes.len() >= 11).then(|| (u16_le(bytes, 6), u16_le(bytes, 8)));
  }
  if bytes.starts_with(b"BM") {
    if bytes.len() < 30 {
      return None;
    }
    return match u32_le(bytes, 14) {
      12 => Some((u16_le(bytes, 18), u16_le(bytes, 20))),
      // A negative height is a top-down bitmap.
      13..=64 | 108 | 124 => Some((u32_le(bytes, 18), (u32_le(bytes, 22) as i32).unsigned_abs())),
      _ => None,
    };
  }
  if bytes.starts_with(b"RIFF") && bytes.get(8..15) == Some(b"WEBPVP8".as_slice()) && bytes.len() >= 30 {
    let chunk = &bytes[12..30];
    let byte = |at: usize| u32::from(chunk[at]);
    return match chunk[3] {
      b' ' => Some((byte(14) + ((byte(15) & 0x3F) << 8), byte(16) + ((byte(17) & 0x3F) << 8))),
      b'L' => Some((
        byte(9) + ((byte(10) & 0x3F) << 8) + 1,
        (byte(10) >> 6) + (byte(11) << 2) + ((byte(12) & 0xF) << 10) + 1,
      )),
      b'X' => Some((
        byte(12) + (byte(13) << 8) + (byte(14) << 16) + 1,
        byte(15) + (byte(16) << 8) + (byte(17) << 16) + 1,
      )),
      _ => None,
    };
  }

  None
}

#[cfg(test)]
mod tests {
  use base64::Engine;
  use base64::engine::general_purpose::STANDARD;
  use serde_json::Value;

  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/dimensions.json");

  fn bound(bounds: &Value, key: &str) -> Option<u32> {
    bounds[key].as_u64().map(|value| u32::try_from(value).expect("a bound"))
  }

  #[test]
  fn the_size_and_the_verdict_match_php() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let bounds = cases[0]["out"].as_array().expect("the bounds");
    let rules: Vec<Dimensions> = bounds
      .iter()
      .map(|bounds| Dimensions {
        min_width: bound(bounds, "min_width"),
        min_height: bound(bounds, "min_height"),
        max_width: bound(bounds, "max_width"),
        max_height: bound(bounds, "max_height"),
      })
      .collect();

    let mut checked = 0;
    for case in cases.iter().filter(|case| case["fn"] == "image") {
      let name = &case["args"][0];
      let bytes = STANDARD.decode(case["args"][1].as_str().expect("base64")).expect("base64");
      let size = image_size(&bytes);
      assert_eq!(
        serde_json::json!(size.map(|(width, height)| [width, height])),
        case["out"]["size"],
        "{name}"
      );
      let passes: Vec<bool> = rules
        .iter()
        .map(|rule| size.is_some_and(|(width, height)| rule.allows(width, height)))
        .collect();
      assert_eq!(serde_json::json!(passes), case["out"]["passes"], "{name} {size:?}");
      checked += 1;
    }
    assert!(checked > 95, "the golden file lost cases: {checked}");
  }

  #[test]
  fn the_short_forms_set_two_bounds() {
    assert_eq!(
      Dimensions::max(4800, 4800),
      Dimensions {
        max_width: Some(4800),
        max_height: Some(4800),
        ..Dimensions::default()
      }
    );
    assert_eq!(
      Dimensions::min(64, 64),
      Dimensions {
        min_width: Some(64),
        min_height: Some(64),
        ..Dimensions::default()
      }
    );
    assert!(Dimensions::default().allows(1, 100_000));
  }
}
