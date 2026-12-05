//! Which governorate each approved Mishwar place falls in, by point-in-polygon
//! on the shipped OCHA admin-1 boundaries. Every approved place is classified
//! in one pass and cached, since place pages, hubs and governorate pages all
//! ask for it.

use indexmap::IndexMap;
use laravel::cache;
use laravel::container::singleton;
use laravel::db::{self, col};
use laravel::numeric::Decimal;
use laravel::prelude::*;

use crate::models::place::Place;
use crate::services::governorates::governorate_geometry;

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (DECISIONS.md, Structure).
/// It is `GovernorateGeometry`, a module of free functions here, so the struct holds nothing.
#[singleton]
#[derive(Debug)]
pub struct PlaceGovernorates;

impl PlaceGovernorates {
  pub const CACHE_KEY: &'static str = "places:governorate-by-place:v1";

  /// Place id to governorate id (a key of `facts::governorates()`).
  pub async fn map(&self) -> laravel::Result<IndexMap<i64, String>> {
    // TODO(port): an `IndexMap<i64, String>` as a cached value is not from verified.md. Its JSON keys are the ids as
    // text, which serde_json must read back into `i64`.
    cache::remember(Self::CACHE_KEY, 30.minutes(), async || {
      let mut map: IndexMap<i64, String> = IndexMap::new();
      // PORT NOTE: `Place::query()->get(['id', 'lat', 'lng'])` only reads the three columns, so it is a `db::table`
      // read (DECISIONS.md, Database).
      // TODO(port): a tuple row with two `Decimal` values from `db::table` is not probed (verified.md 18).
      let places = db::table("places")
        .filter(col("status").eq("approved"))
        .filter(col("lat").is_not_null())
        .filter(col("lng").is_not_null())
        .select(["id", "lat", "lng"])
        .get::<(i64, Decimal, Decimal)>()
        .await?;

      for (place_id, lat, lng) in places {
        let id = governorate_geometry::governorate_id_for_point(lat.to_f64().unwrap_or_default(), lng.to_f64().unwrap_or_default(), 0.05)?;
        if let Some(id) = id {
          map.insert(place_id, id);
        }
      }

      Ok::<IndexMap<i64, String>, laravel::Error>(map)
    })
    .await
  }

  pub async fn for_place(&self, place: &Place) -> laravel::Result<Option<String>> {
    // PORT NOTE: PHP calls `map()` twice here. The second call is a cache hit, so one read gives the same answer.
    // TODO(port): a let chain over `self.map().await?` is not from verified.md. The map is a temporary of the
    // condition: if CI rejects the borrow, bind the map with `let` before the `if`.
    if place.status == "approved"
      && let Some(id) = self.map().await?.get(&place.id)
    {
      return Ok(Some(id.clone()));
    }

    // not cached yet (just approved) or not approved: classify directly
    // PORT NOTE: the PHP null check of `lat` and `lng` is gone, because the columns are NOT NULL and the fields
    // cannot hold a null.
    governorate_geometry::governorate_id_for_point(place.lat.to_f64().unwrap_or_default(), place.lng.to_f64().unwrap_or_default(), 0.05)
  }

  /// Drop the cached map; call after an approval, move or deletion.
  pub async fn forget() -> laravel::Result<()> {
    cache::forget(Self::CACHE_KEY).await?;

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Services/Places/PlaceGovernorates.php (60 lines)
//   confidence: medium
//   todos:      3
//   notes:      #[singleton] unit struct, taken as Inject<PlaceGovernorates>, an #[inject] Arc<PlaceGovernorates> field or laravel::resolve::<PlaceGovernorates>(); map(&self) is async and returns laravel::Result<IndexMap<i64, String>> (place id to governorate id, in the row order of the read), for_place(&self, &Place) returns laravel::Result<Option<String>>, forget() is an async associated fn that returns laravel::Result<()>, so PlaceObserver and PlaceModerationService await it; governorate_id_for_point gets the PHP default 0.05; for_place reads Place.status (String) and Place.lat, lng (Decimal, NOT NULL, so the PHP null check has no form); not from verified.md: a tuple row with two Decimal values from db::table, col(..).is_not_null(), an IndexMap<i64, String> as a cached value (its JSON keys are the ids as text, which serde_json reads back into i64), a let chain with an await in an if (edition 2024)
//   review:     1 fixed, 0 rejected
