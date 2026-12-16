//! The single shape places are presented in.
//!
//! The web dashboard, the agent tools and the public mishwar endpoints all read
//! the same rows. The admin and agent surfaces share one shape, and the public
//! surfaces have their own, narrower, shapes, also built here, so a field can
//! be renamed once instead of in every controller that served it.
//!
//! PORT NOTE: the PHP class has no constructor and no property, so it is a module of free functions (DECISIONS.md,
//! Structure). A caller that took `PlacePresenter $presenter` calls these functions by path. Each PHP array shape is
//! a struct of this file, fields in the PHP key order. A shape that spreads `publicListItem` flattens it first.
//! Every shape with a photo URL is async and returns `laravel::Result`, because `PlacePhoto::thumb_url` is.
//! `report` and `edit_suggestion` are async for the queries that stand in for the PHP lazy load.

use laravel::db::{Builder, col};
use laravel::numeric::Decimal;
use laravel::pagination::Paginator;
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::Serialize;

use crate::models::place::Place;
use crate::models::place_edit_suggestion::PlaceEditSuggestion;
use crate::models::place_photo::PlacePhoto;
use crate::models::place_report::PlaceReport;
use crate::models::place_save::PlaceSave;
use crate::models::user::User;
use crate::services::guide_level_service::GuideLevel;
use crate::services::places::place_directory::PhotoGridRow;
use crate::support::{eloquent, php};

/// The shape of `item`.
#[derive(Clone, Debug, Serialize)]
pub struct PlaceItem {
  pub id: i64,
  pub name: String,
  pub category: String,
  pub description: String,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: Decimal,
  #[serde(serialize_with = "eloquent::float")]
  pub lng: Decimal,
  pub thumb_url: Option<String>,
  pub saves_count: i64,
  pub status: String,
  pub user: PlaceUser,
  pub photos: Vec<PresentedPhoto>,
  pub saved_by_me: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  pub rejection_reason: Option<String>,
  pub merged_into_id: Option<i64>,
}

/// The `user` of `item`.
#[derive(Clone, Debug, Serialize)]
pub struct PlaceUser {
  pub id: i64,
  pub name: String,
  pub avatar_url: Option<String>,
}

/// The shape of `public_list_item`.
#[derive(Clone, Debug, Serialize)]
pub struct PublicListItem {
  pub id: i64,
  pub name: String,
  pub category: String,
  pub description: String,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: Decimal,
  #[serde(serialize_with = "eloquent::float")]
  pub lng: Decimal,
  pub thumb_url: Option<String>,
  pub saves_count: i64,
  pub url: String,
}

/// The shape of `public_detail`: the keys of `PublicListItem`, then its own.
#[derive(Clone, Debug, Serialize)]
pub struct PublicDetail {
  #[serde(flatten)]
  pub list: PublicListItem,
  pub status: String,
  pub user: PublicDetailUser,
  pub photos: Vec<PresentedPhoto>,
  pub saved_by_me: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
}

/// The `user` of `public_detail`.
#[derive(Clone, Debug, Serialize)]
pub struct PublicDetailUser {
  pub id: i64,
  pub name: String,
  pub avatar_url: Option<String>,
  pub level: i64,
  pub points: i64,
}

/// The shape of `owner_list_item`: the keys of `PublicListItem`, then its own.
#[derive(Clone, Debug, Serialize)]
pub struct OwnerListItem {
  #[serde(flatten)]
  pub list: PublicListItem,
  pub status: String,
  pub rejection_reason: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
}

/// The shape of `photo`.
#[derive(Clone, Debug, Serialize)]
pub struct PresentedPhoto {
  pub id: i64,
  pub thumb_url: String,
  pub display_url: String,
  pub sort: i64,
}

/// The shape of `report`.
#[derive(Clone, Debug, Serialize)]
pub struct PresentedReport {
  pub id: i64,
  pub reason: String,
  pub details: Option<String>,
  pub status: String,
  pub created_at: Option<String>,
  pub user: ReportUser,
  pub place: ReportPlace,
}

/// The `user` of `report`.
#[derive(Clone, Debug, Serialize)]
pub struct ReportUser {
  pub id: Option<i64>,
  pub name: String,
}

