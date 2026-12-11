//! The published lines of a city, as the share cards draw them: each route's
//! colour and its path as [lat, lon] pairs, thinned to what a 300px drawing
//! can show.
//!
//! A card's address is a hash of its model, so the model is built on every
//! page view of a city or route; the geometry is cached for a few minutes so
//! that costs one query per city, not one per view.

use std::f64::consts::PI;

use laravel::cache;
use laravel::db::{self, Driver, col};
use laravel::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::models::route::Route;
use crate::support::php;

/// Points kept per line: plenty for a 300px drawing, and keeps the model small.
const MAX_POINTS: usize = 48;

const TTL: i64 = 600;

/// One line of `for_city`: the PHP shape `array{id: string, colour: string, points: list<array{0: float, 1: float}>}`.
/// A point is `[lat, lon]`.
#[derive(Debug, Clone, Serialize)]
pub struct Line {
  pub id: String,
  pub colour: String,
  pub points: Vec<[f64; 2]>,
}

/// One cached line: the PHP shape `array{id: string, colour_index: int, points: list<array{0: float, 1: float}>}`.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedLine {
  id: String,
  colour_index: i64,
  points: Vec<[f64; 2]>,
}

/// One row of the query in `for_city`, with the columns of its select list.
#[derive(Debug, db::FromRow)]
struct GeometryRow {
  id: String,
  color_index: i64,
  // PORT NOTE: MySQL types `ST_AsGeoJSON(..)` as JSON, which a `String` does not decode (queries.md section 7). A
  // `Value` decodes a JSON column and a text column alike (db/neutral/row.rs:494, sqlx-mysql types/json.rs:18). The
  // value comes decoded, as in `Route::stop_points`, so `points` drops its `json_decode`.
  geojson: Option<Value>,
}

/// `palette` is the colours the map draws routes in, by colour index.
///
/// PORT NOTE: PHP took the `list<string>` of `Facts::transit()['route_palette']`. A caller maps that JSON list to
/// `Vec<String>` with `php::value_to_string`.
pub async fn for_city(city_id: &str, palette: &[String]) -> laravel::Result<Vec<Line>> {
  if !spatial()? {
    return Ok(vec![]);
  }

  let rows: Vec<CachedLine> = cache::remember(&format!("og:transit-lines:{city_id}"), TTL.seconds(), async || {
    // TODO(port): one `db::raw!` select item with three columns and an alias, read into a `db::FromRow` struct, is
    // the form of `Route::stop_points` (queries.md section 2), not verified.md. `ST_AsGeoJSON` into
    // `Option<serde_json::Value>` on MySQL is UNVERIFIED (queries.md section 7).
    let rows = db::table("routes")
      .join("route_geometries", col("route_geometries.route_id").eq(col("routes.id")))
      .filter(col("routes.city_id").eq(city_id))
      .filter(col("routes.status").eq("published"))
      .order_by("routes.id")
      .select([db::raw!(
        "routes.id, routes.color_index, ST_AsGeoJSON(route_geometries.geometry) as geojson"
      )])
      .get::<GeometryRow>()
      .await?;

    let lines: Vec<CachedLine> = rows
      .into_iter()
      .map(|row| CachedLine {
        id: row.id,
        colour_index: row.color_index,
        points: points(row.geojson.as_ref()),
      })
      .filter(|line| line.points.len() >= 2)
      .collect();

    Ok(lines)
  })
  .await?;

  Ok(
    rows
      .into_iter()
      .map(|line| Line {
        id: line.id,
        colour: palette
          .get(line.colour_index.unsigned_abs() as usize % palette.len().max(1))
          .cloned()
          .unwrap_or_else(|| "#3443A3".to_owned()),
        points: line.points,
      })
      .collect(),
  )
}

/// A route's stops in travel order, as [lat, lon] pairs.
pub async fn stops(route: &Route) -> laravel::Result<Vec<[f64; 2]>> {
  if !spatial()? {
    return Ok(vec![]);
  }

  cache::remember(&format!("og:transit-stops:{}", route.id), TTL.seconds(), async || {
    // PORT NOTE: `geojson` comes decoded (`Route::stop_points`), so the `json_decode` goes.
    let stops: Vec<[f64; 2]> = route
      .stop_points()
      .await?
      .iter()
      .filter_map(|stop| {
        let coordinates = stop.geojson.as_ref().and_then(|point| point.get("coordinates"));

        coordinates
          .and_then(Value::as_array)
          .filter(|coordinates| coordinates.len() >= 2)
          .map(|coordinates| {
            [
              php::round(php::value_to_float(&coordinates[1]), 5),
              php::round(php::value_to_float(&coordinates[0]), 5),
            ]
          })
      })
      .collect();

    Ok(stops)
  })
  .await
}

