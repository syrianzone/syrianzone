//! Decides whether an approved Mishwar place has enough content to be indexed
//! by search engines (and listed in sitemaps / submitted via IndexNow).
//!
//! Thin rule: fewer than 15 words in the description AND at most 1 photo.
//! Thin pages still render normally for visitors and direct links, but carry
//! `robots: noindex, follow` and stay out of the sitemaps.
//!
//! PORT NOTE: a class of static methods only, so a module of free functions (DECISIONS.md, Structure).
//! `PlaceIndexability::isThin($place)` is `place_indexability::is_thin(&place, None).await?`.

use std::sync::LazyLock;

use regex::Regex;

use crate::models::place::Place;
use crate::support::php;

pub const MIN_DESCRIPTION_WORDS: i64 = 15;

pub const MAX_THIN_PHOTOS: i64 = 1;

// PORT NOTE: the PHP pattern is `/\s+/u`. PCRE2 counts U+180E as a space and the `\s` of `regex` does not, the same
// pattern as support/seo/preview/arabic.rs.
static SPACES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\s\x{180E}]+/u"));

pub fn word_count(description: Option<&str>) -> i64 {
  let trimmed = php::trim(description.unwrap_or(""));
  if trimmed.is_empty() {
    return 0;
  }

  // PORT NOTE: PHP guards `is_array($words)`, which is false only when preg_split fails on invalid UTF-8. A `&str`
  // cannot hold that, so the split always gives a count.
  SPACES.split(trimmed).filter(|word| !word.is_empty()).count() as i64
}

/// PORT NOTE: async, because the last branch counts with a query.
pub async fn photo_count(place: &Place) -> laravel::Result<i64> {
  // The loaded rows themselves, as `$place->photos->count()`: `place.photos.count()` would prefer a `with_count`
  // value, and a list page loads only the cover photo (place_directory::thumb_photos) next to that count.
  if place.photos.is_loaded() {
    return Ok(place.photos.len() as i64);
  }

  // PERF(port): `isset($place->photos_count)`. The framework cannot tell whether a query counted a relation that it
  // did not load (models.md gotcha 14): the count is private, and `place.photos.count()` panics when the relation is
  // neither counted nor loaded (database model/loaded.rs:93-101). A counted place runs the count query here too. The
  // value is the same.
  Ok(place.photos().count().await? as i64)
}

pub fn is_thin_content(description: Option<&str>, photo_count: i64) -> bool {
  word_count(description) < MIN_DESCRIPTION_WORDS && photo_count <= MAX_THIN_PHOTOS
}

/// PORT NOTE: PHP defaults `photo_count` to null. A caller that leaves it out passes `None`.
pub async fn is_thin(place: &Place, photo_count: Option<i64>) -> laravel::Result<bool> {
  let photos = match photo_count {
    Some(photos) => photos,
    None => self::photo_count(place).await?,
  };

  Ok(is_thin_content(Some(place.description.as_str()), photos))
}

/// PORT NOTE: PHP defaults `photo_count` to null. A caller that leaves it out passes `None`.
pub async fn is_indexable(place: &Place, photo_count: Option<i64>) -> laravel::Result<bool> {
  Ok(place.status == "approved" && !is_thin(place, photo_count).await?)
}

// PORT STATUS
//   source:     app/Services/Places/PlaceIndexability.php (63 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of free functions; word_count and is_thin_content are sync, photo_count, is_thin and is_indexable are async and return laravel::Result (the count query); counts are i64; reads Place::description as String (NOT NULL text), Place::status as String, the HasMany field `photos` with is_loaded() and len() (verified.md 11.6) and the relation method photos(), a Builder<PlacePhoto> whose count() is verified.md 11.5 (models/place.rs, wave 8, same cycle); the photos_count shortcut is a PERF(port): a caller that holds a with_count of photos without the rows passes Some(count) to skip the query
//   review:     1 fixed, 0 rejected