/// The `place` of `report`.
#[derive(Clone, Debug, Serialize)]
pub struct ReportPlace {
  pub id: Option<i64>,
  pub name: Option<String>,
  pub status: Option<String>,
}

/// The shape of `photo_urls`.
#[derive(Clone, Debug, Serialize)]
pub struct PhotoUrls {
  pub id: i64,
  pub thumb_url: String,
  pub display_url: String,
}

/// The shape of `photo_wall_item`.
#[derive(Clone, Debug, Serialize)]
pub struct PhotoWallItem {
  pub id: i64,
  pub thumb_url: String,
  pub display_url: String,
  pub place: PhotoWallPlace,
}

/// The `place` of `photo_wall_item`.
#[derive(Clone, Debug, Serialize)]
pub struct PhotoWallPlace {
  pub id: i64,
  pub name: String,
  pub category: String,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: Decimal,
  #[serde(serialize_with = "eloquent::float")]
  pub lng: Decimal,
}

/// The shape of `edit_suggestion`.
#[derive(Clone, Debug, Serialize)]
pub struct PresentedEditSuggestion {
  pub id: i64,
  pub place_id: i64,
  pub status: String,
  pub proposed: ProposedEdit,
  pub note: Option<String>,
  pub resolution_note: Option<String>,
  pub created_at: Option<String>,
  pub reviewed_at: Option<String>,
  pub user: Option<SuggestionUser>,
  pub reviewer: Option<SuggestionUser>,
  pub place: Option<SuggestionPlace>,
}

/// The `proposed` of `edit_suggestion`.
#[derive(Clone, Debug, Serialize)]
pub struct ProposedEdit {
  pub name: Option<String>,
  pub category: Option<String>,
  pub description: Option<String>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub lat: Option<Decimal>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub lng: Option<Decimal>,
}

/// The `user` and the `reviewer` of `edit_suggestion`.
#[derive(Clone, Debug, Serialize)]
pub struct SuggestionUser {
  pub id: i64,
  pub name: String,
}

/// The `place` of `edit_suggestion`.
#[derive(Clone, Debug, Serialize)]
pub struct SuggestionPlace {
  pub id: i64,
  pub name: String,
  pub category: String,
  pub description: String,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: Decimal,
  #[serde(serialize_with = "eloquent::float")]
  pub lng: Decimal,
  pub status: String,
}

/// Base query for the moderation queue, with the relations the serializer
/// needs already eager-loaded.
///
/// PORT NOTE: Rust has no default arguments, so every PHP default of this file is passed by the caller (`viewer_id`
/// `None`, `per_page` 20, `page` `None`). The alias `saved_by_me` does not exist: `with_exists` fills
/// `place.saves.exists()`, which `item` reads.
pub fn query(viewer_id: Option<i64>) -> Builder<Place> {
  // PORT NOTE: Eloquent writes `where('user_id', null)` as `user_id IS NULL`, so a guest's `saved_by_me` is false.
  // `PlaceSave::user_id` is NOT NULL and has no `is_null`, so that branch names the column. The subquery renames its
  // table only for a self-relation (database model/relation.rs:2185), so `place_saves` is the name it reads.
  // TODO(port): `with_exists` of a constrained relation, `col(..).is_null()` inside it, and `HasMany::exists()` are
  // from the framework source (database model/relation.rs:708, loaded.rs:338), not verified.md. Prove it: a place
  // saved by user A presents `saved_by_me` true for A, false for user B and false for `None`.
  let saved_by_me = match viewer_id {
    Some(viewer_id) => PlaceSave::user_id.eq(viewer_id),
    None => col("place_saves.user_id").is_null(),
  };

  Place::query()
    .with((Place::user, Place::photos.query(Place::photos_order)))
    .with_exists(Place::saves.query(|q| q.filter(saved_by_me)))
    .latest(Place::created_at)
}

pub async fn paginate(status: Option<&str>, per_page: u64, viewer_id: Option<i64>, page: Option<u64>) -> laravel::Result<Paginator<Place>> {
  let mut query = query(viewer_id);

  if let Some(status) = status
    && status != "all"
  {
    query = query.filter(Place::status.eq(status));
  }

  // A null page is read off the HTTP request; an agent passes its own.
  query.paginate(per_page).page(page).await
}

pub async fn present(place: &Place, viewer_id: Option<i64>) -> laravel::Result<Place> {
  query(viewer_id).find_or_fail(place.id).await
}

