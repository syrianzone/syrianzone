//! The read side of Mishwar: the queries the pages and the JSON API answer
//! from. Writes go through PlaceModerationService; presentation through
//! PlacePresenter.
//!
//! PORT NOTE: `PlaceDirectory` has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure).

use indexmap::IndexMap;
use laravel::cache;
use laravel::db::{self, col};
use laravel::model::Eager;
use laravel::numeric::Decimal;
use laravel::pagination::Paginator;
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};

use crate::models::place::Place;
use crate::models::place_photo::PlacePhoto;
use crate::services::places::place_governorates::PlaceGovernorates;
use crate::services::places::place_moderation_service::PlaceModerationService;
use crate::support::arabic_search;
use crate::support::eloquent;
use crate::support::php;

pub const PER_PAGE: u64 = 20;

pub const PHOTOS_PER_PAGE: u64 = 24;

/// The list filters of `search`. PHP `array{user_id?: int|string|null, category?: string|null, governorate?:
/// string|null, q?: string|null, sort?: string|null}`.
// PORT NOTE: a struct in place of the validated array. A key that the array does not have is `None`. `user_id` is
// an `i64`: `PlaceRules::listFilters` validates it as `integer|min:1` (place_rules.rs decodes it to an `i64`, 0 for
// a missing key) before `PlaceController::index`, the only caller, passes it on. So `! empty(..)` is `!= 0`.
#[derive(Clone, Debug, Default)]
pub struct SearchFilters {
  pub user_id: Option<i64>,
  pub category: Option<String>,
  pub governorate: Option<String>,
  pub q: Option<String>,
  pub sort: Option<String>,
}

/// One place of `nearby` with its distance.
// PORT NOTE: PHP sets `$p->distance_m` on the model. A `#[model]` struct has no field for a value that is not a
// column, so the place and its distance travel together.
#[derive(Debug)]
pub struct NearbyPlace {
  pub place: Place,
  pub distance_m: i64,
}

/// One photo of `photo_grid` with the columns of its place.
// PORT NOTE: PHP returned `PlacePhoto` models that carry the four place columns as extra attributes. A model query
// returns only the model's own columns (queries.md section 9, gotcha 4), so this is a `db::table` row. `thumb_url`
// and `display_url` are `PlacePhoto::versioned_url_for(&row.thumb_path, row.updated_at.map(|at| at.as_second()))`
// and the same with `display_path`.
#[derive(Clone, Debug, db::FromRow)]
pub struct PhotoGridRow {
  pub id: i64,
  pub place_id: i64,
  pub original_path: String,
  pub display_path: String,
  pub thumb_path: String,
  pub sort: i64,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
  pub place_name: String,
  pub place_category: String,
  pub place_lat: Decimal,
  pub place_lng: Decimal,
}

/// List shapes only read the first thumb, so only the cover photo (lowest
/// sort) of each place is loaded, and only the columns thumb_url needs. A
/// place can carry up to ten photos; the map alone was pulling every one.
// PERF(port): `select('id', 'place_id', 'thumb_path', 'sort', 'updated_at')`, a model query has no column list, so
// the whole photo row is read.
// TODO(port): `Place::photos.query(..)` with a raw condition, and `laravel::model::Eager` as a return type, are from
// the framework source (database model/relation.rs:376, 409), not from verified.md. `Place::photos_order` keeps the
// `orderBy('sort')` of the relation, which Eloquent adds to every load of it.
pub fn thumb_photos() -> Eager<Place, PlacePhoto> {
  // updated_at feeds the cache-busting ?v= in thumb_url
  Place::photos.query(|q| {
    Place::photos_order(q).filter(db::raw!(
      "place_photos.sort = (select min(cover.sort) from place_photos as cover where cover.place_id = place_photos.place_id)"
    ))
  })
}

/// Any place by id, whatever its status (a shared map link may name a merged one).
pub async fn find(id: i64) -> laravel::Result<Option<Place>> {
  Place::find(id).await
}

/// A published place, or null.
pub async fn find_approved(id: i64) -> laravel::Result<Option<Place>> {
  Place::query().filter(Place::status.eq("approved")).find(id).await
}

/// A place with its author and photos, whatever its status, or null.
pub async fn find_for_detail(id: i64) -> laravel::Result<Option<Place>> {
  Place::query()
    .with((Place::user, Place::photos.query(Place::photos_order)))
    .find(id)
    .await
}

