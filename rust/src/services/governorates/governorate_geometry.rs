//! Reads the site's shipped OCHA COD-AB admin-1 GeoJSON
//! (`public/assets/population/syr_admin1_opt.geojson`) to:
//!  - classify coordinates (border crossings, Mishwar places) into one of the 14 governorates,
//!  - expose each governorate's area in km²,
//!  - project simplified SVG paths for a server-rendered Syria map with real links.
//!
//! PORT NOTE: the PHP class has no constructor and only static properties, so it is a module of free functions
//! (DECISIONS, structure). `$geometry->svgMap()` and `app(GovernorateGeometry::class)->..` are
//! `governorate_geometry::svg_map()`.
//!
//! PORT NOTE: every function that reads the features returns `laravel::Result`, because the `facts` readers do (PHP
//! threw there). The first call must be inside the application: `features` reads `laravel::config()`.
//!
//! PORT NOTE: the PHP array shapes of the docblocks are structs. A float that reaches JSON goes through
//! `eloquent::float`, which is `php::num`: a whole float prints as an integer, as PHP `json_encode` printed it.

use std::cmp::Ordering;
use std::collections::HashMap;
use std::sync::OnceLock;

use serde::Serialize;
use serde_json::Value;

use crate::support::eloquent;
use crate::support::facts;
use crate::support::php;

const GEOJSON_RELATIVE_PATH: &str = "assets/population/syr_admin1_opt.geojson";

// PORT NOTE: PHP rebuilt these three memos each request under FPM. Rust keeps them for the process and for every test
// of a binary, so a changed GeoJSON file is seen only after a restart.
static FEATURES: OnceLock<Vec<Feature>> = OnceLock::new();

static SVG_MAP: OnceLock<SvgMap> = OnceLock::new();

static PROJECTION: OnceLock<Projection> = OnceLock::new();

/// A GeoJSON ring: `[lon, lat]` positions.
type Ring = Vec<[f64; 2]>;

/// A GeoJSON polygon: the outer ring, then its holes.
type Polygon = Vec<Ring>;

/// PHP `array{id: string, pcode: string, area_sqkm: ?float, center_lat: float, center_lon: float, polygons: ..}`.
///
/// PORT NOTE: PHP kept the decoded coordinate arrays. They are parsed to `f64` here once, in `features`. This
/// assumes each position is a JSON list of at least two numbers, as in the shipped file, and then every value the
/// code reads is the same. A malformed ring or position (a scalar, an object, a list of one) reads as an empty list
/// or as 0.0 here, where PHP raised a warning or a `TypeError` that Laravel turned into an exception.
#[derive(Clone, Debug)]
struct Feature {
  id: String,
  // PORT NOTE: PHP keeps the pcode of each feature and no method reads it.
  #[allow(dead_code)]
  pcode: String,
  area_sqkm: Option<f64>,
  center_lat: f64,
  center_lon: f64,
  polygons: Vec<Polygon>,
}

/// PHP `array{viewBox: string, width: int, height: int, shapes: list<..>}` of `svgMap()`.
#[derive(Clone, Debug, Serialize)]
pub struct SvgMap {
  #[serde(rename = "viewBox")]
  pub view_box: String,
  pub width: i64,
  pub height: i64,
  pub shapes: Vec<Shape>,
}

/// PHP `array{id: string, name_ar: string, path: string, label_x: float, label_y: float}`.
#[derive(Clone, Debug, Serialize)]
pub struct Shape {
  pub id: String,
  pub name_ar: String,
  pub path: String,
  #[serde(serialize_with = "eloquent::float")]
  pub label_x: f64,
  #[serde(serialize_with = "eloquent::float")]
  pub label_y: f64,
}