/// The moderation row: everything a reviewer or an agent needs.
///
/// PORT NOTE: PHP lazy-loads `user` and `photos` and reads a missing `saved_by_me` alias as false. Here an unloaded
/// relation panics, so the place must come from `query` (through `paginate` or `present`), as in every PHP caller.
/// `saved_by_me` holds the PHP value only with the `with_exists` of `query`: `exists()` falls back to `with_count`,
/// then to the loaded saves of every user, and panics when none of the three is there (database model/loaded.rs:113).
pub async fn item(p: &Place) -> laravel::Result<PlaceItem> {
  let thumb_url = match p.photos.first() {
    Some(photo) => Some(photo.thumb_url().await?),
    None => None,
  };
  let mut photos = Vec::new();
  for photo in p.photos.iter() {
    photos.push(self::photo(photo).await?);
  }

  Ok(PlaceItem {
    id: p.id,
    name: p.name.clone(),
    category: p.category.clone(),
    description: p.description.clone(),
    lat: p.lat.clone(),
    lng: p.lng.clone(),
    thumb_url,
    saves_count: p.saves_count,
    status: p.status.clone(),
    user: PlaceUser {
      id: p.user.id,
      name: p.user.name.clone(),
      avatar_url: p.user.avatar_url.clone(),
    },
    photos,
    saved_by_me: p.saves.exists(),
    created_at: p.created_at,
    rejection_reason: p.rejection_reason.clone(),
    merged_into_id: p.merged_into_id,
  })
}

/// The public list row: the map, the cards and the nearby drawer.
///
/// PORT NOTE: PHP lazy-loads `photos`. Here an unloaded relation panics. Every PHP caller passed loaded photos, and
/// the ported readers load them: `place_directory::thumb_photos()` (the cover alone is enough) in `search`, `nearby`,
/// `latest_approved`, `owned_by` and `saved_by`, and `find_for_detail` for `public_detail`.
pub async fn public_list_item(p: &Place) -> laravel::Result<PublicListItem> {
  let thumb_url = match p.photos.first() {
    Some(photo) => Some(photo.thumb_url().await?),
    None => None,
  };

  Ok(PublicListItem {
    id: p.id,
    name: p.name.clone(),
    category: p.category.clone(),
    description: p.description.clone(),
    lat: p.lat.clone(),
    lng: p.lng.clone(),
    thumb_url,
    saves_count: p.saves_count,
    url: p.public_path(),
  })
}

/// The public detail: the list row plus moderation state, the contributor's
/// standing and every photo.
///
/// PORT NOTE: PHP lazy-loads `user` and `photos`. Here an unloaded relation panics, so the place must come from
/// `place_directory::find_for_detail` or `find_for_detail_or_fail`, which load both, as in every PHP caller.
pub async fn public_detail(p: &Place, guide: &GuideLevel, saved_by_me: bool) -> laravel::Result<PublicDetail> {
  let list = public_list_item(p).await?;
  let mut photos = Vec::new();
  for photo in p.photos.iter() {
    photos.push(self::photo(photo).await?);
  }

  Ok(PublicDetail {
    list,
    status: p.status.clone(),
    user: PublicDetailUser {
      id: p.user.id,
      name: p.user.name.clone(),
      avatar_url: p.user.avatar_url.clone(),
      level: guide.level,
      points: guide.points,
    },
    photos,
    saved_by_me,
    created_at: p.created_at,
  })
}

/// The owner's own list (/my/places): the list row plus what moderation said.
///
/// Needs: photos, as `public_list_item` (`place_directory::owned_by` loads them).
pub async fn owner_list_item(p: &Place) -> laravel::Result<OwnerListItem> {
  Ok(OwnerListItem {
    list: public_list_item(p).await?,
    status: p.status.clone(),
    rejection_reason: p.rejection_reason.clone(),
    created_at: p.created_at,
  })
}

pub async fn photo(photo: &PlacePhoto) -> laravel::Result<PresentedPhoto> {
  Ok(PresentedPhoto {
    id: photo.id,
    thumb_url: photo.thumb_url().await?,
    display_url: photo.display_url().await?,
    sort: photo.sort,
  })
}