/// A place with its author and photos, whatever its status.
pub async fn find_for_detail_or_fail(id: i64) -> laravel::Result<Place> {
  Place::query()
    .with((Place::user, Place::photos.query(Place::photos_order)))
    .find_or_fail(id)
    .await
}

/// The newest published places.
pub async fn latest_approved() -> laravel::Result<Paginator<Place>> {
  Place::query()
    .filter(Place::status.eq("approved"))
    .with(thumb_photos())
    .latest(Place::created_at)
    .paginate(PER_PAGE)
    .await
}

/// Published places matching the list filters: one author, a category, a
/// governorate (the one its pin falls in), a folded Arabic search over the
/// name and description, newest or most saved first.
pub async fn search(filters: &SearchFilters) -> laravel::Result<Paginator<Place>> {
  let mut query = Place::query().filter(Place::status.eq("approved")).with(thumb_photos());

  if let Some(user_id) = filters.user_id.filter(|user_id| *user_id != 0) {
    query = query.filter(Place::user_id.eq(user_id));
  }
  if let Some(category) = filters.category.as_deref().filter(|category| php::truthy_str(category)) {
    query = query.filter(Place::category.eq(category));
  }
  if let Some(governorate) = filters.governorate.as_deref().filter(|governorate| php::truthy_str(governorate)) {
    let map = laravel::resolve::<PlaceGovernorates>().await?.map().await?;
    let ids: Vec<i64> = map.iter().filter(|(_, gov)| gov.as_str() == governorate).map(|(id, _)| *id).collect();
    query = query.filter(Place::id.is_in(ids));
  }
  if let Some(q) = filters.q.as_deref().filter(|q| php::truthy_str(q)) {
    // Places are named and described in Arabic: both sides fold, so «احمد»
    // finds «أحمد» and «صلاه» finds «صلاة».
    let mut needle = arabic_search::fold(q);
    if needle.is_empty() {
      needle = q.to_owned();
    }
    // A literal substring: `%` and `_` match themselves. An explicit ESCAPE
    // character, because MySQL and SQLite disagree on a default.
    let like = format!("%{}%", needle.replace('!', "!!").replace('%', "!%").replace('_', "!_"));
    // TODO(port): two `db::raw!` conditions joined with `|` in one filter are queries.md sections 3 and 7, not
    // verified.md.
    query = query.filter(db::raw!("name_fold LIKE {like} ESCAPE '!'") | db::raw!("description_fold LIKE {like} ESCAPE '!'"));
  }
  if filters.sort.as_deref().unwrap_or("newest") == "popular" {
    query = query.order_by(Place::saves_count.desc()).latest(Place::created_at);
  } else {
    query = query.latest(Place::created_at);
  }

  query.paginate(PER_PAGE).await
}