/// PHP `array{viewBox: string, fullViewBox: string, width: int, height: int, shapes: list<..>, pin: array{x, y}}` of
/// `locatorForPlace()`.
#[derive(Clone, Debug, Serialize)]
pub struct Locator {
  #[serde(rename = "viewBox")]
  pub view_box: String,
  #[serde(rename = "fullViewBox")]
  pub full_view_box: String,
  pub width: i64,
  pub height: i64,
  pub shapes: Vec<Shape>,
  pub pin: Point,
}

/// PHP `array{0: float, 1: float}`: one `[lng, lat]` corner of `latLngBounds()`. A tuple struct prints as a JSON list.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct LngLat(
  #[serde(serialize_with = "eloquent::float")] pub f64,
  #[serde(serialize_with = "eloquent::float")] pub f64,
);

/// PHP `array{x: float, y: float}`: a point in `svgMap()` coordinates.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct Point {
  #[serde(serialize_with = "eloquent::float")]
  pub x: f64,
  #[serde(serialize_with = "eloquent::float")]
  pub y: f64,
}

/// PHP `array{viewBox: string, x0: float, y0: float, w: float, h: float, rawMinX: float, rawMaxX: float, rawMinY: float,
/// rawMaxY: float}` of `zoomedBounds()`.
#[derive(Clone, Debug)]
struct ZoomedBounds {
  view_box: String,
  x0: f64,
  y0: f64,
  w: f64,
  h: f64,
  raw_min_x: f64,
  raw_max_x: f64,
  raw_min_y: f64,
  raw_max_y: f64,
}

/// PHP `array{minLon: float, maxLon: float, minLat: float, maxLat: float, cosLat: float, pad: float, width: int,
/// height: int, scale: float}` of `projection()`.
#[derive(Clone, Copy, Debug)]
struct Projection {
  min_lon: f64,
  // PORT NOTE: PHP keeps `maxLon` and `minLat` in the projection and no method reads them.
  #[allow(dead_code)]
  max_lon: f64,
  #[allow(dead_code)]
  min_lat: f64,
  max_lat: f64,
  cos_lat: f64,
  pad: f64,
  width: i64,
  height: i64,
  scale: f64,
}

/// Resolve a (lat, lng) coordinate to a governorate id from `facts::governorates()`.
/// Falls back to the nearest polygon vertex within `nearest_max_degrees` (~5.5 km at 0.05°)
/// so border crossings and coastal ports right on the perimeter still match accurately.
///
/// PORT NOTE: PHP has the default `$nearestMaxDegrees = 0.05`. Every PHP caller uses it, so every Rust caller passes
/// 0.05.
pub fn governorate_id_for_point(lat: f64, lng: f64, nearest_max_degrees: f64) -> laravel::Result<Option<String>> {
  let features = features()?;

  for feature in features {
    if point_in_multi_polygon(lng, lat, &feature.polygons) {
      return Ok(Some(feature.id.clone()));
    }
  }

  if nearest_max_degrees <= 0.0 {
    return Ok(None);
  }

  let mut best_id: Option<&str> = None;
  let mut best_dist_sq = nearest_max_degrees * nearest_max_degrees;

  for feature in features {
    for polygon in &feature.polygons {
      let outer = polygon.first().map(Vec::as_slice).unwrap_or_default();
      for pt in outer {
        let dx = pt[0] - lng;
        let dy = pt[1] - lat;
        let d_sq = dx * dx + dy * dy;
        if d_sq < best_dist_sq {
          best_dist_sq = d_sq;
          best_id = Some(feature.id.as_str());
        }
      }
    }
  }

  Ok(best_id.map(str::to_owned))
}

/// Area in km² from the OCHA COD-AB GeoJSON feature properties, rounded to the nearest integer.
pub fn area_sq_km(governorate_id: &str) -> laravel::Result<Option<i64>> {
  for feature in features()? {
    if feature.id == governorate_id
      && let Some(area_sqkm) = feature.area_sqkm
    {
      return Ok(Some(php::round(area_sqkm, 0) as i64));
    }
  }

  Ok(None)
}