/// A visitor report in the agents' report queue, with its author (or a
/// placeholder once the account is gone) and the place it is filed on.
pub async fn report(r: &PlaceReport) -> laravel::Result<PresentedReport> {
  // PORT NOTE: PHP `$r->user` and `$r->place` read the loaded relation, or lazy-load it, and are null for a row that
  // is gone. The query below is that lazy load: a Rust relation that is not loaded panics, and a loaded `BelongsTo`
  // without `Option` cannot hold a missing row. `user` is `withTrashed` in PHP, so the query has no filter.
  let fetched_user;
  let user = match r.user.try_loaded() {
    Some(user) => Some(user),
    None => {
      fetched_user = User::find(r.user_id).await?;
      fetched_user.as_ref()
    }
  };
  let fetched_place;
  let place = match r.place.try_loaded() {
    Some(place) => Some(place),
    None => {
      fetched_place = Place::find(r.place_id).await?;
      fetched_place.as_ref()
    }
  };

  Ok(PresentedReport {
    id: r.id,
    reason: r.reason.clone(),
    details: r.details.clone(),
    status: r.status.clone(),
    created_at: r.created_at.as_ref().map(php::to_iso8601_string),
    user: ReportUser {
      id: user.map(|user| user.id),
      name: user.map(|user| user.name.clone()).unwrap_or_else(|| "مستخدم محذوف".to_owned()),
    },
    place: ReportPlace {
      id: place.map(|place| place.id),
      name: place.map(|place| place.name.clone()),
      status: place.map(|place| place.status.clone()),
    },
  })
}

/// The refreshed urls a photo mutation answers with, without the ordering.
pub async fn photo_urls(photo: &PlacePhoto) -> laravel::Result<PhotoUrls> {
  Ok(PhotoUrls {
    id: photo.id,
    thumb_url: photo.thumb_url().await?,
    display_url: photo.display_url().await?,
  })
}

/// A photo on the public wall, with the place columns the grid joins in
/// (see PlaceDiscoveryController::photos()). They arrive as aliases, not as
/// a loaded relation. lat/lng ride along so the grid can fly to the place
/// without a second fetch.
///
/// PORT NOTE: PHP took the `PlacePhoto` models of `PlaceDirectory::photoGrid`, which carried the aliases as extra
/// attributes. The Rust grid returns `PhotoGridRow` rows (place_directory.rs), so the URLs are built from the row
/// with `PlacePhoto::versioned_url_for`, which is what the model accessors call.
pub async fn photo_wall_item(photo: &PhotoGridRow) -> laravel::Result<PhotoWallItem> {
  let version = photo.updated_at.map(|updated_at| updated_at.as_second());

  Ok(PhotoWallItem {
    id: photo.id,
    thumb_url: PlacePhoto::versioned_url_for(&photo.thumb_path, version).await?,
    display_url: PlacePhoto::versioned_url_for(&photo.display_path, version).await?,
    place: PhotoWallPlace {
      id: photo.place_id,
      name: photo.place_name.clone(),
      category: photo.place_category.clone(),
      lat: photo.place_lat.clone(),
      lng: photo.place_lng.clone(),
    },
  })
}

