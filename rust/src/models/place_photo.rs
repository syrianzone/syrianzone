use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::storage;
use laravel::time::Timestamp;

use crate::config::filesystems::Media;
use crate::models::place::Place;
use crate::support::eloquent;

#[model(table = "place_photos")]
pub struct PlacePhoto {
  pub id: i64,
  pub place_id: i64,
  pub original_path: String,
  pub display_path: String,
  pub thumb_path: String,
  #[default]
  pub sort: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub place: BelongsTo<Place>,
}

impl PlacePhoto {
  // /storage is served with a year-long immutable cache, so URLs must change when
  // pixels change: reprocess()/rotateClockwise() touch the row and the version
  // comes from updated_at (?v=). This differs from AvatarService's fresh-UUID
  // strategy on purpose: avatar_url is embedded in auth responses and cached
  // client-side without a version param, so only a never-seen path busts;
  // place thumbs always render via these versioned accessors, so ?v= suffices
  // and keeps paths stable. replace() still mints fresh paths (new entity).
  //
  // PORT NOTE: the accessors `getThumbUrlAttribute` and `getDisplayUrlAttribute` are the methods `thumb_url()` and
  // `display_url()` (models.md section 4). They are async and fallible, because `disk.url` is.
  pub async fn thumb_url(&self) -> laravel::Result<String> {
    self.versioned_url(&self.thumb_path).await
  }

  pub async fn display_url(&self) -> laravel::Result<String> {
    self.versioned_url(&self.display_path).await
  }

  async fn versioned_url(&self, path: &str) -> laravel::Result<String> {
    Self::versioned_url_for(path, self.updated_at.map(|updated_at| updated_at.as_second())).await
  }

  // The same URL from a raw path and timestamp, for bulk payloads (the map)
  // that read photo rows without building a model for each one.
  pub async fn versioned_url_for(path: &str, version: Option<i64>) -> laravel::Result<String> {
    let media_disk = {
      let config = laravel::config();
      config.section::<Media>().disk.clone()
    };

    // TODO(port): `disk.url` is UNVERIFIED (verified.md 18, http/storage/web.rs:186), and its string is not the PHP
    // one, which was the disk's `url` joined to the raw path: it percent-encodes each path segment, on the public
    // disk it puts the origin of the request in front where PHP used APP_URL, and it is an Err for a disk without a
    // public URL where PHP still built a URL. The same gap as services/directories/square_webp_image_service.rs: the
    // coordinator decides.
    Ok(format!("{}?v={}", storage::disk(&media_disk)?.url(path).await?, version.unwrap_or(0)))
  }
}

// ***** database/factories/PlacePhotoFactory.php *****

#[factory(PlacePhoto)]
pub struct PlacePhotoFactory;

impl PlacePhotoFactory {
  fn definition(_fake: &mut Faker) -> impl IntoCreate<PlacePhoto> {
    let uuid = laravel::str::uuid().to_string();

    // PORT NOTE: `place: Place::factory()` leaves `place` loaded on the created photo, and `user` on that place
    // (verified.md trap 11), where PHP `'place_id' => Place::factory()` set only the key. A test that prints a
    // factory photo calls `.without_relations()` first.
    create!(PlacePhoto {
      place: Place::factory(),
      original_path: format!("places/1/{uuid}.jpg"),
      display_path: format!("places/1/{uuid}_display.webp"),
      thumb_path: format!("places/1/{uuid}_thumb.webp"),
      sort: 0_i64,
    })
  }
}

// PORT STATUS
//   source:     app/Models/PlacePhoto.php (38 lines), database/factories/PlacePhotoFactory.php (25 lines)
//   confidence: medium
//   todos:      1
//   notes:      i64 key; sort is i64 on an unsigned small integer with a default; the accessors are thumb_url() and display_url(), async and laravel::Result<String> because disk.url is (a caller that PHP wrote as a plain property read now awaits), and versioned_url_for(path, Option<i64>) is async too; disk.url is not in verified.md and its string differs from PHP (the TODO); the media disk is read from config::filesystems::Media in a block so the config guard is dropped before the await (trap 16); updated_at.as_second() is the Timestamp form of support/php.rs; the factory uses laravel::str::uuid() (v4, as Str::uuid) and leaves place loaded, with its user (trap 11, PORT NOTE: without_relations() before a print); the observer is not in this file.
//   review:     1 fixed, 0 rejected