/// Lat/lng bounding box `[[minLng, minLat], [maxLng, maxLat]]` for one governorate,
/// suitable for MapLibre `fitBounds`, or None when the governorate is unknown.
///
/// PORT NOTE: each corner is a `LngLat`, which prints a whole float as `35`, as PHP `json_encode` did, so a caller
/// can put the box in an Inertia prop as it is.
pub fn lat_lng_bounds(governorate_id: &str) -> laravel::Result<Option<[LngLat; 2]>> {
  for feature in features()? {
    if feature.id != governorate_id {
      continue;
    }

    let mut min_lon = f64::INFINITY;
    let mut max_lon = f64::NEG_INFINITY;
    let mut min_lat = f64::INFINITY;
    let mut max_lat = f64::NEG_INFINITY;

    for polygon in &feature.polygons {
      for ring in polygon {
        for pt in ring {
          if pt[0] < min_lon {
            min_lon = pt[0];
          }
          if pt[0] > max_lon {
            max_lon = pt[0];
          }
          if pt[1] < min_lat {
            min_lat = pt[1];
          }
          if pt[1] > max_lat {
            max_lat = pt[1];
          }
        }
      }
    }

    if min_lon == f64::INFINITY {
      return Ok(None);
    }

    return Ok(Some([
      LngLat(php::round(min_lon, 6), php::round(min_lat, 6)),
      LngLat(php::round(max_lon, 6), php::round(max_lat, 6)),
    ]));
  }

  Ok(None)
}

/// Server-rendered locator map payload for a Mishwar place, zoomed to the
/// place's governorate (with padding and a minimum span for small governorates
/// like Damascus or Quneitra so surrounding governorates stay visible).
pub fn locator_for_place(lat: f64, lng: f64, governorate_id: Option<&str>) -> laravel::Result<Option<Locator>> {
  let svg_map = svg_map()?;
  let pin = project_point(lat, lng)?;

  let pin = match pin {
    Some(pin) if !svg_map.shapes.is_empty() => pin,
    _ => return Ok(None),
  };

  let zoom = zoomed_bounds(governorate_id, &pin)?;
  let view_box = zoom.as_ref().map_or(&svg_map.view_box, |zoom| &zoom.view_box).clone();
  let proj = projection()?;

  let mut shapes = svg_map.shapes.clone();
  if let Some(zoom) = &zoom
    && let Some(proj) = &proj
    && zoom.w < 160.0
  {
    // PORT NOTE: PHP `max(0.2, min(1.1, $w / 150.0))`. `clamp` is equal for a finite value.
    let min_dist = (zoom.w / 150.0).clamp(0.2, 1.1);
    shapes = build_shapes(proj, min_dist)?;
  }

  if let Some(zoom) = &zoom
    && let Some(proj) = &proj
    && governorate_id == Some("damascus")
  {
    let rural_anchor = place_rural_damascus_label(zoom, &pin, proj)?;
    if let Some(rural_anchor) = rural_anchor {
      for shape in &mut shapes {
        if shape.id == "rural-damascus" {
          shape.label_x = rural_anchor.x;
          shape.label_y = rural_anchor.y;
        }
      }
    }
  }

  // PORT NOTE: PHP mapped each shape to the same five keys. `Shape` has only those keys, so the shapes go as they are.
  Ok(Some(Locator {
    view_box,
    full_view_box: svg_map.view_box.clone(),
    width: svg_map.width,
    height: svg_map.height,
    shapes,
    pin,
  }))
}

