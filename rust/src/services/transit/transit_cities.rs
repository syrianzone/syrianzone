//! The public city list: one query and one cache owner.
//!
//! `/transit` and `GET /api/v1/transit/cities` used to build the same rows twice, in two
//! copies of the same query that disagreed on null handling. The API's version
//! adds the governorate icon; everything else is this file.

use std::sync::Arc;

use laravel::cache;
use laravel::container::singleton;
use laravel::db::{self, col};
use laravel::prelude::*;
use serde::Serialize;
use serde_json::Value;

use crate::services::transit::governorate_icon_service::GovernorateIconService;
use crate::services::transit::transit_cache;
use crate::services::transit::transit_presenter::{self, CityRow};

/// PORT NOTE: a `#[singleton]` struct (DECISIONS.md, Structure: a test swaps it). The constructor parameter
/// `TransitPresenter` is a module of free functions here, so only `icons` is a field.
// TODO(port): a `#[singleton]` struct with an `#[inject]` field of `Arc<T>` is core.md section 10 and the framework's
// own test (laravel-rust-0.1.3/tests/container_discovery.rs:66), not verified.md. `GovernorateIconService` is
// registered by a `#[singleton]` function, and the test injects such a service the same way (`stripe: Arc<Stripe>`).
// The field is private, so a test cannot build the struct for `app.swap`: the PHP mock answered `[]` for `forPage`
// and `forCards` (tests/Feature/PerformanceOptimizationTest.php:155), which a swap of this struct cannot do.
// The test injects into a `#[singleton(as = dyn ..)]` struct, not a plain one, and the no-argument `#[singleton]`
// function of governorate_icon_service.rs is unverified too. If CI rejects the field, drop it and take the service
// with `laravel::resolve::<GovernorateIconService>()` in `rows`.
#[singleton]
#[derive(Debug)]
pub struct TransitCities {
  #[inject]
  icons: Arc<GovernorateIconService>,
}

/// One item of `for_cards`. PHP `array{id: string, nameAr: string, nameEn: string, status: string, routeCount: int}`.
#[derive(Clone, Debug, Serialize, db::FromRow)]
pub struct CityCard {
  pub id: String,
  #[serde(rename = "nameAr")]
  pub name_ar: String,
  #[serde(rename = "nameEn")]
  pub name_en: String,
  pub status: String,
  #[serde(rename = "routeCount")]
  pub route_count: i64,
}

impl TransitCities {
  /// The rows are cheap but the page is hot; both copies live for an hour.
  // TODO(port): `Self::TTL.seconds()` on an i64 const as a cache lifetime is from the source (jiff span.rs:3808,
  // cache.rs:399). verified.md has only a literal (`10.minutes()`).
  const TTL: i64 = 3600;

  /// The page's copy: names, bounds and counts, no icons (the browser draws
  /// them from its own SVG bundle).
  pub async fn for_page(&self) -> laravel::Result<Vec<Value>> {
    cache::remember(transit_cache::CITIES, Self::TTL.seconds(), async || self.rows(false).await).await
  }

  /// The API's copy: the same rows, each with the governorate outline an
  /// external client cannot draw by itself.
  pub async fn for_api(&self) -> laravel::Result<Vec<Value>> {
    cache::remember(transit_cache::CITIES_API, Self::TTL.seconds(), async || self.rows(true).await).await
  }

  /// The card fields only: names, status and the live published-route count,
  /// without the map geometry.
  ///
  /// The 404 page draws the same city cards as the landing page, so it needs
  /// the same live counts, but it is rendered by the exception handler, on a
  /// path that may not be a transit one, and the two payloads above are
  /// MySQL-only (`ST_AsGeoJSON`). This query is plain SQL and is deliberately
  /// not cached: a 404 is not a hot page, and its counts come from the table.
  // PORT NOTE: PHP read `City` models with a column list and only printed them, so the rows are a `db::table` row
  // struct (DECISIONS.md, Database). `withCount(['routes as routeCount' => ..])` is the count subquery that Eloquent
  // wrote, under the alias `route_count`, which prints as `routeCount`. Its `status` has no table name, as in PHP:
  // the closure's `where('status', ..)` is not qualified by Eloquent.
  // TODO(port): a subquery as a select item (`Builder::alias`, db/db/builder.rs:430) in a select tuple with column
  // names, read into a `db::FromRow` struct, is from the framework source, not verified.md.
  pub async fn for_cards(&self) -> laravel::Result<Vec<CityCard>> {
    let route_count = db::table("routes")
      .select([col("*").count()])
      .filter(col("cities.id").eq(col("routes.city_id")))
      .filter(col("status").eq("published"));

    db::table("cities")
      .select(("id", "name_ar", "name_en", "status", route_count.alias("route_count")))
      .order_by("id")
      .get::<CityCard>()
      .await
  }

  async fn rows(&self, with_icons: bool) -> laravel::Result<Vec<Value>> {
    let route_count = db::table("routes")
      .select([col("*").count()])
      .filter(col("cities.id").eq(col("routes.city_id")))
      .filter(col("status").eq("published"));

    // PORT NOTE: MySQL only, as in PHP. The rows are the `CityRow` of transit_presenter.rs, which has the fields of
    // this select list in its order, with the count under `route_count`.
    // TODO(port): `db::raw!(..).alias(..)` and a subquery in one select tuple, and `ST_AsGeoJSON(..)` into the
    // `Option<serde_json::Value>` fields of `CityRow`, are queries.md sections 3 and 7 (expr.rs:1494, builder.rs:430,
    // row.rs:494), not verified.md. MySQL: UNVERIFIED.
    let cities = db::table("cities")
      .select((
        "id",
        "name_ar",
        "name_en",
        "zoom",
        "status",
        db::raw!("ST_AsGeoJSON(center)").alias("center_geojson"),
        db::raw!("ST_AsGeoJSON(bounds)").alias("bounds_geojson"),
        route_count.alias("route_count"),
      ))
      .get::<CityRow>()
      .await?;

    cities
      .iter()
      .map(|city| transit_presenter::city(city, if with_icons { self.icons.for_city(&city.id)? } else { None }))
      .collect()
  }
}

// PORT STATUS
//   source:     app/Services/Transit/TransitCities.php (97 lines)
//   confidence: medium
//   todos:      4
//   notes:      #[singleton] struct with one #[inject] icons: Arc<GovernorateIconService> (framework test form, never compiled here), taken as Inject<TransitCities> or laravel::resolve::<TransitCities>(); for_page and for_api are async and return laravel::Result<Vec<Value>> (the cached rows of transit_presenter::city), for_cards returns laravel::Result<Vec<CityCard>>, the name that inertia.md section 6 imports; all three read db::table("cities") with a count subquery as a select item (route_count), not a City model, because a model query has no select and no aliased count; rows is MySQL only (ST_AsGeoJSON), for_cards is plain SQL; the cache lifetime is Self::TTL.seconds() on an i64 const (the form of services/prayer/prayer_times_service.rs, from the jiff and cache source, not verified.md: TODO); the closure of cache::remember borrows self; a test cannot build the struct to swap it and a swap cannot answer [] as the PHP mock did (TODO); if CI rejects the #[inject] field, rows takes the service with laravel::resolve::<GovernorateIconService>(); the status filter of the count subquery is unqualified, as Eloquent wrote it
//   review:     2 fixed, 1 rejected
