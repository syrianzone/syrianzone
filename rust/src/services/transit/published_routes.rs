//! The published routes of a city's map, as the public API and the city page
//! list them. One place, so the page's first HTML and the JSON a browser
//! fetches afterwards cannot disagree. The key is `transit_cache::routes_key()`,
//! so `transit_cache::forget_city()` reaches it.

use laravel::cache;
use laravel::container::singleton;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};

use crate::models::city::City;
use crate::models::route::Route;
use crate::services::transit::transit_cache;

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (DECISIONS.md, Structure).
/// That parameter is `TransitCache`, which is a module of free functions here, so the struct holds nothing.
#[singleton]
#[derive(Debug)]
pub struct PublishedRoutes;

/// One item of `for_city`. PHP `array{id: string, cityId: string, nameAr: string, nameEn: string|null, colorIndex:
/// int|null, priceOld: int|null, priceNew: int|null, stopsCount: int}`.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PublishedRoute {
  pub id: String,
  #[serde(rename = "cityId")]
  pub city_id: String,
  #[serde(rename = "nameAr")]
  pub name_ar: String,
  #[serde(rename = "nameEn")]
  pub name_en: Option<String>,
  #[serde(rename = "colorIndex")]
  pub color_index: Option<i64>,
  #[serde(rename = "priceOld")]
  pub price_old: Option<i64>,
  #[serde(rename = "priceNew")]
  pub price_new: Option<i64>,
  #[serde(rename = "stopsCount")]
  pub stops_count: i64,
}

impl PublishedRoutes {
  /// Routes of every city drawn on the same map as `city_id` (Damascus and
  /// Rif Dimashq share one). The caller is responsible for the city existing.
  pub async fn for_city(&self, city_id: &str) -> laravel::Result<Vec<PublishedRoute>> {
    let city_ids = City::map_group(city_id);

    cache::remember(&transit_cache::routes_key(&city_ids), 600.seconds(), async || {
      // PERF(port): `select('id', 'city_id', ..)`. A model query has no `select` (queries.md section 2), so the
      // rows carry every column of `routes`. The PHP note on the order of `select()` and `withStopsCount()` has
      // nothing left to guard.
      // TODO(port): `with_count(Route::stops)` over a `BelongsToMany` with a join row, and the read
      // `r.stops.count()`, are not in verified.md (11.6 has them for a `HasMany`). The proof is the framework test
      // tests/model_filters.rs:484. Prove them here with a test that creates a route with stops.
      let routes = Route::query()
        .filter(Route::city_id.is_in(&city_ids))
        .filter(Route::status.eq("published"))
        .scope(Route::scope_with_stops_count)
        .get()
        .await?;

      Ok::<_, laravel::Error>(
        routes
          .iter()
          .map(|r| PublishedRoute {
            id: r.id.clone(),
            city_id: r.city_id.clone(),
            name_ar: r.name_ar.clone(),
            name_en: r.name_en.clone(),
            // PORT NOTE: `color_index` is NOT NULL in the migration and an `i64` on the model, so the PHP null arm
            // never runs.
            color_index: Some(r.color_index),
            price_old: r.price_old,
            price_new: r.price_new,
            stops_count: r.stops.count() as i64,
          })
          .collect::<Vec<PublishedRoute>>(),
      )
    })
    .await
  }
}

// PORT STATUS
//   source:     app/Services/Transit/PublishedRoutes.php (51 lines)
//   confidence: medium
//   todos:      1
//   notes:      #[singleton] unit struct taken as Inject<PublishedRoutes> (the form of square_webp_image_service.rs); for_city(&self, &str) is async and returns laravel::Result<Vec<PublishedRoute>>, a Serialize + Deserialize struct with the camelCase keys in the PHP order; the query is two filters, .scope(Route::scope_with_stops_count) and get, with no select (PERF); stops_count reads r.stops.count(), which with with_count over a BelongsToMany with a join row is not in verified.md (TODO, framework test model_filters.rs:484 only); is_in(&Vec<String>) is the form of voting_service.rs:212; the closure captures city_ids as tierlist_leaderboard.rs does
//   review:     1 fixed, 0 rejected