/// Compute a zoomed 4:3 SVG viewBox centered on the governorate (plus the pin)
/// in `svg_map()` coordinates, using an adaptive minimum span so tiny governorates
/// like Damascus zoom in while keeping neighbouring context.
fn zoomed_bounds(governorate_id: Option<&str>, pin: &Point) -> laravel::Result<Option<ZoomedBounds>> {
  let Some(governorate_id) = governorate_id else {
    return Ok(None);
  };

  let Some(proj) = projection()? else {
    return Ok(None);
  };

  let target_feature = features()?.iter().find(|feature| feature.id == governorate_id);
  let Some(target_feature) = target_feature else {
    return Ok(None);
  };

  let mut min_x = pin.x;
  let mut max_x = pin.x;
  let mut min_y = pin.y;
  let mut max_y = pin.y;

  for polygon in &target_feature.polygons {
    for ring in polygon {
      for pt in ring {
        let x = proj.pad + (pt[0] - proj.min_lon) * proj.cos_lat * proj.scale;
        let y = proj.pad + (proj.max_lat - pt[1]) * proj.scale;
        if x < min_x {
          min_x = x;
        }
        if x > max_x {
          max_x = x;
        }
        if y < min_y {
          min_y = y;
        }
        if y > max_y {
          max_y = y;
        }
      }
    }
  }

  let raw_w = max_x - min_x;
  let raw_h = max_y - min_y;
  let max_dim = f64::max(raw_w, raw_h);

  let pad_x = f64::max(f64::min(14.0, max_dim * 0.45), raw_w * 0.22);
  let pad_y = f64::max(f64::min(12.0, max_dim * 0.40), raw_h * 0.22);

  let aspect = 4.0 / 3.0;
  // PORT NOTE: PHP `max(28.0, min(96.0, $maxDim * 2.5))`. `clamp` is equal for a finite value.
  let min_w = (max_dim * 2.5).clamp(28.0, 96.0);
  let min_h = min_w / aspect;
  let mut w = f64::max(raw_w + 2.0 * pad_x, min_w);
  let mut h = f64::max(raw_h + 2.0 * pad_y, min_h);

  if (w / h) < aspect {
    w = h * aspect;
  } else {
    h = w / aspect;
  }

  let cx = (min_x + max_x) / 2.0;
  let cy = (min_y + max_y) / 2.0;
  let x0 = php::round(cx - w / 2.0, 1);
  let y0 = php::round(cy - h / 2.0, 1);
  let w_rounded = php::round(w, 1);
  let h_rounded = php::round(h, 1);

  // PORT NOTE: `round` keeps the sign of a zero (`-0.04` gives `-0.0`). PHP `sprintf('%.1f', -0.0)` prints `0.0` and
  // Rust `{:.1}` prints `-0.0`, so the text drops that sign. `x0` and `y0` keep it, as in PHP.
  let unsigned_zero = |v: f64| if v == 0.0 { 0.0 } else { v };

  Ok(Some(ZoomedBounds {
    view_box: format!(
      "{:.1} {:.1} {:.1} {:.1}",
      unsigned_zero(x0),
      unsigned_zero(y0),
      unsigned_zero(w_rounded),
      unsigned_zero(h_rounded)
    ),
    x0,
    y0,
    w: w_rounded,
    h: h_rounded,
    raw_min_x: min_x,
    raw_max_x: max_x,
    raw_min_y: min_y,
    raw_max_y: max_y,
  }))
}

