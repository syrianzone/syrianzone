//! The places moderation domain, transport-free.
//!
//! The web dashboard and the agent MCP surface run the exact same validation,
//! state guards, locking and cache invalidation, instead of two copies drifting
//! apart.
//!
//! Rules that must not be relaxed:
//!  - Only `pending` places may be approved or rejected.
//!  - A place merged into another is closed: it can be deleted, but it is never
//!    approved and no owner change sends it back to review, or the duplicate
//!    would be published again behind a page that redirects to the survivor.
//!  - At most MAX_PHOTOS_PER_PLACE photos, at least one.
//!  - Both photo-count guards run under a row lock on the place, so concurrent
//!    writers cannot both read 9 and end at 11 (or both pass min-1 and leave 0).
//!  - Any change that can alter the map payload forgets the `places:map` cache.
//!
//! The owner endpoints and the moderation endpoints share the photo workflow but
//! not its after-effect: an owner's photo change sends the place back to review
//! (`reenters_moderation: true`), while a moderator's does not. That difference is
//! a parameter of the one implementation, not a second copy of it.
//!
//! PORT NOTE: a `#[singleton]` struct because the PHP class has constructor parameters (DECISIONS.md, Structure).
//! They are `PlaceImageService` and `PlacePolicy`, which are modules of free functions here, so the struct holds
//! nothing. Callers take it as `Inject<PlaceModerationService>`, or `laravel::resolve::<PlaceModerationService>()`
//! for PHP `app(PlaceModerationService::class)`. The constants are associated constants and the static
//! `forgetMapCache` is the associated `PlaceModerationService::forget_map_cache()`, as in place_governorates.rs.
//!
//! PORT NOTE: PHP's `array $attributes` is `PlaceAttributes` below, with the keys the callers send (`PlaceRules`
//! `details`, `edit` and `location`). A key the array may leave out is `Sometimes`. A model is returned by value, or
//! changed through `&mut`, as PHP changed the instance it was given.

use laravel::cache;
use laravel::container::singleton;
use laravel::db;
use laravel::http::UploadedFile;
use laravel::model::{Fill, create, update};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;

use crate::exceptions::places::place_action_exception;
use crate::models::place::Place;
use crate::models::place_photo::PlacePhoto;
use crate::services::governorates::governorate_data_service::GovernorateDataService;
use crate::services::place_image_service;
use crate::services::places::place_governorates::PlaceGovernorates;
use crate::services::places::place_policy;
use crate::support::auth::actor::Actor;

// TODO(port): unverified, verified.md has fill structs only as `#[laravel::input(fills = ..)]` (10.5, 11.11). This
// `#[derive(Fill)] #[fills(Place)]` outside a request, with `Sometimes` fields, is from docs/models.md ("Fill structs
// outside a request") and the form of services/polls/poll_editor.rs, as are the `place.update().fill(..)` builders
// below (docs/models.md "Building an update in steps", database model/update.rs:313) and `update!(place {
// ..attributes })` in `update`, which expands to the same `fill` (model-macros write.rs:113-139). A fill with every
// field `Missing` changes nothing, so it runs no hook and writes no `updated_at` (database model/update.rs:430-433), as
// PHP `update([])` wrote nothing.

/// The `$attributes` of `approve`, `update`, `return_to_moderation` and `mark_pending`: the keys of
/// `PlaceRules::details()`, `edit()` and `location()`.
#[derive(Debug, Default, Fill)]
#[fills(Place)]
pub struct PlaceAttributes {
  pub name: Sometimes<String>,
  pub category: Sometimes<String>,
  pub description: Sometimes<String>,
  pub lat: Sometimes<Decimal>,
  pub lng: Sometimes<Decimal>,
}

