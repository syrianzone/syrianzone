//! The public transit network reads: a city's map, the stops near a point, and
//! the route and stop search. Geometry is read with ST_AsGeoJSON.

use indexmap::IndexMap;
use laravel::cache;
use laravel::container::singleton;
use laravel::db::{self, col};
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::city::City;
use crate::services::transit::transit_cache;
use crate::services::transit::transit_presenter::{self, RouteFeatureRow};
use crate::support::arabic_search;
use crate::support::php;

/// PORT NOTE: a `#[singleton]` struct because the PHP class has constructor parameters (DECISIONS.md, Structure).
/// They are `TransitCache` and `TransitPresenter`, which are modules of free functions here, so the struct holds
/// nothing.
#[singleton]
#[derive(Debug)]
pub struct TransitNetwork;

/// A published route with its line, as `map_data` selects it.
// PORT NOTE: PHP selected `routes.*`. The struct has the columns that `route_feature` reads, and a `db::FromRow`
// struct ignores the others (queries.md section 4). `color_index` is `integer NOT NULL default 0`
// (create_routes_table.php:16), so it is an `i64`, and `Some(r.color_index)` keeps the `?? 0` of `route_feature`.
#[derive(db::FromRow)]
struct RouteGeometryRow {
  id: String,
  name_ar: String,
  name_en: Option<String>,
  color_index: i64,
  price_old: Option<i64>,
  price_new: Option<i64>,
  geojson: Option<Value>,
}

#[derive(db::FromRow)]
struct MapStopRow {
  id: String,
  name_ar: String,
  geojson: Option<Value>,
}

#[derive(db::FromRow)]
struct NearbyStopRow {
  id: String,
  name_ar: String,
  city_id: String,
  geojson: Option<Value>,
}

#[derive(db::FromRow)]
struct RouteResultRow {
  id: String,
  name_ar: String,
  name_en: Option<String>,
  city_id: String,
}

#[derive(db::FromRow)]
struct StopResultRow {
  id: String,
  name_ar: String,
  city_id: String,
}

impl TransitNetwork {
  /// Most results one search returns per kind (routes, stops).
  pub const SEARCH_LIMIT: u64 = 50;

  /// The city ids a public endpoint serves for a city: the Damascus metro
  /// pair is one network (routes cross the boundary), everything else is
  /// itself. Null for an unknown city.
  pub async fn city_ids(&self, id: &str) -> laravel::Result<Option<Vec<String>>> {
    Ok(if City::query().filter(City::id.eq(id)).exists().await? {
      Some(City::map_group(id))
    } else {
      None
    })
  }