/// Find an in-view label anchor for Rural Damascus when zoomed on Damascus city,
/// staying inside Rural Damascus, outside Damascus, away from the pin, and clear
/// of the top-end inset and viewBox edges.
fn place_rural_damascus_label(zoom: &ZoomedBounds, pin: &Point, proj: &Projection) -> laravel::Result<Option<Point>> {
  let mut rural = None;
  let mut damascus = None;
  for feature in features()? {
    if feature.id == "rural-damascus" {
      rural = Some(feature);
    } else if feature.id == "damascus" {
      damascus = Some(feature);
    }
  }
  let Some(rural) = rural else {
    return Ok(None);
  };

  let vx = zoom.x0;
  let vy = zoom.y0;
  let vw = zoom.w;
  let vh = zoom.h;
  let unit_scale = vw / 300.0;
  // "ريف دمشق" is 8 chars; match Show.tsx labelHalfSize() clearance.
  let hw = 23.0 * unit_scale;
  let hh = 7.6 * unit_scale;
  let pin_clear = 14.0 * unit_scale;
  let inset_max_x = vx + vw * 0.28;
  let inset_max_y = vy + vh * 0.34;

  let mut best = None;
  let mut best_score = f64::NEG_INFINITY;

  for gx in 1_i32..=9 {
    let cx = vx + (vw * f64::from(gx)) / 10.0;
    if cx - hw < vx + vw * 0.04 || cx + hw > vx + vw * 0.96 {
      continue;
    }
    for gy in 1_i32..=9 {
      let cy = vy + (vh * f64::from(gy)) / 10.0;
      if cy - hh < vy + vh * 0.06 || cy + hh > vy + vh * 0.94 {
        continue;
      }
      if cx - hw < inset_max_x && cy - hh < inset_max_y {
        continue;
      }
      let near_x = f64::max(cx - hw, f64::min(pin.x, cx + hw));
      let near_y = f64::max(cy - hh, f64::min(pin.y, cy + hh));
      let pin_dist = (pin.x - near_x).hypot(pin.y - near_y);
      if pin_dist < pin_clear {
        continue;
      }

      let lon = proj.min_lon + (cx - proj.pad) / (proj.cos_lat * proj.scale);
      let lat = proj.max_lat - (cy - proj.pad) / proj.scale;

      if !point_in_multi_polygon(lon, lat, &rural.polygons) {
        continue;
      }
      if let Some(damascus) = damascus
        && point_in_multi_polygon(lon, lat, &damascus.polygons)
      {
        continue;
      }

      // Distance outside Damascus's bounding box so the label sits clearly in Rural Damascus.
      let dx_dam = f64::max(f64::max(zoom.raw_min_x - cx, 0.0), cx - zoom.raw_max_x);
      let dy_dam = f64::max(f64::max(zoom.raw_min_y - cy, 0.0), cy - zoom.raw_max_y);
      let dam_dist = dx_dam.hypot(dy_dam);
      if dam_dist < 1.2 * unit_scale * 10.0 {
        continue;
      }

      // Prefer east/south/north clear area away from the pin.
      let score = pin_dist + dam_dist * 0.5;
      if score > best_score {
        best_score = score;
        best = Some(Point {
          x: php::round(cx, 1),
          y: php::round(cy, 1),
        });
      }
    }
  }

  Ok(best)
}

/// Project a (lat, lng) coordinate into the same SVG coordinate space used by `svg_map()`.
/// Returns None when geometry is unavailable or the point falls outside Syria's SVG bounds.
pub fn project_point(lat: f64, lng: f64) -> laravel::Result<Option<Point>> {
  let Some(proj) = projection()? else {
    return Ok(None);
  };

  let x = proj.pad + (lng - proj.min_lon) * proj.cos_lat * proj.scale;
  let y = proj.pad + (proj.max_lat - lat) * proj.scale;

  if x < 0.0 || x > proj.width as f64 || y < 0.0 || y > proj.height as f64 {
    return Ok(None);
  }

  Ok(Some(Point {
    x: php::round(x, 1),
    y: php::round(y, 1),
  }))
}

/// Server-rendered SVG Syria map geometry: one `<path d="...">` + label anchor per governorate
/// projected into a shared viewBox so the hub renders a crisp interactive map without client JS.
pub fn svg_map() -> laravel::Result<&'static SvgMap> {
  if let Some(svg_map) = SVG_MAP.get() {
    return Ok(svg_map);
  }

  let features = features()?;
  let proj = match projection()? {
    Some(proj) if !features.is_empty() => proj,
    _ => {
      return Ok(SVG_MAP.get_or_init(|| SvgMap {
        view_box: "0 0 600 520".to_owned(),
        width: 600,
        height: 520,
        shapes: Vec::new(),
      }));
    }
  };

  let width = proj.width;
  let height = proj.height;

  let svg_map = SvgMap {
    view_box: format!("0 0 {width} {height}"),
    width,
    height,
    shapes: build_shapes(&proj, 1.1)?,
  };

  Ok(SVG_MAP.get_or_init(|| svg_map))
}