/// Places within `radius_km` of a point, nearest first, each carrying its
/// `distance_m`. Published places only, plus the pending places of
/// `pending_owner_id` (a requester's own submissions, never other users').
// PORT NOTE: `limit` is a `u64`, the type of the builder's `limit`. Both PHP callers pass a literal.
pub async fn nearby(
  lat: f64,
  lng: f64,
  radius_km: f64,
  limit: u64,
  exclude_id: Option<i64>,
  pending_owner_id: Option<i64>,
) -> laravel::Result<Vec<NearbyPlace>> {
  let lat_delta = radius_km / 111.045;
  let lng_delta = radius_km / (111.045 * lat.to_radians().cos().max(0.01));
  let radius_m = radius_km * 1000.0;
  // Longitude degrees shrink with latitude; squared, it weights the planar
  // distance the database sorts by.
  let lng_weight = lat.to_radians().cos().powi(2);

  // PORT NOTE: PDO sent each bound float as its text of 14 significant digits. `php::db_float` gives the query the
  // same numbers (foundation.md section 3).
  let (lat_low, lat_high) = (php::db_float(lat - lat_delta), php::db_float(lat + lat_delta));
  let (lng_low, lng_high) = (php::db_float(lng - lng_delta), php::db_float(lng + lng_delta));
  let (bound_lat, bound_lng, bound_weight) = (php::db_float(lat), php::db_float(lng), php::db_float(lng_weight));

  let visible = match pending_owner_id {
    Some(pending_owner_id) => Place::status.eq("approved") | (Place::status.eq("pending") & Place::user_id.eq(pending_owner_id)),
    None => Place::status.eq("approved"),
  };

  // TODO(port): not from verified.md: `col("lat").between(..)` with floats against a DECIMAL column and
  // `order_by(db::raw!(..))` with captures (queries.md sections 2 and 3).
  let places = Place::query()
    .filter(visible)
    .filter(exclude_id.map(|exclude_id| Place::id.ne(exclude_id)))
    .filter(col("lat").between(lat_low, lat_high))
    .filter(col("lng").between(lng_low, lng_high))
    // A dense box can hold thousands of places for a list of `limit`: the
    // database keeps the nearest by planar distance (plain arithmetic, so
    // it runs on every driver), and the exact distance below orders them.
    // Twice the limit covers the rows the two measures rank differently.
    .order_by(db::raw!(
      "(lat - {bound_lat}) * (lat - {bound_lat}) + (lng - {bound_lng}) * (lng - {bound_lng}) * {bound_weight}"
    ))
    .order_by(Place::id)
    .limit(limit * 2)
    .with(thumb_photos())
    .get()
    .await?;

  let mut nearby: Vec<NearbyPlace> = places
    .into_iter()
    .map(|p| {
      let (p_lat, p_lng) = (p.lat.to_f64().unwrap_or_default(), p.lng.to_f64().unwrap_or_default());
      let d_lat = (p_lat - lat).to_radians();
      let d_lng = (p_lng - lng).to_radians();
      let a = (d_lat / 2.0).sin().powi(2) + lat.to_radians().cos() * p_lat.to_radians().cos() * (d_lng / 2.0).sin().powi(2);
      let distance_m = php::round(6371000.0 * 2.0 * a.sqrt().asin(), 0) as i64;

      NearbyPlace { place: p, distance_m }
    })
    .filter(|p| p.distance_m as f64 <= radius_m)
    .collect();
  nearby.sort_by(|a, b| a.distance_m.cmp(&b.distance_m));
  nearby.truncate(limit as usize);

  Ok(nearby)
}

/// Every published place as a map pin, cached until a moderation or photo
/// change clears it.
pub async fn map_geo_json() -> laravel::Result<Value> {
  cache::remember(PlaceModerationService::MAP_CACHE_KEY, 300.seconds(), async || {
    // Every approved place is a pin, so this is the largest read in the
    // module and it is rebuilt after any moderation or photo change. Plain
    // rows instead of a model per place and per photo, with only the pin's
    // columns (no description, no moderation fields) and only the cover.
    let covers = db::table("place_photos")
      .join("places", col("places.id").eq(col("place_photos.place_id")))
      .filter(col("places.status").eq("approved"))
      .filter(db::raw!(
        "place_photos.sort = (select min(cover.sort) from place_photos as cover where cover.place_id = place_photos.place_id)"
      ))
      .order_by("place_photos.id")
      .select(["place_photos.place_id", "place_photos.thumb_path", "place_photos.updated_at"])
      .get::<(i64, String, Option<Timestamp>)>()
      .await?;

    // PORT NOTE: PHP read `updated_at` as text and parsed it in `config('app.timezone')`, which is UTC. The row
    // holds a `Timestamp` already, so the timezone lookup is gone and the seconds are the same.
    let mut thumbs: IndexMap<i64, String> = IndexMap::new();
    for (place_id, thumb_path, updated_at) in covers {
      // first row wins when two photos share the lowest sort, as before
      if !thumbs.contains_key(&place_id) {
        thumbs.insert(
          place_id,
          PlacePhoto::versioned_url_for(&thumb_path, updated_at.map(|at| at.as_second())).await?,
        );
      }
    }

    let mut features = Vec::new();
    let places = db::table("places")
      .filter(col("status").eq("approved"))
      .order_by("id")
      .select(["id", "name", "category", "lat", "lng", "user_id"])
      .get::<(i64, String, String, Decimal, Decimal, i64)>()
      .await?;
    for (id, name, category, lat, lng, user_id) in places {
      features.push(json!({
        "type": "Feature",
        "geometry": { "type": "Point", "coordinates": [eloquent::float_value(&lng), eloquent::float_value(&lat)] },
        "properties": {
          "id": id,
          "name": name,
          "category": category,
          // user_id lets the client filter pins to one guide without a per-user cache
          "user_id": user_id,
          "thumb_url": thumbs.get(&id),
        },
      }));
    }

    Ok::<Value, laravel::Error>(json!({ "type": "FeatureCollection", "features": features }))
  })
  .await
}