  /// The published routes and their stops in a city's network, as two GeoJSON
  /// FeatureCollections, cached for ten minutes.
  // PORT NOTE: MySQL only, as in PHP. MySQL types `ST_AsGeoJSON(..)` as JSON, so each `geojson` comes decoded and
  // the `json_decode` calls go (queries.md section 7). The geometry columns are NOT NULL, so `geojson` is never NULL
  // here. If it were, PHP failed with a TypeError (`routeFeature` and `stopFeature` take an `array`) and cached
  // nothing, where this prints `"geometry": null`. `nearby_stops` and `search` are the same: PHP raised on the
  // offset of null, this prints `"coordinates": null`.
  // TODO(port): not from verified.md, each from queries.md sections 3 and 7 and the framework source: a select tuple
  // with `col("routes.*")` (db/db/builder.rs:335) and `db::raw!(..).alias(..)` (expr.rs:1494), `db::exists` with a
  // join on the inner builder and `| !db::exists(..)` (expr.rs:290), `ST_AsGeoJSON(..)` into `Option<Value>`
  // through `db::FromRow`. MySQL: UNVERIFIED.
  // TODO(port): the `exists | !exists` of the stops read is PHP `where(fn ($q) => $q->whereExists(..)
  // ->orWhereNotExists(..))`. It needs the parentheses that the compiler gives a `Condition::Any` beside another
  // filter (db/builder/compile.rs:402 to 423), and `!db::exists(..)` must print `not exists` (compile.rs:433). Read
  // from the source only: CI must show the SQL.
  pub async fn map_data(&self, id: &str, city_ids: &[String]) -> laravel::Result<Value> {
    cache::remember(&transit_cache::map_data_key(id), 600.seconds(), async || {
      let route_geometries = db::table("route_geometries")
        .join("routes", col("route_geometries.route_id").eq(col("routes.id")))
        .filter(col("routes.city_id").is_in(city_ids))
        .filter(col("routes.status").eq("published"))
        .select((col("routes.*"), db::raw!("ST_AsGeoJSON(route_geometries.geometry)").alias("geojson")))
        .get::<RouteGeometryRow>()
        .await?;

      let route_features: Vec<Value> = route_geometries
        .into_iter()
        .map(|r| {
          transit_presenter::route_feature(
            RouteFeatureRow {
              id: &r.id,
              name_ar: &r.name_ar,
              name_en: r.name_en.as_deref(),
              color_index: Some(r.color_index),
              price_old: r.price_old,
              price_new: r.price_new,
            },
            r.geojson.clone().unwrap_or(Value::Null),
          )
        })
        .collect();

      // A stop only unpublished routes serve is as hidden as they are.
      // One no route serves at all stays, as it always has.
      let stops = db::table("stops")
        .filter(col("city_id").is_in(city_ids))
        .filter(
          db::exists(
            db::table("route_stop")
              .join("routes", col("route_stop.route_id").eq(col("routes.id")))
              .filter(col("route_stop.stop_id").eq(col("stops.id")))
              .filter(col("routes.status").eq("published")),
          ) | !db::exists(db::table("route_stop").filter(col("route_stop.stop_id").eq(col("stops.id")))),
        )
        .select(("id", "name_ar", db::raw!("ST_AsGeoJSON(geometry)").alias("geojson")))
        .get::<MapStopRow>()
        .await?;

      // Batch load all route associations: one query instead of one per stop
      let stop_ids: Vec<&str> = stops.iter().map(|s| s.id.as_str()).collect();
      let mut route_map: IndexMap<String, Vec<String>> = IndexMap::new();
      for (stop_id, route_id) in db::table("route_stop")
        .join("routes", col("route_stop.route_id").eq(col("routes.id")))
        .filter(col("route_stop.stop_id").is_in(stop_ids))
        .filter(col("routes.status").eq("published"))
        .select(["route_stop.stop_id", "route_stop.route_id"])
        .get::<(String, String)>()
        .await?
      {
        route_map.entry(stop_id).or_default().push(route_id);
      }

      let stop_features: Vec<Value> = stops
        .into_iter()
        .map(|s| {
          transit_presenter::stop_feature(
            &s.id,
            &s.name_ar,
            s.geojson.clone().unwrap_or(Value::Null),
            Some(route_map.get(&s.id).cloned().unwrap_or_default()),
          )
        })
        .collect();

      Ok::<Value, laravel::Error>(json!({
        "routes": {
          "type": "FeatureCollection",
          "features": route_features,
        },
        "stops": {
          "type": "FeatureCollection",
          "features": stop_features,
        },
      }))
    })
    .await
  }