/// Project and simplify all governorate polygons into SVG shape descriptors.
fn build_shapes(proj: &Projection, min_dist: f64) -> laravel::Result<Vec<Shape>> {
  let features = features()?;
  if features.is_empty() {
    return Ok(Vec::new());
  }

  let precision = if min_dist < 0.5 { 2 } else { 1 };
  let project = |lon: f64, lat: f64| -> [f64; 2] {
    let x = proj.pad + (lon - proj.min_lon) * proj.cos_lat * proj.scale;
    let y = proj.pad + (proj.max_lat - lat) * proj.scale;

    [php::round(x, precision), php::round(y, precision)]
  };

  // Keep Damascus on top of Rif Dimashq so its smaller polygon stays clickable.
  // PORT NOTE: PHP returned 1 for two damascus features, which is not a total order, and `sort_by` can panic on one.
  // Two damascus features compare equal here and keep the file order. The shipped file has one, so the order is
  // PHP's. `total_cmp` puts an area of -0.0 before 0.0 where PHP `<=>` called them equal; every area in the shipped
  // file is positive.
  let mut features: Vec<&Feature> = features.iter().collect();
  features.sort_by(|a, b| {
    if a.id == "damascus" {
      return if b.id == "damascus" { Ordering::Equal } else { Ordering::Greater };
    }
    if b.id == "damascus" {
      return Ordering::Less;
    }

    b.area_sqkm.unwrap_or(0.0).total_cmp(&a.area_sqkm.unwrap_or(0.0))
  });

  let mut shapes = Vec::new();
  for feature in features {
    let Some(gov) = facts::governorate(&feature.id)? else {
      continue;
    };

    let mut path_parts: Vec<String> = Vec::new();
    for polygon in &feature.polygons {
      for ring in polygon {
        let projected: Vec<[f64; 2]> = ring.iter().map(|pt| project(pt[0], pt[1])).collect();
        let simplified = simplify_points(&projected, min_dist);
        if simplified.len() < 3 {
          continue;
        }
        // PORT NOTE: PHP joined each float as `(string) $float`, which is `php::float_str`.
        let first = simplified[0];
        let mut segment = format!("M{} {}", php::float_str(first[0]), php::float_str(first[1]));
        for point in simplified.iter().skip(1) {
          segment.push_str(&format!("L{} {}", php::float_str(point[0]), php::float_str(point[1])));
        }
        path_parts.push(format!("{segment}Z"));
      }
    }

    if path_parts.is_empty() {
      continue;
    }

    let [mut lx, mut ly] = project(feature.center_lon, feature.center_lat);

    // Slight label nudges where Damascus sits inside Rif Dimashq.
    if feature.id == "rural-damascus" {
      lx = php::round(lx + 24.0, 1);
      ly = php::round(ly + 6.0, 1);
    }

    shapes.push(Shape {
      id: feature.id.clone(),
      name_ar: php::value_to_string(&gov["name_ar"]),
      path: path_parts.join(" "),
      label_x: lx,
      label_y: ly,
    });
  }

  Ok(shapes)
}