/// A visitor-proposed edit to a published place, paired with the place's
/// current values so moderators see a before/after diff.
pub async fn edit_suggestion(s: &PlaceEditSuggestion) -> laravel::Result<PresentedEditSuggestion> {
  // PORT NOTE: PHP `$s->user`, `$s->reviewer` and `$s->place` read the loaded relation, or lazy-load it (the
  // `fresh(..) ?? $suggestion` fallback of PlaceEditSuggestionService loads nothing). Both user relations hide a
  // trashed user in PHP. The Rust `user` relation has no filter (`user_id` is NOT NULL, models/place_edit_suggestion.rs),
  // so a trashed user reads as null here. `reviewer` carries the filter itself.
  let fetched_user;
  let user = match s.user.try_loaded() {
    Some(user) => Some(user).filter(|user| !user.trashed()),
    None => {
      fetched_user = User::first_where(User::id.eq(s.user_id) & User::not_trashed()).await?;
      fetched_user.as_ref()
    }
  };
  let fetched_reviewer;
  let reviewer = match s.reviewer.try_loaded() {
    Some(reviewer) => reviewer.as_ref(),
    None => {
      fetched_reviewer = match s.reviewed_by {
        Some(reviewed_by) => User::first_where(User::id.eq(reviewed_by) & User::not_trashed()).await?,
        None => None,
      };
      fetched_reviewer.as_ref()
    }
  };
  let fetched_place;
  let place = match s.place.try_loaded() {
    Some(place) => Some(place),
    None => {
      fetched_place = Place::find(s.place_id).await?;
      fetched_place.as_ref()
    }
  };

  Ok(PresentedEditSuggestion {
    id: s.id,
    place_id: s.place_id,
    status: s.status.clone(),
    proposed: ProposedEdit {
      name: s.name.clone(),
      category: s.category.clone(),
      description: s.description.clone(),
      lat: s.lat.clone(),
      lng: s.lng.clone(),
    },
    note: s.note.clone(),
    resolution_note: s.resolution_note.clone(),
    created_at: s.created_at.as_ref().map(php::to_iso8601_string),
    reviewed_at: s.reviewed_at.as_ref().map(php::to_iso8601_string),
    user: user.map(|user| SuggestionUser {
      id: user.id,
      name: user.name.clone(),
    }),
    reviewer: reviewer.map(|reviewer| SuggestionUser {
      id: reviewer.id,
      name: reviewer.name.clone(),
    }),
    place: place.map(|place| SuggestionPlace {
      id: place.id,
      name: place.name.clone(),
      category: place.category.clone(),
      description: place.description.clone(),
      lat: place.lat.clone(),
      lng: place.lng.clone(),
      status: place.status.clone(),
    }),
  })
}

// PORT STATUS
//   source:     app/Services/Places/PlacePresenter.php (256 lines)
//   confidence: medium
//   todos:      1
//   notes:      module of free functions, callers drop the presenter argument and pass every PHP default (viewer_id None, per_page 20, page None); query(Option<i64>) -> laravel::db::Builder<Place> loads user and photos (Place::photos_order) and with_exists of saves filtered by the viewer (alias saved_by_me read as p.saves.exists(); a None viewer is col("place_saves.user_id").is_null(), as Eloquent's where(.., null)); paginate(Option<&str>, u64, Option<i64>, Option<u64>) -> Paginator<Place> with .page(page) (foundation.md 6); present(&Place, Option<i64>) -> Place; every shape is a Serialize struct in the PHP key order (PlaceItem, PublicListItem, PublicDetail, OwnerListItem, PresentedPhoto, PresentedReport, PhotoUrls, PhotoWallItem, PresentedEditSuggestion), and only PublicDetail and OwnerListItem flatten PublicListItem, first (tests/Feature/PlacesPublicShapeTest.php asserts both key orders); lat and lng are Decimal with eloquent::float, $p->created_at is Option<Timestamp> with eloquent::timestamp_opt, toIso8601String is php::to_iso8601_string; item, public_list_item, public_detail, owner_list_item, photo, photo_urls and photo_wall_item are async and return laravel::Result because PlacePhoto::thumb_url is, report and edit_suggestion because of their lazy-load queries, so a PHP ->through(fn => presenter) caller cannot use the sync Paginator::map directly; public_detail takes &GuideLevel; photo_wall_item takes &PhotoGridRow (place_directory.rs) and builds URLs with PlacePhoto::versioned_url_for; item, public_list_item, public_detail and owner_list_item read loaded relations and panic on an unloaded one where PHP lazy-loaded (a PORT NOTE at each names the loader: query for item, place_directory::find_for_detail for public_detail, thumb_photos for the list rows), and saved_by_me of item is the PHP value only with the with_exists of query; report and edit_suggestion keep the PHP null branches with try_loaded() and a lazy-load query when not loaded, and edit_suggestion reads a trashed user as null (the PlacePresenter.php:243 item of the TODO in models/place_edit_suggestion.rs, done here); forms from ported code, not verified.md: BelongsTo::try_loaded (loaded.rs:438, as in transit_presenter.rs and sy_official_presenter.rs), serialize_with = "eloquent::float" on a plain struct (governorate_geometry.rs), serde flatten of a plain struct (contributor_directory.rs; verified.md 11.3 for a model); not from verified.md, under the TODO: with_exists of a constrained relation, HasMany::exists, col(..).is_null() in a relation query; let chains are edition 2024.
//   review:     4 fixed, 4 rejected