  /// Stops within `radius` metres of a point, each with its published routes.
  // TODO(port): `db::raw!` with captures as a `filter` condition (PHP `whereRaw`) is queries.md section 3
  // (expr.rs:1423 to 1476), not verified.md, and so are the select tuple with `db::raw!(..).alias(..)` and
  // `ST_AsGeoJSON(..)` into `Option<Value>`. MySQL only, as in PHP: UNVERIFIED.
  pub async fn nearby_stops(&self, lat: f64, lng: f64, radius: f64) -> laravel::Result<Vec<Value>> {
    // Build the comparison point through the same GeoJSON path the stops were
    // stored with (ST_GeomFromGeoJSON => SRID 4326, [lng, lat] axis order). Using
    // ST_GeomFromText here would produce SRID 0 and mismatch the column's SRID 4326,
    // causing ST_Distance_Sphere to error out on every request.
    let point_json = php::json_encode(
      &json!({ "type": "Point", "coordinates": [php::num(lng), php::num(lat)] }),
      php::JsonFlags::NONE,
    );

    // Bounding-box prefilter, so the exact distance check only runs on
    // nearby rows: 1° lat ≈ 111km, lng scaled by cos(lat).
    //
    // The box is a GeoJSON polygon tested with MBRContains, not a pair of
    // ST_X/ST_Y ranges. On a geographic SRS MySQL returns latitude from
    // ST_X and longitude from ST_Y, so the old ranges compared longitude
    // with a latitude band and matched nothing. MBRContains has no axis to
    // get wrong and is what the spatial index on stops.geometry serves.
    let lat_delta = radius / 111000.0;
    // PHP `deg2rad` is `(deg / 180.0) * M_PI`. `to_radians` multiplies by `PI / 180.0`, which can differ in the
    // last bit.
    let lng_delta = radius / f64::max(111000.0 * ((lat / 180.0) * std::f64::consts::PI).cos(), 20000.0);
    let min_lat = lat - lat_delta;
    let max_lat = lat + lat_delta;
    let min_lng = lng - lng_delta;
    let max_lng = lng + lng_delta;
    let box_json = php::json_encode(
      &json!({ "type": "Polygon", "coordinates": [[
        [php::num(min_lng), php::num(min_lat)],
        [php::num(max_lng), php::num(min_lat)],
        [php::num(max_lng), php::num(max_lat)],
        [php::num(min_lng), php::num(max_lat)],
        [php::num(min_lng), php::num(min_lat)],
      ]] }),
      php::JsonFlags::NONE,
    );

    // PORT NOTE: PDO bound the float radius as its text, which has 14 significant digits (Connection.php:756).
    let radius_bound = php::db_float(radius);

    let stops = db::table("stops")
      .select(("id", "name_ar", "city_id", db::raw!("ST_AsGeoJSON(geometry)").alias("geojson")))
      .filter(db::raw!("MBRContains(ST_GeomFromGeoJSON({box_json}), geometry)"))
      .filter(db::raw!(
        "ST_Distance_Sphere(geometry, ST_GeomFromGeoJSON({point_json})) <= {radius_bound}"
      ))
      .get::<NearbyStopRow>()
      .await?;

    // Batch load routes for all nearby stops: one query instead of one per stop
    let stop_ids: Vec<&str> = stops.iter().map(|s| s.id.as_str()).collect();
    let mut routes_by_stop: IndexMap<String, Vec<(String, String)>> = IndexMap::new();
    for (stop_id, id, name_ar) in db::table("route_stop")
      .join("routes", col("route_stop.route_id").eq(col("routes.id")))
      .filter(col("route_stop.stop_id").is_in(stop_ids))
      .filter(col("routes.status").eq("published"))
      .select(["route_stop.stop_id", "routes.id", "routes.name_ar"])
      .get::<(String, String, String)>()
      .await?
    {
      routes_by_stop.entry(stop_id).or_default().push((id, name_ar));
    }

    Ok(
      stops
        .iter()
        .map(|s| {
          // PORT NOTE: the value comes decoded (queries.md section 7). PHP decoded the text to floats and printed
          // 36.0 as `36`, which `whole_floats_as_integers` does here, as transit_presenter.rs does for a geometry.
          let coordinates = s
            .geojson
            .as_ref()
            .and_then(|geojson| geojson.get("coordinates"))
            .cloned()
            .unwrap_or(Value::Null);
          let routes: Vec<Value> = routes_by_stop
            .get(&s.id)
            .map(|routes| {
              routes
                .iter()
                .map(|(id, name_ar)| {
                  json!({
                    "id": id,
                    "name_ar": name_ar,
                  })
                })
                .collect()
            })
            .unwrap_or_default();

          json!({
            "id": s.id,
            "nameAr": s.name_ar,
            "cityId": s.city_id,
            "coordinates": php::whole_floats_as_integers(coordinates),
            "routes": routes,
          })
        })
        .collect(),
    )
  }