/// Shared equirectangular projection bounds and scale for `svg_map()` and `project_point()`.
fn projection() -> laravel::Result<Option<Projection>> {
  if let Some(projection) = PROJECTION.get() {
    return Ok(Some(*projection));
  }

  let features = features()?;
  if features.is_empty() {
    return Ok(None);
  }

  let mut min_lon = f64::INFINITY;
  let mut max_lon = f64::NEG_INFINITY;
  let mut min_lat = f64::INFINITY;
  let mut max_lat = f64::NEG_INFINITY;

  for feature in features {
    for polygon in &feature.polygons {
      for ring in polygon {
        for pt in ring {
          if pt[0] < min_lon {
            min_lon = pt[0];
          }
          if pt[0] > max_lon {
            max_lon = pt[0];
          }
          if pt[1] < min_lat {
            min_lat = pt[1];
          }
          if pt[1] > max_lat {
            max_lat = pt[1];
          }
        }
      }
    }
  }

  // Aspect-corrected equirectangular projection around Syria's midpoint (~35°N).
  // PORT NOTE: PHP `deg2rad($d)` is `($d / 180.0) * M_PI` (checked on PHP 8.4). `to_radians` multiplies by
  // `PI / 180.0`, which can differ in the last bit and move a rounded SVG coordinate.
  let cos_lat = (((min_lat + max_lat) / 2.0 / 180.0) * std::f64::consts::PI).cos();
  let pad = 16.0;
  let width: i64 = 600;
  let span_x = (max_lon - min_lon) * cos_lat;
  let span_y = max_lat - min_lat;
  let scale = (width as f64 - 2.0 * pad) / f64::max(span_x, 1e-6);
  let height = (span_y * scale + 2.0 * pad).ceil() as i64;

  let projection = Projection {
    min_lon,
    max_lon,
    min_lat,
    max_lat,
    cos_lat,
    pad,
    width,
    height,
    scale,
  };

  Ok(Some(*PROJECTION.get_or_init(|| projection)))
}

/// The governorates of the GeoJSON file, parsed once.
///
/// PERF(port): a blocking `std::fs::read_to_string` on the first call. The functions stay plain functions, as in PHP.
fn features() -> laravel::Result<&'static [Feature]> {
  if let Some(features) = FEATURES.get() {
    return Ok(features.as_slice());
  }

  let config = laravel::config();
  let path = config.app.public_path(GEOJSON_RELATIVE_PATH);
  if !path.is_file() {
    return Ok(FEATURES.get_or_init(Vec::new).as_slice());
  }

  let decoded = serde_json::from_str::<Value>(&std::fs::read_to_string(&path).unwrap_or_default()).ok();
  let Some(decoded_features) = decoded.as_ref().filter(|decoded| is_array(decoded)).map(|decoded| &decoded["features"]) else {
    return Ok(FEATURES.get_or_init(Vec::new).as_slice());
  };
  if !is_array(decoded_features) {
    return Ok(FEATURES.get_or_init(Vec::new).as_slice());
  }

  let mut pcode_to_id: HashMap<String, String> = HashMap::new();
  for gov in facts::governorates()? {
    pcode_to_id.insert(php::value_to_string(&gov["pcode"]), php::value_to_string(&gov["id"]));
  }

  let mut parsed = Vec::new();
  for feature in items(decoded_features) {
    let props = &feature["properties"];
    let geom = &feature["geometry"];
    let pcode = set(&props["ADM1_PCODE"])
      .or_else(|| set(&props["adm1_pcode"]))
      .map(php::value_to_string)
      .unwrap_or_default();
    let mut id = pcode_to_id.get(&pcode).cloned();
    if id.is_none() {
      let name = set(&props["province_name"])
        .or_else(|| set(&props["ADM1_AR"]))
        .map(php::value_to_string)
        .unwrap_or_default();
      let gov = facts::governorate_by_any_name(&name)?;
      id = gov.map(|gov| php::value_to_string(&gov["id"]));
    }
    let Some(id) = id else {
      continue;
    };
    if !is_array(&geom["coordinates"]) {
      continue;
    }

    let r#type = php::value_to_string(&geom["type"]);
    let polygons = match r#type.as_str() {
      "Polygon" => vec![polygon_of(&geom["coordinates"])],
      "MultiPolygon" => items(&geom["coordinates"]).into_iter().map(polygon_of).collect(),
      _ => continue,
    };

    let center_lat = match set(&props["center_lat"]) {
      Some(center_lat) => php::value_to_float(center_lat),
      None => facts::governorate(&id)?
        .and_then(|gov| set(&gov["lat"]))
        .map_or(35.0, php::value_to_float),
    };
    let center_lon = match set(&props["center_lon"]) {
      Some(center_lon) => php::value_to_float(center_lon),
      None => facts::governorate(&id)?
        .and_then(|gov| set(&gov["lng"]))
        .map_or(38.0, php::value_to_float),
    };

    parsed.push(Feature {
      id,
      pcode,
      area_sqkm: set(&props["area_sqkm"]).map(php::value_to_float),
      center_lat,
      center_lon,
      polygons,
    });
  }

  Ok(FEATURES.get_or_init(|| parsed).as_slice())
}