/// Length of a path in kilometres (haversine).
pub fn kilometres(points: &[[f64; 2]]) -> f64 {
  let mut total = 0.0;
  for i in 1..points.len() {
    let [lat1, lon1] = points[i - 1];
    let [lat2, lon2] = points[i];
    let d_lat = deg2rad(lat2 - lat1);
    let d_lon = deg2rad(lon2 - lon1);
    let a = (d_lat / 2.0).sin().powi(2) + deg2rad(lat1).cos() * deg2rad(lat2).cos() * (d_lon / 2.0).sin().powi(2);
    total += 6371.0 * 2.0 * a.sqrt().atan2((1.0 - a).sqrt());
  }

  total
}

/// Geometry is read with MySQL's spatial functions. Without them (the
/// SQLite test database) a card draws its section icon instead.
///
/// PORT NOTE: a `laravel::Result`, because `db::default_connection()` is one (queries.md, the driver check). That
/// call compiled in `support/search_fold.rs`, and the framework test `database_query_builder.rs:1496` checks
/// `db::default_connection()?.driver() == Driver::Sqlite` the same way.
fn spatial() -> laravel::Result<bool> {
  Ok(db::default_connection()?.driver() != Driver::Sqlite)
}

fn points(geojson: Option<&Value>) -> Vec<[f64; 2]> {
  let geometry = geojson.unwrap_or(&Value::Null);
  // PORT NOTE: PHP threw a TypeError for a MultiLineString whose coordinates are not a list of lists. Here such an
  // item adds no point. MySQL always writes the lists.
  let coordinates: Vec<&Value> = match geometry.get("type").and_then(Value::as_str) {
    Some("LineString") => geometry["coordinates"].as_array().map(|pairs| pairs.iter().collect()).unwrap_or_default(),
    Some("MultiLineString") => geometry["coordinates"]
      .as_array()
      .into_iter()
      .flatten()
      .filter_map(Value::as_array)
      .flatten()
      .collect(),
    _ => vec![],
  };

  let mut points: Vec<[f64; 2]> = Vec::new();
  for pair in coordinates {
    if let Some(pair) = pair.as_array()
      && pair.len() >= 2
    {
      points.push([php::round(php::value_to_float(&pair[1]), 5), php::round(php::value_to_float(&pair[0]), 5)]);
    }
  }

  let count = points.len();
  if count <= MAX_POINTS {
    return points;
  }

  // Evenly spaced, always keeping both ends.
  let mut kept: Vec<[f64; 2]> = Vec::new();
  for i in 0..MAX_POINTS {
    kept.push(points[php::round((i * (count - 1)) as f64 / (MAX_POINTS - 1) as f64, 0) as usize]);
  }

  kept
}

// PORT NOTE: no PHP source. PHP `deg2rad` is `(deg / 180) * M_PI`. `f64::to_radians` multiplies by `PI / 180` and can
// differ in the last bit, which can move the rounded kilometres of a route card, as in transit_kml_import_service.rs.
fn deg2rad(degrees: f64) -> f64 {
  (degrees / 180.0) * PI
}

// PORT STATUS
//   source:     app/Support/Seo/Og/TransitLines.php (134 lines)
//   confidence: medium
//   todos:      1
//   notes:      module of free functions; for_city and stops are async and return laravel::Result, spatial() too (db::default_connection()?.driver() != Driver::Sqlite: default_connection compiled in search_fold.rs, the same line is framework test database_query_builder.rs:1496); for_city takes palette: &[String], so TransitRoutePreview and TransitCityPreview (wave 8) map facts::transit()?["route_palette"] to Vec<String>; a point is [f64; 2] as [lat, lon]; the cached values are Vec<CachedLine> and Vec<[f64; 2]> (Serialize + Deserialize, no dates); the remember closures use ? and end in Ok(..), the form of abroad_directory.rs that compiled in wave 2, and borrow city_id and route, which remember awaits inline; the line query keeps the PHP selectRaw text as one db::raw! item, the form of Route::stop_points (not verified.md, TODO on for_city; stops() has no query of its own, its TODOs are on Route::stop_points); geojson is Option<serde_json::Value>, decoded, so no json_decode (MySQL only, SQLite returns early); deg2rad is a private helper with the PHP formula, not to_radians
//   review:     1 fixed, 4 rejected