  /// Published routes and served stops matching a query, optionally in one
  /// city's network.
  ///
  /// An empty query matches nothing. A stop's `coordinates` are its GeoJSON
  /// position, `[longitude, latitude]`.
  ///
  /// The value is `{routes: [{type: "route", id, nameAr, nameEn, cityId}], stops: [{type: "stop", id, nameAr,
  /// cityId, coordinates}]}`, where `nameEn` and `coordinates` can be null.
  pub async fn search(&self, query: &str, city_ids: Option<&[String]>) -> laravel::Result<Value> {
    if php::trim(query).is_empty() {
      return Ok(json!({ "routes": [], "stops": [] }));
    }

    // Plain indexed-table queries with a cap. This used to go through
    // Scout, whose default `collection` engine loads every route and every
    // stop (geometry included) into PHP and filters there, on each
    // keystroke, with no limit on what comes back. The columns matched are
    // the same ones the models expose to Scout, except that the Arabic
    // name is compared folded to folded (`*_fold`); ids, city ids and
    // English names keep the raw pattern.
    let raw = query;
    let like = format!("%{}%", raw.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
    let folded = arabic_search::fold(raw);
    let fold_like = format!(
      "%{}%",
      (if folded.is_empty() { raw } else { folded.as_str() })
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
    );
    // PHP `->when($cityIds, ..)`: null and an empty list add no filter.
    let city_ids = city_ids.filter(|city_ids| !city_ids.is_empty());

    // Public search sees what the public map sees: published routes, and
    // stops served by at least one. Hidden and withdrawn routes stay out.
    // TODO(port): each `like | like` filter below is PHP `where(fn ($q) => $q->where(..)->orWhere(..))`. The group is
    // correct only when the compiler puts a `Condition::Any` in parentheses beside the other filters
    // (db/builder/compile.rs:402 to 423). Read from the source only: CI must show the SQL.
    // PORT NOTE: PHP read `Route` and `Stop` models with a column list and only printed them, so both reads are
    // `db::table` row structs (DECISIONS.md, Database). Neither model has a scope that the table read would lose.
    let routes: Vec<Value> = db::table("routes")
      .filter(col("status").eq("published"))
      .filter(
        col("id").like(like.as_str())
          | col("name_ar_fold").like(fold_like.as_str())
          | col("name_en").like(like.as_str())
          | col("city_id").like(like.as_str()),
      )
      .filter(city_ids.map(|city_ids| col("city_id").is_in(city_ids)))
      .order_by("name_ar")
      .limit(Self::SEARCH_LIMIT)
      .select(["id", "name_ar", "name_en", "city_id"])
      .get::<RouteResultRow>()
      .await?
      .into_iter()
      .map(|route| {
        json!({
          "type": "route",
          "id": route.id,
          "nameAr": route.name_ar,
          "nameEn": route.name_en,
          "cityId": route.city_id,
        })
      })
      .collect();

    // TODO(port): `db::exists` with a join on the inner builder is queries.md section 3 (expr.rs:290), not
    // verified.md.
    let stop_results = db::table("stops")
      .filter(db::exists(
        db::table("route_stop")
          .join("routes", col("route_stop.route_id").eq(col("routes.id")))
          .filter(col("route_stop.stop_id").eq(col("stops.id")))
          .filter(col("routes.status").eq("published")),
      ))
      .filter(col("id").like(like.as_str()) | col("name_ar_fold").like(fold_like.as_str()) | col("city_id").like(like.as_str()))
      .filter(city_ids.map(|city_ids| col("city_id").is_in(city_ids)))
      .order_by("name_ar")
      .limit(Self::SEARCH_LIMIT)
      .select(["id", "name_ar", "city_id"])
      .get::<StopResultRow>()
      .await?;

    // Batch geometry lookups: one query for all matching stops
    // PORT NOTE: MySQL only, as in PHP. The value comes decoded, so the `json_decode` goes (queries.md section 7).
    // TODO(port): `ST_AsGeoJSON(..)` into `Option<Value>` in a row tuple is queries.md section 7. MySQL: UNVERIFIED.
    let geo_map: IndexMap<String, Option<Value>> = db::table("stops")
      .filter(col("id").is_in(stop_results.iter().map(|stop| stop.id.as_str())))
      .select(("id", db::raw!("ST_AsGeoJSON(geometry)").alias("geojson")))
      .get::<(String, Option<Value>)>()
      .await?
      .into_iter()
      .collect();

    let stops: Vec<Value> = stop_results
      .into_iter()
      .map(|stop| {
        let geo = geo_map.get(&stop.id);
        let coordinates = match geo {
          Some(geojson) => geojson
            .as_ref()
            .and_then(|geojson| geojson.get("coordinates"))
            .cloned()
            .unwrap_or(Value::Null),
          None => Value::Null,
        };

        json!({
          "type": "stop",
          "id": stop.id,
          "nameAr": stop.name_ar,
          "cityId": stop.city_id,
          "coordinates": php::whole_floats_as_integers(coordinates),
        })
      })
      .collect();

    Ok(json!({ "routes": routes, "stops": stops }))
  }
}

// PORT STATUS
//   source:     app/Services/Transit/TransitNetwork.php (259 lines)
//   confidence: medium
//   todos:      6
//   notes:      #[singleton] unit struct taken as Inject<TransitNetwork> (the form of published_routes.rs); all four methods are async: city_ids(&str) -> Result<Option<Vec<String>>>, map_data(&str, &[String]) -> Result<Value>, nearby_stops(f64, f64, f64) -> Result<Vec<Value>>, search(&str, Option<&[String]>) -> Result<Value>; SEARCH_LIMIT is an associated u64 const; every read but city_ids is db::table with row structs or tuples, also the two that PHP read through Route and Stop with a column list; map_data, nearby_stops and the geometry lookup of search are MySQL only (ST_AsGeoJSON, MBRContains, ST_Distance_Sphere), so on SQLite only city_ids and the empty-query branch of search run; not from verified.md: db::raw! as a filter with captures, db::raw!(..).alias(..) and col("routes.*") in a select tuple, db::exists and !db::exists, ST_AsGeoJSON into Option<Value>, the parentheses of an OR group (exists | !exists, like | like) beside other filters (compile.rs:402), is_in over an iterator of &str and over &[String] on col(), cache::remember capturing id and city_ids; geojson comes decoded and coordinates pass php::whole_floats_as_integers; the two GeoJSON texts bound to ST_GeomFromGeoJSON are php::json_encode of php::num floats (a probe of PHP 8.4 in sz-php-cli prints json_encode(36.0) as 36); the radius is bound as php::db_float(radius), the 14 digits that PDO sent; a NULL geojson cannot happen (NOT NULL columns) and would print null where PHP failed with a TypeError
//   review:     5 fixed, 1 rejected