/// The `$attributes` of `submit`. PHP `array{name: string, category: string, description: string, lat:
/// float|int|string, lng: float|int|string}`.
///
/// PORT NOTE: `lat` and `lng` have the type of the DECIMAL columns, here and in `PlaceAttributes`. PHP passed the
/// validated value as it came and PDO sent it as text; the rules of place_rules.rs give an `f64`, so the caller
/// converts it once.
#[derive(Debug)]
pub struct SubmitAttributes {
  pub name: String,
  pub category: String,
  pub description: String,
  pub lat: Decimal,
  pub lng: Decimal,
}

#[singleton]
#[derive(Debug)]
pub struct PlaceModerationService;

impl PlaceModerationService {
  pub const MAX_PHOTOS_PER_PLACE: i64 = 10;

  pub const MAP_CACHE_KEY: &'static str = "places:map";

  /// A user's new place, pending review, with its photos in order. The row
  /// and the photo rows are one transaction; a failure also deletes the files
  /// already written, which a rollback cannot.
  pub async fn submit(&self, user_id: i64, attributes: SubmitAttributes, photos: &[UploadedFile]) -> laravel::Result<Place> {
    let mut stored: Vec<PlacePhoto> = Vec::new();
    // TODO(port): unverified, the closures of verified.md 11.8 capture nothing. This one borrows `&mut stored`,
    // `attributes` and `photos`. `db::transaction` puts no `'static` bound on it (database db.rs:973), but no probe has
    // awaited such a future inside a handler, which must be `Send`.
    let result = db::transaction(async |_| {
      let place = create!(Place {
        user_id,
        name: attributes.name.clone(),
        category: attributes.category.clone(),
        description: attributes.description.clone(),
        lat: attributes.lat.clone(),
        lng: attributes.lng.clone(),
        status: "pending",
      })
      .await?;
      for (sort, file) in photos.iter().enumerate() {
        stored.push(place_image_service::store(file, place.id, sort as i64).await?);
      }

      Ok(place)
    })
    .await;

    match result {
      Ok(place) => Ok(place),
      Err(error) => {
        for photo in &stored {
          place_image_service::delete_files(photo).await?;
        }

        Err(error)
      }
    }
  }