fn point_in_multi_polygon(lon: f64, lat: f64, polygons: &[Polygon]) -> bool {
  for polygon in polygons {
    let outer = polygon.first().map(Vec::as_slice).unwrap_or_default();
    if !point_in_ring(lon, lat, outer) {
      continue;
    }

    let in_hole = polygon.iter().skip(1).any(|hole| point_in_ring(lon, lat, hole));

    if !in_hole {
      return true;
    }
  }

  false
}

/// Ray-casting point-in-ring test.
fn point_in_ring(lon: f64, lat: f64, ring: &[[f64; 2]]) -> bool {
  let n = ring.len();
  if n < 3 {
    return false;
  }

  let mut inside = false;
  let mut j = n - 1;

  for (i, point) in ring.iter().enumerate() {
    let xi = point[0];
    let yi = point[1];
    let xj = ring[j][0];
    let yj = ring[j][1];

    // PHP `($yj - $yi) ?: 1e-15`: a zero float is falsy.
    let dy = if yj - yi != 0.0 { yj - yi } else { 1e-15 };
    let intersects = ((yi > lat) != (yj > lat)) && (lon < (xj - xi) * (lat - yi) / dy + xi);

    if intersects {
      inside = !inside;
    }

    j = i;
  }

  inside
}

/// Radial-distance vertex decimation in SVG pixel space so the SSR map stays compact.
fn simplify_points(points: &[[f64; 2]], min_dist: f64) -> Vec<[f64; 2]> {
  let count = points.len();
  if count <= 4 {
    return points.to_vec();
  }

  let min_dist_sq = min_dist * min_dist;
  let mut out = vec![points[0]];
  let mut last = points[0];

  for point in &points[1..count - 1] {
    let dx = point[0] - last[0];
    let dy = point[1] - last[1];
    if (dx * dx + dy * dy) >= min_dist_sq {
      out.push(*point);
      last = *point;
    }
  }

  out
}

// ***** PHP array idioms over the decoded GeoJSON (no PHP source) *****

/// PHP `is_array` for a decoded JSON value: a list or a map.
fn is_array(value: &Value) -> bool {
  value.is_array() || value.is_object()
}

/// PHP `isset($a['k'])` and the left side of `??`: the value when it is present and not null.
fn set(value: &Value) -> Option<&Value> {
  Some(value).filter(|value| !value.is_null())
}

/// What a PHP `foreach` visits: the items of a list, or the values of a map.
fn items(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

/// A decoded GeoJSON polygon as rings of `[$pt[0], $pt[1]]`.
fn polygon_of(value: &Value) -> Polygon {
  items(value)
    .into_iter()
    .map(|ring| {
      items(ring)
        .into_iter()
        .map(|pt| [php::value_to_float(&pt[0]), php::value_to_float(&pt[1])])
        .collect()
    })
    .collect()
}

// PORT STATUS
//   source:     app/Services/Governorates/GovernorateGeometry.php (737 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free fns, every fn returns laravel::Result (facts readers); svg_map returns &'static SvgMap; governorate_id_for_point takes nearest_max_degrees (callers pass 0.05); lat_lng_bounds returns [LngLat; 2], a tuple struct with eloquent::float fields that serializes as [[lng, lat], [lng, lat]], so callers pass it as it is; memos are process-wide OnceLocks
//   review:     4 fixed, 0 rejected