/// Photos of published places, newest first, each with its place's name,
/// category and position; optionally one author's only.
// TODO(port): not from verified.md: `paginate::<Row>` on `db::table` (database pagination/query.rs:43) and
// `"place_photos.*"` as a select item beside `"x as y"` names (queries.md section 2).
pub async fn photo_grid(user_id: Option<i64>) -> laravel::Result<Paginator<PhotoGridRow>> {
  db::table("place_photos")
    .join("places", col("places.id").eq(col("place_photos.place_id")))
    .filter(col("places.status").eq("approved"))
    .filter(user_id.map(|user_id| col("places.user_id").eq(user_id)))
    // place_photos.* keeps updated_at on the row so thumb_url/display_url stay versioned
    .select([
      "place_photos.*",
      "places.name as place_name",
      "places.category as place_category",
      "places.lat as place_lat",
      "places.lng as place_lng",
    ])
    .order_by(col("place_photos.id").desc())
    .paginate::<PhotoGridRow>(PHOTOS_PER_PAGE)
    .await
}

/// A user's own places, whatever their status, newest first.
pub async fn owned_by(user_id: i64) -> laravel::Result<Paginator<Place>> {
  Place::query()
    .filter(Place::user_id.eq(user_id))
    .with(thumb_photos())
    .latest(Place::created_at)
    .paginate(PER_PAGE)
    .await
}

/// The published places a user saved, most recently saved first.
pub async fn saved_by(user_id: i64) -> laravel::Result<Paginator<Place>> {
  // Join instead of whereHas so the list orders by when the user saved, not by place age.
  // PORT NOTE: `select('places.*')` is what a model query selects (database model/query.rs:507).
  Place::query()
    .join("place_saves", col("place_saves.place_id").eq(col("places.id")))
    .filter(col("place_saves.user_id").eq(user_id))
    .filter(col("places.status").eq("approved"))
    .order_by(col("place_saves.created_at").desc())
    .with(thumb_photos())
    .paginate(PER_PAGE)
    .await
}

/// One of the user's own places. A stranger's place and an unknown id are
/// the same 404, so ownership never leaks existence.
pub async fn find_owned_or_fail(user_id: i64, id: i64) -> laravel::Result<Place> {
  Place::query().filter(Place::user_id.eq(user_id)).find_or_fail(id).await
}

/// A photo on one of the user's own places (a 404 otherwise, as find_owned_or_fail).
pub async fn find_owned_photo_or_fail(user_id: i64, id: i64) -> laravel::Result<PlacePhoto> {
  PlacePhoto::query()
    .has_where(PlacePhoto::place, Place::user_id.eq(user_id))
    .find_or_fail(id)
    .await
}

// PORT STATUS
//   source:     app/Services/Places/PlaceDirectory.php (301 lines)
//   confidence: medium
//   todos:      4
//   notes:      a module of free functions, every read is async and returns laravel::Result; PER_PAGE and PHOTOS_PER_PAGE are u64; thumb_photos() returns laravel::model::Eager<Place, PlacePhoto> for .with(..); search takes &SearchFilters (a struct of this file in place of the validated array, user_id already an i64); nearby returns Vec<NearbyPlace { place, distance_m }> because a model has no field for distance_m, and its limit is a u64; photo_grid returns Paginator<PhotoGridRow>, a db::table row with every place_photos column and the four place aliases, so PlacePresenter::photo_wall_item builds thumb_url and display_url with PlacePhoto::versioned_url_for; map_geo_json caches and returns a serde_json::Value; MAP_CACHE_KEY is read from place_moderation_service.rs, where it is the associated const PlaceModerationService::MAP_CACHE_KEY (&'static str) of the #[singleton] struct; SearchFilters.user_id is the i64 that the integer|min:1 rule of PlaceRules::listFilters validated; the fields of PhotoGridRow have the types of models/place_photo.rs and models/place.rs; every load of photos applies Place::photos_order; bound floats go through php::db_float as PDO sent them; not from verified.md: Eager as a return type, relation.query with db::raw!, Builder::find on a filtered query, db::raw! | db::raw!, col(..).between with f64 on DECIMAL, order_by(db::raw!) with captures, order_by(col(..).desc()) and col(..) filters on a model query with a join, filter(Option<Condition>) on db::table, paginate::<Row> on db::table, "t.*" in a select array, tuple rows with Decimal and Option<Timestamp>, laravel::resolve::<PlaceGovernorates>()
//   review:     2 fixed, 1 rejected