  /// PORT NOTE: PHP defaults `attributes` to `[]`. A caller that leaves it out passes `PlaceAttributes::default()`.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 400 `not_pending`, 404 `not_found`, 409 `merged`.
  pub async fn approve(&self, actor: &Actor, id: i64, attributes: PlaceAttributes) -> laravel::Result<Place> {
    place_policy::authorize(actor, place_policy::APPROVE)?;

    let mut place = self.find_or_fail(id).await?;

    self.assert_not_merged(&place)?;
    self.assert_pending(&place)?;

    // PHP `$attributes + [..]` lets a key of `$attributes` win. PlaceAttributes has no `status` and no `approved_at`,
    // so filling it first and setting those after writes the same row.
    place.update().fill(attributes).status("approved").approved_at(laravel::now()).await?;

    Self::forget_map_cache().await?;

    Ok(place)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 400 `not_pending`, 404 `not_found`.
  pub async fn reject(&self, actor: &Actor, id: i64, reason: Option<&str>) -> laravel::Result<Place> {
    place_policy::authorize(actor, place_policy::APPROVE)?;

    let mut place = self.find_or_fail(id).await?;

    self.assert_pending(&place)?;

    update!(place {
      status: "rejected",
      rejection_reason: reason.map(str::to_owned),
    })
    .await?;

    Ok(place)
  }

  /// Take a published place off the public map and send it back to the review
  /// queue (used when a report is upheld). It can then be rejected, edited or
  /// re-approved through the normal pending flow.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 400 `not_approved`, 404 `not_found`.
  pub async fn unpublish(&self, actor: &Actor, id: i64) -> laravel::Result<Place> {
    place_policy::authorize(actor, place_policy::APPROVE)?;

    let mut place = self.find_or_fail(id).await?;

    if place.status != "approved" {
      return Err(place_action_exception::not_approved(&place.status).into());
    }

    update!(place {
      status: "pending",
      approved_at: None::<Timestamp>,
    })
    .await?;

    Self::forget_map_cache().await?;

    Ok(place)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 404 `not_found`.
  pub async fn update(&self, actor: &Actor, id: i64, attributes: PlaceAttributes) -> laravel::Result<Place> {
    place_policy::authorize(actor, place_policy::EDIT)?;

    let mut place = self.find_or_fail(id).await?;

    update!(place { ..attributes }).await?;

    // name/category/coords are embedded in the map payload
    Self::forget_map_cache().await?;

    Ok(place)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 404 `not_found`.
  pub async fn delete(&self, actor: &Actor, id: i64) -> laravel::Result<()> {
    let place = Place::query().with(Place::photos.query(Place::photos_order)).find(id).await?;

    let Some(place) = place else {
      return Err(place_action_exception::not_found(id).into());
    };

    place_policy::authorize_owner_or(actor, &place, place_policy::DELETE)?;

    let photos = place.photos.to_vec();
    place.delete().await?;

    for photo in &photos {
      place_image_service::delete_files(photo).await?;
    }

    Self::forget_map_cache().await
  }

  /// Append a photo at the end of the place's ordering.
  ///
  /// `reenters_moderation` is what the owner surface has always done: a new
  /// photo puts the place back in the review queue with any prior verdict
  /// cleared. The dashboard and the agent tools do not, because a moderator
  /// adding material is not a new submission.
  ///
  /// PORT NOTE: PHP defaults `reenters_moderation` to false. A caller that leaves it out passes `false`.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 404 `not_found`, 409 `merged`, 422
  /// `photo_limit`.
  pub async fn add_photo(&self, actor: &Actor, place_id: i64, file: &UploadedFile, reenters_moderation: bool) -> laravel::Result<PlacePhoto> {
    let mut place = self.find_or_fail(place_id).await?;
    place_policy::authorize_owner_or(actor, &place, place_policy::EDIT)?;
    if reenters_moderation {
      self.assert_not_merged(&place)?;
    }

    // guard + store under a lock on the place row so two concurrent adds
    // cannot both read count 9 and end at 11
    // TODO(port): unverified, `lock_for_update` (database db/builder.rs:620, left out on SQLite) is not in verified.md,
    // and this closure borrows `&mut place`, `file` and `self`, where the closures of verified.md 11.8 capture nothing.
    let photo = db::transaction(async |_| {
      Place::query().filter(Place::id.eq(place.id)).lock_for_update().first().await?;

      if place.photos().count().await? >= Self::MAX_PHOTOS_PER_PLACE as u64 {
        return Ok(None);
      }

      let sort = place.photos().max::<i64>(PlacePhoto::sort).await?.unwrap_or(0) + 1;
      let photo = place_image_service::store(file, place.id, sort).await?;

      if reenters_moderation {
        self.mark_pending(&mut place, PlaceAttributes::default()).await?;
      }

      Ok(Some(photo))
    })
    .await?;

    let Some(photo) = photo else {
      return Err(place_action_exception::photo_limit(Self::MAX_PHOTOS_PER_PLACE).into());
    };

    // a first-position thumb can change the map thumb_url; forget unconditionally
    Self::forget_map_cache().await?;

    Ok(photo)
  }

  /// Errors: `ActionNotAllowed` 403 `missing`.
  pub async fn replace_photo(&self, actor: &Actor, photo_id: i64, file: &UploadedFile) -> laravel::Result<PlacePhoto> {
    place_policy::authorize(actor, place_policy::MODERATE_PHOTOS)?;
    let mut photo = PlacePhoto::find_or_fail(photo_id).await?;

    place_image_service::replace(&mut photo, file).await?;

    Self::forget_map_cache().await?;

    Ok(photo)
  }

  /// Rotate the photo's pixels. Approval status is deliberately kept.
  ///
  /// `with_recovery_hint` carries the one wording difference between the two
  /// surfaces that can hit a missing file: the dashboard/agent refusal says
  /// what to do next, the owner endpoint has never included that sentence.
  ///
  /// PORT NOTE: PHP defaults `with_recovery_hint` to true. A caller that leaves it out passes `true`.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 422 `photo_file_missing`.
  pub async fn rotate_photo(&self, actor: &Actor, photo_id: i64, with_recovery_hint: bool) -> laravel::Result<PlacePhoto> {
    let mut photo = PlacePhoto::query().with(PlacePhoto::place).find_or_fail(photo_id).await?;
    place_policy::authorize_owner_or(actor, &photo.place, place_policy::MODERATE_PHOTOS)?;

    // PORT NOTE: PHP catches `\RuntimeException` only: the missing display file, a failed existence check of the S3
    // adapter and the QueryException of the touch all extend it. An Intervention `ImageException` (a failed decode or
    // encode) does not, and goes on as a 500: place_image_service.rs gives it its own type for this check. A failed
    // read of the display was a TypeError (500) in PHP and is a storage error here, so it is the refusal (see the
    // PORT NOTE in `rotate_clockwise`).
    if let Err(error) = place_image_service::rotate_clockwise(&mut photo).await {
      if error.is::<place_image_service::ImageException>() {
        return Err(error);
      }

      // the file is gone from disk (cdn may still show a ghost copy):
      // only a re-upload helps
      return Err(place_action_exception::photo_file_missing(with_recovery_hint).into());
    }

    // the map cache embeds versioned thumb urls
    Self::forget_map_cache().await?;

    Ok(photo)
  }

  /// `reenters_moderation`: see `add_photo()`. The owner surface sends the place back to review, moderation does not.
  ///
  /// PORT NOTE: PHP defaults `reenters_moderation` to false. A caller that leaves it out passes `false`.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 409 `merged`, 422 `last_photo`.
  pub async fn delete_photo(&self, actor: &Actor, photo_id: i64, reenters_moderation: bool) -> laravel::Result<()> {
    let photo = PlacePhoto::query().with(PlacePhoto::place).find_or_fail(photo_id).await?;
    place_policy::authorize_owner_or(actor, &photo.place, place_policy::MODERATE_PHOTOS)?;
    if reenters_moderation {
      self.assert_not_merged(&photo.place)?;
    }

    // same lock as add_photo: two concurrent deletes on a 2-photo place must
    // not both pass the min-1 guard and leave the place with zero photos
    // TODO(port): unverified, `lock_for_update` as in `add_photo`, and this closure borrows `photo` and `self`.
    let deleted = db::transaction(async |_| {
      let place = Place::query().filter(Place::id.eq(photo.place_id)).lock_for_update().first().await?;

      if PlacePhoto::query().filter(PlacePhoto::place_id.eq(photo.place_id)).count().await? <= 1 {
        return Ok(false);
      }

      // `delete` consumes the model, and the files are deleted from `photo` after the commit.
      photo.clone().delete().await?;

      if reenters_moderation {
        // PORT NOTE: PHP passed the `?Place` of the lock query on, so a missing row was a TypeError (500). The
        // foreign key keeps the row, and the same 500 stands here.
        let mut place = place.ok_or_else(|| laravel::Error::msg("the place of the photo is missing"))?;
        self.mark_pending(&mut place, PlaceAttributes::default()).await?;
      }

      Ok(true)
    })
    .await?;

    if !deleted {
      return Err(place_action_exception::last_photo().into());
    }

    // files go after the row commit so a rollback cannot orphan the photo row
    place_image_service::delete_files(&photo).await?;

    Self::forget_map_cache().await
  }

  /// Errors: `PlaceActionException` 404 `not_found`.
  pub async fn find_or_fail(&self, id: i64) -> laravel::Result<Place> {
    let place = Place::find(id).await?;

    let Some(place) = place else {
      return Err(place_action_exception::not_found(id).into());
    };

    Ok(place)
  }

  fn assert_not_merged(&self, place: &Place) -> laravel::Result<()> {
    if place.merged_into_id.is_some() {
      return Err(place_action_exception::merged().into());
    }

    Ok(())
  }

  fn assert_pending(&self, place: &Place) -> laravel::Result<()> {
    if place.status != "pending" {
      return Err(place_action_exception::not_pending(&place.status).into());
    }

    Ok(())
  }

  /// Edited content re-enters moderation: any prior rejection reason and
  /// approval are cleared, and the (possibly approved) pin leaves the public map.
  ///
  /// The cache forget stays outside the caller's transaction (see the note on
  /// PlaceReportController::resolve); a concurrent map read must not re-cache a
  /// status change that has not committed yet.
  ///
  /// PORT NOTE: PHP defaults `attributes` to `[]`. A caller that leaves it out passes `PlaceAttributes::default()`.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 409 `merged`.
  pub async fn return_to_moderation(&self, actor: &Actor, place: &mut Place, attributes: PlaceAttributes) -> laravel::Result<()> {
    place_policy::authorize_owner_or(actor, place, place_policy::EDIT)?;
    self.assert_not_merged(place)?;

    self.mark_pending(place, attributes).await?;

    Self::forget_map_cache().await
  }

  async fn mark_pending(&self, place: &mut Place, attributes: PlaceAttributes) -> laravel::Result<()> {
    // PHP `$attributes + [..]`: PlaceAttributes has none of the three keys, so the order does not change the row.
    place
      .update()
      .fill(attributes)
      .status("pending")
      .rejection_reason(None::<String>)
      .approved_at(None::<Timestamp>)
      .await
  }

  /// The one way to drop the cached map payload. Anything that changes a pin,
  /// its photos or its moderation state calls this.
  pub async fn forget_map_cache() -> laravel::Result<()> {
    cache::forget(Self::MAP_CACHE_KEY).await?;
    PlaceGovernorates::forget().await?;
    cache::forget(GovernorateDataService::PLACES_CACHE_KEY).await?;

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Services/Places/PlaceModerationService.php (403 lines)
//   confidence: medium
//   todos:      4
//   notes:      #[singleton] unit struct (Inject<PlaceModerationService> or laravel::resolve); MAX_PHOTOS_PER_PLACE (i64) and MAP_CACHE_KEY (&'static str) are associated consts, as place_rules.rs and place_directory.rs read them, and forget_map_cache is an associated async fn; every method is async and returns laravel::Result; PHP arrays are PlaceAttributes (#[derive(Fill)] #[fills(Place)], Sometimes fields name/category/description/lat/lng, lat/lng Decimal as the model) and SubmitAttributes (plain struct, lat/lng Decimal), so a handler converts the f64 of place_rules.rs; return_to_moderation takes &mut Place; reject takes Option<&str> and writes it as Option<String>; rotate_photo passes place_image_service::ImageException on (PHP's 500) and turns every other error of rotate_clockwise into photo_file_missing (PHP catch RuntimeException); PHP defaults are explicit arguments; calls the real signatures of models place.rs and place_photo.rs, place_image_service.rs, place_governorates.rs (PlaceGovernorates::forget) and governorate_data_service.rs (GovernorateDataService::PLACES_CACHE_KEY); the four TODOs: #[derive(Fill)] outside a request with place.update().fill(..) and update!(place { ..attributes }), and the three db::transaction closures (lock_for_update, captured borrows); not from verified.md and not marked: Error::is (as the green http/middleware/throttle.rs:192), Model::query().with(..).find(id) (database model/query.rs:369, the Option sibling of the verified find_or_fail), Eager::query(Place::photos_order) with a fn item (relation.rs:409, FnOnce); place.photos() is a Builder<PlacePhoto> (model-macros relation.rs:417), so its count() and max::<i64>(..) are the verified forms of 11.5 and 19.2
//   review:     4 fixed, 0 rejected
