//! Google My Maps (maps/d?mid=...) -> internal route_drafts.geojson converter.
//!
//! Pure parsing lives here so it stays unit-testable without HTTP or DB.
//! Network fetching is a thin wrapper that only interpolates a validated
//! `mid` into allow-listed Google KML hosts (never a user-supplied host).
//!
//! Internal GeoJSON contract (same as TransitStudioController@store):
//! `FeatureCollection { LineString|MultiLineString + Point[nameAr][] }`
//! with `[lng, lat]` axis order (SRID 4326 for ST_GeomFromGeoJSON).
//!
//! PORT NOTE: the class has no state, so it is a module (DECISIONS.md, Structure). The controller's injected
//! `$importer->parseKml(..)` is `transit_kml_import_service::parse_kml(..)`.
//!
//! PORT NOTE: every `throw new \RuntimeException(..)` is `Err(RuntimeException)`, which the import controller
//! catches by type. The PHP warnings that Laravel raised as an `ErrorException` (a 500) on a malformed GeoJSON
//! document are kept where the PHP line reads a key without `??`: see `parse_geo_json_document`, `clean_lng_lat` and
//! `string_cast`. An upload that cannot be read is an io error, a 500, as file_get_contents() was.

use std::f64::consts::PI;
use std::io::{Cursor, Read};
use std::path::Path;
use std::sync::LazyLock;

use laravel::http::{UploadedFile, client};
use laravel::time::ToSpan;
use regex::Regex;
use serde::{Serialize, Serializer};
use serde_json::{Value, json};

use crate::support::php;

pub const MAX_KML_BYTES: usize = 5 * 1024 * 1024;

pub const MAX_VERTICES_PER_ROUTE: usize = 5000;

pub const MAX_FEATURES_PER_ROUTE: usize = 500;

pub const MAX_CANDIDATES: usize = 20;

/// Points closer than this are considered the same stop (My Maps duplicates stops across folders).
pub const DEDUPE_METERS: f64 = 15.0;

const KML: &str = "http://www.opengis.net/kml/2.2";

/// PHP `\RuntimeException` with an Arabic message for the admin. `TransitImportController::preview` catches it and
/// answers 422 with the message: `e.downcast_ref::<RuntimeException>()`. Uncaught, it is a 500, as in PHP.
///
/// PORT NOTE: the type derives no `Status`. `.into()`, `downcast_ref` and the 500 come from core/error.rs:452, :238
/// and :201, not from verified.md (6.5 shows only types that derive `Status`). `.into()` compiles in the pilot, and
/// the framework's tests/container.rs:1519 downcasts a `laravel::Error` to the concrete `io::Error`. The 422 test of
/// the handler (http/handlers/transit_import.rs, wave 8) is the check for this type.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct RuntimeException {
  pub message: String,
}

fn runtime_exception(message: &str) -> laravel::Error {
  RuntimeException { message: message.to_owned() }.into()
}

/// One route candidate.
///
/// The PHP array `array{name_ar:string, name_en:null, price:?int, notes:?string, geojson:array, vertex_count:int,
/// stop_count:int, bounds:?array, warnings:string[], source:array}`, in its key order.
///
/// PORT NOTE: `TransitImportController::preview` appends `suggested_city_id` after `source`, so the controller wraps
/// the candidate in its own struct with that field last. It passes `bounds`, the PHP `?array` of four floats, to
/// `suggest_city` as this `Option<[f64; 4]>`.
#[derive(Debug, Clone, Serialize)]
pub struct Candidate {
  pub name_ar: String,
  pub name_en: Option<String>,
  pub price: Option<i64>,
  pub notes: Option<String>,
  pub geojson: Value,
  pub vertex_count: usize,
  pub stop_count: usize,
  /// `[minLng, minLat, maxLng, maxLat]`
  #[serde(serialize_with = "serialize_bounds")]
  pub bounds: Option<[f64; 4]>,
  pub warnings: Vec<String>,
  pub source: CandidateSource,
}

#[derive(Debug, Clone, Serialize)]
pub struct CandidateSource {
  pub doc_name: String,
  pub doc_description: Option<String>,
}

/// A drawn line, the PHP `array{name:string, coordinates:array}` of `$lines`.
#[derive(Debug, Clone)]
struct Line {
  name: String,
  coordinates: Vec<[f64; 2]>,
}

/// A stop, the PHP `array{name:string, coordinates:array}` of `$points`.
#[derive(Debug, Clone)]
struct Point {
  name: String,
  coordinates: [f64; 2],
}

static MID_PARAMETER: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[?&]mid=([A-Za-z0-9_-]+)/"));

/// Extract the My Maps `mid` from a share URL or return the bare mid itself.
pub fn extract_mid(input: &str) -> Option<String> {
  let input = php::trim(input);
  if input.is_empty() {
    return None;
  }

  // Bare mid pasted directly (no URL wrapper).
  if is_valid_mid(input) {
    return Some(input.to_owned());
  }

  if let Some(m) = MID_PARAMETER.captures(input) {
    return is_valid_mid(&m[1]).then(|| m[1].to_owned());
  }

  None
}

static VALID_MID: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^[A-Za-z0-9_-]{10,120}$/"));

pub fn is_valid_mid(mid: &str) -> bool {
  VALID_MID.is_match(mid)
}

/// Fetch raw KML for a validated mid. Throws RuntimeException with an
/// Arabic user-facing message on any failure (controller maps to 422).
pub async fn fetch_kml_by_mid(mid: &str) -> laravel::Result<String> {
  if !is_valid_mid(mid) {
    return Err(runtime_exception("رابط خرائط غير صالح \u{2014} انسخ رابط My Maps الذي يحتوي mid="));
  }

  // PORT NOTE: PHP `->retry(1, 500)` makes one attempt, and with one attempt it returns a 4xx or 5xx answer instead
  // of throwing (PendingRequest.php:1101-1111). Rust `retry` turns that answer into an `Err` (pending.rs:549), which
  // would take the "cannot reach Google" branch, so the call is left out: one attempt, no throw. That a 4xx or 5xx
  // answer is `Ok` without `retry` is verified.md 14.3; no test of this port fakes a 503 here yet.
  let response = match client::get("https://www.google.com/maps/d/kml")
    .headers([("User-Agent", "Mozilla/5.0")])
    .timeout(15.seconds())
    .query([("mid", mid), ("forcekml", "1")])
    .await
  {
    Ok(response) => response,
    Err(_) => return Err(runtime_exception("تعذّر الوصول إلى Google \u{2014} تحقق من الاتصال وحاول مجدداً")),
  };

  let body = response.bytes();

  if !response.successful() || body.is_empty() || body.len() > MAX_KML_BYTES {
    return Err(runtime_exception(
      "تعذّر جلب الخريطة \u{2014} تأكد أن الرابط صحيح وأن المشاركة عامة (Anyone with link)",
    ));
  }

  // The two checks read ASCII only, so the lossy text answers as the PHP bytes did.
  let text = response.text();
  let trimmed = php::ltrim(&text);
  let lowered = text.to_ascii_lowercase();
  if !trimmed.starts_with('<') || (lowered.contains("<html") && !lowered.contains("<kml")) {
    return Err(runtime_exception(
      "الخريطة غير عامة \u{2014} فعل المشاركة: Share ثم Anyone with link ثم انسخ الرابط مجدداً",
    ));
  }

  kml_string(body.to_vec())
}

/// Parse raw KML into 1..N route candidates.
///
/// PERF(port): PHP parsed in its FPM worker. Here a 5 MB KML parses on the async runtime; the handler may move the
/// call to `laravel::task::spawn_blocking`.
pub fn parse_kml(kml: &str) -> laravel::Result<Vec<Candidate>> {
  if kml.len() > MAX_KML_BYTES {
    return Err(runtime_exception("ملف الخريطة كبير جداً (الحد 5MB)"));
  }

  // PORT NOTE: libxml_use_internal_errors() and libxml_clear_errors() have no counterpart: roxmltree returns its
  // error. libxml read a DOCTYPE and expanded its internal entities, and LIBXML_NONET kept it off the network.
  // roxmltree refuses a DTD by default; with `allow_dtd` it expands internal entities, never loads an external one,
  // and stops an entity expansion attack itself.
  // PORT NOTE: the roxmltree calls of this function and of `node_string` were read in roxmltree-0.21.2/src. They
  // compile in the pilot; no test runs them yet.
  // TODO(port): libxml kept a document with a namespace prefix that has no xmlns declaration (`gx:Track`,
  // `xsi:schemaLocation`): a level 2 error, and XPath still found the placemarks (PHP probe). roxmltree refuses it
  // with `UnknownNamespace` (roxmltree-0.21.2/src/parse.rs:1278-1285), so that KML answers the 422 below. Google My
  // Maps declares its prefixes; a hand-edited or third-party KML may not. Decide with a fixture whether to declare
  // or strip unknown prefixes before the parse.
  let options = roxmltree::ParsingOptions {
    allow_dtd: true,
    ..roxmltree::ParsingOptions::default()
  };
  let Ok(xml) = roxmltree::Document::parse_with_options(kml, options) else {
    return Err(runtime_exception("تعذّر قراءة ملف KML \u{2014} تأكد أن الرابط يعيد خريطة My Maps صالحة"));
  };

  // XPath `//k:Document/k:name` and `//k:Document/k:description`: the first match in document order.
  let document_child = |name: &str| {
    xml
      .descendants()
      .find(|node| node.has_tag_name((KML, name)) && node.parent().is_some_and(|parent| parent.has_tag_name((KML, "Document"))))
      .map(node_string)
      .unwrap_or_default()
  };
  let doc_name = php::trim(&document_child("name")).to_owned();
  let doc_desc = php::trim(&document_child("description")).to_owned();

  let placemarks: Vec<roxmltree::Node<'_, '_>> = xml.descendants().filter(|node| node.has_tag_name((KML, "Placemark"))).collect();
  if placemarks.is_empty() {
    return Err(runtime_exception(
      "لا توجد مسارات في هذه الخريطة \u{2014} أضف خطاً (Line) ونقاط (Places) في My Maps أولاً",
    ));
  }

  let mut lines = Vec::new();
  let mut points = Vec::new();
  let mut ignored = 0;

  for pm in placemarks {
    // XPath `k:name`: a direct child.
    let name = php::trim(
      &pm
        .children()
        .find(|child| child.has_tag_name((KML, "name")))
        .map(node_string)
        .unwrap_or_default(),
    )
    .to_owned();

    // XPath `.//k:LineString/k:coordinates`
    let line_coordinates = pm
      .descendants()
      .filter(|node| node.has_tag_name((KML, "coordinates")) && node.parent().is_some_and(|parent| parent.has_tag_name((KML, "LineString"))));
    for coord_node in line_coordinates {
      let coords = parse_kml_coordinates(&node_string(coord_node))?;
      if coords.len() >= 2 {
        lines.push(Line {
          name: name.clone(),
          coordinates: coords,
        });
      } else {
        ignored += 1;
      }
    }

    // XPath `.//k:Point/k:coordinates`
    let point_coordinates = pm
      .descendants()
      .filter(|node| node.has_tag_name((KML, "coordinates")) && node.parent().is_some_and(|parent| parent.has_tag_name((KML, "Point"))));
    for coord_node in point_coordinates {
      let coord = parse_single_kml_tuple(&node_string(coord_node))?;
      if let Some(coord) = coord {
        points.push(Point {
          name: name.clone(),
          coordinates: coord,
        });
      } else {
        ignored += 1;
      }
    }

    // XPath `.//k:LineString` and `.//k:Point`. The placemark itself is neither.
    let has_line = pm.descendants().any(|node| node.has_tag_name((KML, "LineString")));
    let has_point = pm.descendants().any(|node| node.has_tag_name((KML, "Point")));
    if !has_line && !has_point {
      ignored += 1;
    }
  }

  build_candidates(lines, points, &doc_name, &doc_desc, ignored)
}

pub async fn parse_uploaded_file(file: &UploadedFile) -> laravel::Result<Vec<Candidate>> {
  if file.size() > MAX_KML_BYTES as u64 {
    return Err(runtime_exception("حجم الملف كبير جداً (الحد 5MB)"));
  }

  // PORT NOTE: getClientOriginalExtension() is pathinfo() of the client name, as is the fallback below. The
  // framework's `client_extension()` is `Path::extension`, which gives nothing for ".kml", so neither uses it.
  let client_extension = pathinfo_extension(file.client_name());
  let mut ext = (if php::truthy_str(client_extension) { client_extension } else { "" }).to_ascii_lowercase();
  if ext.is_empty() {
    ext = pathinfo_extension(file.client_name()).to_ascii_lowercase();
  }

  if ext == "kmz" {
    return parse_kml(&kml_string(extract_kml_from_kmz(file.path()).await?)?);
  }

  if ["geojson", "json"].contains(&ext.as_str()) {
    // file_get_contents() on a file it cannot read raised a warning, which Laravel turns into an ErrorException, a
    // 500: the io error propagates. json_decode() gives null for bytes that are not JSON.
    // PORT NOTE: serde_json refuses two documents that json_decode() read (PHP probe): a number beyond the f64 range
    // (`1e999`, INF in PHP) and nesting deeper than 128 (PHP allows 512). Both answer "ملف GeoJSON غير صالح" here.
    // Real GeoJSON nests about 6 levels.
    let bytes = file.bytes().await?;
    let decoded = serde_json::from_slice::<Value>(&bytes).unwrap_or(Value::Null);
    if !decoded.is_array() && !decoded.is_object() {
      return Err(runtime_exception("ملف GeoJSON غير صالح"));
    }

    return parse_geo_json_document(&decoded, file.client_name());
  }

  // Default: treat as KML (covers .kml, .xml, .txt exports).
  // PHP `$contents === false` never held: an unreadable file raised an ErrorException first, a 500.
  let contents = kml_string(file.bytes().await?)?;
  if php::trim(&contents).is_empty() {
    return Err(runtime_exception("الملف فارغ أو تعذّرت قراءته"));
  }

  parse_kml(&contents)
}

/// PHP `parseGeoJsonDocument(array $doc, string $sourceName = '')`: pass `""` for the default.
pub fn parse_geo_json_document(doc: &Value, source_name: &str) -> laravel::Result<Vec<Candidate>> {
  // PHP `$doc['features'] ?? ($doc['type'] === 'Feature' ? [$doc] : [])`.
  let features: Vec<&Value> = match doc.get("features").filter(|features| !features.is_null()) {
    // PORT NOTE: `! is_array($features)` and `$features === []` throw the same message, so a value that is not an
    // array is an empty list here.
    Some(features) => as_array(features).unwrap_or_default(),
    None => {
      // PORT NOTE: PHP read `$doc['type']` without `??`. A document without the key raised "Undefined array key",
      // which Laravel turns into an ErrorException, a 500.
      let Some(r#type) = doc.get("type") else {
        return Err(laravel::Error::msg("Undefined array key \"type\""));
      };
      if r#type.as_str() == Some("Feature") { vec![doc] } else { Vec::new() }
    }
  };
  if features.is_empty() {
    return Err(runtime_exception("ملف GeoJSON لا يحتوي أي معالم (features)"));
  }

  let mut lines = Vec::new();
  let mut points = Vec::new();
  let mut ignored = 0;

  for f in features {
    // `is_array($f) ? ($f['geometry'] ?? null) : null`: `get` is `None` on anything but an object, and a PHP list has
    // no string key either.
    let geom = f.get("geometry").filter(|geom| !geom.is_null());
    let props = f.get("properties").filter(|props| !props.is_null());
    let r#type = geom.and_then(|geom| geom.get("type")).and_then(Value::as_str);
    let coords = geom.and_then(|geom| geom.get("coordinates")).filter(|coords| !coords.is_null());

    // PHP `(string) ($props['nameAr'] ?? $props['name'] ?? '')`, which each branch below repeats.
    let name = || {
      props
        .and_then(|props| props.get("nameAr"))
        .filter(|value| !value.is_null())
        .or_else(|| props.and_then(|props| props.get("name")).filter(|value| !value.is_null()))
        .map_or(Ok(String::new()), string_cast)
    };

    if r#type == Some("LineString")
      && let Some(list) = coords.and_then(as_array)
    {
      let clean = clean_lng_lat_list(&list)?;
      if clean.len() >= 2 {
        lines.push(Line {
          name: name()?,
          coordinates: clean,
        });

        continue;
      }
    }

    if r#type == Some("MultiLineString")
      && let Some(parts) = coords.and_then(as_array)
    {
      for part in parts {
        let clean = as_array(part).map(|part| clean_lng_lat_list(&part)).transpose()?.unwrap_or_default();
        if clean.len() >= 2 {
          lines.push(Line {
            name: name()?,
            coordinates: clean,
          });
        }
      }

      continue;
    }

    if r#type == Some("Point")
      && let Some(coords) = coords.filter(|coords| coords.is_array() || coords.is_object())
      && let Some(clean) = clean_lng_lat(coords)?
    {
      points.push(Point {
        name: name()?,
        coordinates: clean,
      });

      continue;
    }

    ignored += 1;
  }

  let fallback_name = if !source_name.is_empty() { pathinfo_filename(source_name) } else { "" };

  build_candidates(lines, points, fallback_name, "", ignored)
}

// ***** candidate assembly *****

fn build_candidates(mut lines: Vec<Line>, points: Vec<Point>, doc_name: &str, doc_desc: &str, ignored: usize) -> laravel::Result<Vec<Candidate>> {
  let mut merged_count = 0;
  let points = dedupe_points(&points, &mut merged_count);

  // No drawn line but ≥2 stops: connect stops in document order so the
  // admin still gets a preview (flagged via warning for verification).
  let mut connected_fallback = false;
  if lines.is_empty() && points.len() >= 2 {
    lines.push(Line {
      name: String::new(),
      coordinates: points.iter().map(|p| p.coordinates).collect(),
    });
    connected_fallback = true;
  }

  if lines.is_empty() {
    return Err(runtime_exception(
      "لا يوجد خط مرسوم في هذه الخريطة \u{2014} ارسم خطاً (Draw line) في My Maps ثم أعد الاستيراد",
    ));
  }

  if lines.len() > MAX_CANDIDATES {
    return Err(runtime_exception(
      "هذه الخريطة تحتوي خطوطاً كثيرة جداً \u{2014} صدّر كل خط على حدة (الحد 20 خطاً)",
    ));
  }

  let price = parse_price(Some(doc_desc));
  let is_multi = lines.len() > 1;
  // Multi-line maps: each stop belongs to exactly one candidate (nearest
  // line by vertex distance). Single-line maps keep every stop.
  let point_owner = if is_multi {
    assign_points_to_lines(&points, &lines)
  } else {
    vec![0; points.len()]
  };
  let mut candidates = Vec::new();

  for (i, line) in lines.iter().enumerate() {
    let (coords, thinned) = if line.coordinates.len() > MAX_VERTICES_PER_ROUTE {
      (thin_coordinates(&line.coordinates, MAX_VERTICES_PER_ROUTE), true)
    } else {
      (line.coordinates.clone(), false)
    };

    let mut assigned = Vec::new();
    for (pi, p) in points.iter().enumerate() {
      if point_owner.get(pi).copied().unwrap_or(0) == i {
        assigned.push(p);
      }
    }

    let mut features = vec![json!({
      "type": "Feature",
      // PHP `new \stdClass`: an empty object, not an empty list.
      "properties": {},
      "geometry": { "type": "LineString", "coordinates": coords },
    })];
    for p in &assigned {
      features.push(json!({
        "type": "Feature",
        "properties": { "nameAr": p.name },
        "geometry": { "type": "Point", "coordinates": p.coordinates },
      }));
    }

    if features.len() > MAX_FEATURES_PER_ROUTE {
      return Err(runtime_exception("عدد المحطات كبير جداً في أحد الخطوط (الحد 500 معلم)"));
    }

    // Route name: doc name for single-route maps, line placemark name
    // for multi-route maps (each directions folder names its own trip).
    let mut route_name = doc_name.to_owned();
    if lines.len() > 1 && !php::trim(&line.name).is_empty() && !line.name.starts_with("الاتجاهات من") {
      route_name = php::trim(&line.name).to_owned();
    }
    if route_name.is_empty() {
      route_name = if lines.len() > 1 {
        format!("خط مستورد {}", i + 1)
      } else {
        "خط مستورد من Google My Maps".to_owned()
      };
    }

    let mut warnings = Vec::new();
    if merged_count > 0 && i == 0 {
      warnings.push(format!("تم دمج {merged_count} نقطة مكررة (نفس الموقع)"));
    }
    if connected_fallback {
      warnings.push("لا يوجد خط مرسوم \u{2014} تم وصل المحطات بترتيبها، تحقق من المسار قبل النشر".to_owned());
    }
    if thinned {
      warnings.push("تم تخفيف كثافة النقاط لتتجاوز حد 5000 نقطة \u{2014} راجع الشكل قبل النشر".to_owned());
    }
    if ignored > 0 && i == 0 {
      warnings.push(format!("تم تجاهل {ignored} معلم غير مدعوم (Polygon/GroundOverlay...)"));
    }
    if lines.len() > 1 {
      warnings.push(format!(
        "خريطة متعددة الخطوط \u{2014} راجع وانشر كل خط على حدة ({}/{})",
        i + 1,
        lines.len()
      ));
    }

    let stops: Vec<[f64; 2]> = assigned.iter().map(|p| p.coordinates).collect();

    candidates.push(Candidate {
      name_ar: route_name,
      name_en: None,
      price,
      notes: (!doc_desc.is_empty()).then(|| doc_desc.to_owned()),
      // PHP prints a whole float as an integer: `36` for 36.0.
      geojson: php::whole_floats_as_integers(json!({ "type": "FeatureCollection", "features": features })),
      vertex_count: coords.len(),
      stop_count: assigned.len(),
      bounds: bounds_of(&coords, &stops),
      warnings,
      source: CandidateSource {
        doc_name: doc_name.to_owned(),
        doc_description: (!doc_desc.is_empty()).then(|| doc_desc.to_owned()),
      },
    });
  }

  Ok(candidates)
}

// ***** KML primitives *****

static WHITESPACE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/\s+/"));

fn parse_kml_coordinates(raw: &str) -> laravel::Result<Vec<[f64; 2]>> {
  let mut out = Vec::new();
  for tuple in WHITESPACE.split(php::trim(raw)) {
    if let Some(c) = parse_single_kml_tuple(tuple)? {
      out.push(c);
    }
  }

  Ok(out)
}

fn parse_single_kml_tuple(tuple: &str) -> laravel::Result<Option<[f64; 2]>> {
  let parts: Vec<&str> = php::trim(tuple).split(',').collect();
  if parts.len() < 2 {
    return Ok(None);
  }

  // PHP passed the array of two `(float)` casts.
  clean_lng_lat(&json!([php::to_float(parts[0]), php::to_float(parts[1])]))
}

fn clean_lng_lat(pair: &Value) -> laravel::Result<Option<[f64; 2]>> {
  // `$pair[0]` and `$pair[1]`: PHP stores the JSON object keys "0" and "1" as the integer keys 0 and 1.
  let (count, first, second) = match pair {
    Value::Array(items) => (items.len(), items.first(), items.get(1)),
    Value::Object(map) => (map.len(), map.get("0"), map.get("1")),
    _ => return Ok(None),
  };
  if count < 2 {
    return Ok(None);
  }
  // PHP read `$pair[0]` and `$pair[1]` without `??`. An object of two or more keys without the key raised "Undefined
  // array key", which Laravel turns into an ErrorException, a 500 (PHP probe). `||` stops at a first value that is not
  // numeric, before it reads the key 1.
  let Some(first) = first else {
    return Err(laravel::Error::msg("Undefined array key 0"));
  };
  if !php::value_is_numeric(first) {
    return Ok(None);
  }
  let Some(second) = second else {
    return Err(laravel::Error::msg("Undefined array key 1"));
  };
  if !php::value_is_numeric(second) {
    return Ok(None);
  }
  let lng = php::value_to_float(first);
  let lat = php::value_to_float(second);
  if !(-180.0..=180.0).contains(&lng) || !(-90.0..=90.0).contains(&lat) || (lng == 0.0 && lat == 0.0) {
    return Ok(None);
  }

  Ok(Some([lng, lat]))
}

fn clean_lng_lat_list(list: &[&Value]) -> laravel::Result<Vec<[f64; 2]>> {
  let mut out = Vec::new();
  for pair in list {
    if let Some(c) = clean_lng_lat(pair)? {
      out.push(c);
    }
  }

  Ok(out)
}

async fn extract_kml_from_kmz(path: &Path) -> laravel::Result<Vec<u8>> {
  // PHP `$zip->open($path) !== true`: an unreadable file and a file that is not a ZIP both end here.
  // PORT NOTE: the zip calls of this function were read in zip-9.9.0/src/read. They compile in the pilot; no test
  // runs them yet.
  let zip = match tokio::fs::read(path).await {
    Ok(bytes) => zip::ZipArchive::new(Cursor::new(bytes)).ok(),
    Err(_) => None,
  };
  let Some(mut zip) = zip else {
    return Err(runtime_exception("تعذّر فتح ملف KMZ"));
  };

  // PORT NOTE: PHP closed the archive in `finally`. Here it closes when `zip` drops.
  for i in 0..zip.len() {
    // PHP getNameIndex() and statIndex() read the central directory: the raw name bytes and the unpacked size.
    // The entry borrows the archive, so it is read and dropped before `by_index` borrows it mutably.
    let Ok((name, size)) = zip.by_index_data(i).map(|entry| (entry.name_raw().to_ascii_lowercase(), entry.size())) else {
      continue;
    };
    if name.ends_with(b".kml") {
      if size > MAX_KML_BYTES as u64 {
        return Err(runtime_exception("ملف الخريطة كبير جداً (الحد 5MB)"));
      }

      // PHP getFromIndex($i, MAX_KML_BYTES + 1) is not a string when the entry cannot be read.
      let mut contents = Vec::new();
      let read = match zip.by_index(i) {
        Ok(mut file) => file.by_ref().take(MAX_KML_BYTES as u64 + 1).read_to_end(&mut contents).is_ok(),
        Err(_) => false,
      };
      if read && contents.len() > MAX_KML_BYTES {
        return Err(runtime_exception("ملف الخريطة كبير جداً (الحد 5MB)"));
      }
      if read && !contents.is_empty() {
        return Ok(contents);
      }
    }
  }

  Err(runtime_exception("ملف KMZ لا يحتوي doc.kml صالحاً"))
}

// ***** points: dedupe + assignment *****

fn dedupe_points(points: &[Point], merged: &mut usize) -> Vec<Point> {
  let mut out: Vec<Point> = Vec::new();
  *merged = 0;
  for p in points {
    let mut dup = false;
    for q in &out {
      if haversine_m(p.coordinates, q.coordinates) <= DEDUPE_METERS {
        dup = true;
        *merged += 1;
        // Keep the first non-empty name.
        break;
      }
    }
    if !dup {
      // Prefer named points: an unnamed duplicate arriving first must
      // not shadow a later named one at the same spot.
      out.push(p.clone());
    }
  }

  // If an unnamed point precedes a named duplicate, the loop above kept
  // the unnamed one; fix by back-filling names from dropped duplicates.
  // (Cheap pass: re-scan originals for a better name per kept point.)
  for kept in &mut out {
    if !php::trim(&kept.name).is_empty() {
      continue;
    }
    for orig in points {
      if !php::trim(&orig.name).is_empty() && haversine_m(kept.coordinates, orig.coordinates) <= DEDUPE_METERS {
        kept.name.clone_from(&orig.name);
        break;
      }
    }
  }

  out
}

/// Assign each point to its nearest line (min haversine distance to any
/// vertex). Returns owner line index per point index.
fn assign_points_to_lines(points: &[Point], lines: &[Line]) -> Vec<usize> {
  let mut owners = Vec::new();
  for p in points {
    let mut best = 0;
    let mut best_dist = f64::INFINITY;
    for (li, line) in lines.iter().enumerate() {
      for v in &line.coordinates {
        let d = haversine_m(p.coordinates, *v);
        if d < best_dist {
          best_dist = d;
          best = li;
        }
      }
    }
    owners.push(best);
  }

  owners
}

fn haversine_m(a: [f64; 2], b: [f64; 2]) -> f64 {
  let [lng1, lat1] = a;
  let [lng2, lat2] = b;
  let r = 6371000.0;
  let d_lat = deg2rad(lat2 - lat1);
  let d_lng = deg2rad(lng2 - lng1);
  let h = (d_lat / 2.0).sin().powi(2) + deg2rad(lat1).cos() * deg2rad(lat2).cos() * (d_lng / 2.0).sin().powi(2);

  2.0 * r * h.sqrt().min(1.0).asin()
}

/// `[minLng, minLat, maxLng, maxLat]`
fn bounds_of(line: &[[f64; 2]], stops: &[[f64; 2]]) -> Option<[f64; 4]> {
  let all = [line, stops].concat();
  if all.is_empty() {
    return None;
  }
  let lngs: Vec<f64> = all.iter().map(|c| c[0]).collect();
  let lats: Vec<f64> = all.iter().map(|c| c[1]).collect();
  // PHP min() and max(): the first of equal values wins. `all` is not empty, so index 0 exists.
  let min = |values: &[f64]| values.iter().copied().fold(values[0], |a, b| if b < a { b } else { a });
  let max = |values: &[f64]| values.iter().copied().fold(values[0], |a, b| if b > a { b } else { a });

  Some([min(&lngs), min(&lats), max(&lngs), max(&lats)])
}

/// Evenly thin a dense LineString to `max` vertices (keeps endpoints).
fn thin_coordinates(coords: &[[f64; 2]], max: usize) -> Vec<[f64; 2]> {
  let n = coords.len();
  if n <= max {
    return coords.to_vec();
  }
  let mut out = Vec::new();
  for i in 0..max {
    // PHP floor($i * ($n - 1) / ($max - 1)). Integer division floors the same for these sizes.
    out.push(coords[i * (n - 1) / (max - 1)]);
  }

  out
}

// ***** metadata helpers *****

pub fn normalize_arabic_digits(s: &str) -> String {
  let map = [
    ('٠', '0'),
    ('١', '1'),
    ('٢', '2'),
    ('٣', '3'),
    ('٤', '4'),
    ('٥', '5'),
    ('٦', '6'),
    ('٧', '7'),
    ('٨', '8'),
    ('٩', '9'),
  ];

  s.chars()
    .map(|c| map.iter().find(|(from, _)| *from == c).map_or(c, |(_, to)| *to))
    .collect()
}

static PRICE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/(\d[\d\s,]*)/u"));

pub fn parse_price(text: Option<&str>) -> Option<i64> {
  let text = text?;
  if php::trim(text).is_empty() {
    return None;
  }
  let normalized = normalize_arabic_digits(text);
  let m = PRICE.captures(&normalized)?;
  let price = php::to_int(&m[1].replace([',', ' ', '٬'], ""));

  (0..=1_000_000).contains(&price).then_some(price)
}

// ***** PHP built-ins (no PHP source) *****

/// PORT NOTE: PHP strings are bytes. A Rust `&str` is UTF-8, so bytes that are not UTF-8 stop here, with the message
/// that the libxml parse error gave in parseKml (PHP probe: simplexml_load_string() is false for them when nothing
/// declares their encoding). For a fetched body the error now comes before `Cache::remember` stores it, where PHP
/// cached the body and failed on each parse.
///
/// TODO(port): libxml decoded by the `encoding` declaration and by a UTF-16 byte order mark, so a KML saved as
/// ISO-8859-1 or UTF-16 (an upload, the `.kml` inside a `.kmz`, a fetched body) imported in PHP (PHP probe) and
/// answers the 422 parse error here. Google My Maps writes UTF-8. Parity needs a decode by byte order mark or declared
/// encoding before roxmltree, for example with `encoding_rs`, which crates.md does not list.
fn kml_string(bytes: Vec<u8>) -> laravel::Result<String> {
  String::from_utf8(bytes).map_err(|_| runtime_exception("تعذّر قراءة ملف KML \u{2014} تأكد أن الرابط يعيد خريطة My Maps صالحة"))
}

/// SimpleXML `(string) $node`: the direct text and CDATA children, without the text of child elements.
fn node_string(node: roxmltree::Node<'_, '_>) -> String {
  node.children().filter(|child| child.is_text()).filter_map(|child| child.text()).collect()
}

/// PHP `is_array($value)` with its values in order: a decoded JSON list and a decoded JSON object are both PHP arrays.
fn as_array(value: &Value) -> Option<Vec<&Value>> {
  match value {
    Value::Array(items) => Some(items.iter().collect()),
    Value::Object(map) => Some(map.values().collect()),
    _ => None,
  }
}

/// PHP `(string) $value` on a decoded JSON value. Laravel turns the "Array to string conversion" warning into an
/// ErrorException, a 500.
fn string_cast(value: &Value) -> laravel::Result<String> {
  if value.is_array() || value.is_object() {
    return Err(laravel::Error::msg("Array to string conversion"));
  }

  Ok(php::value_to_string(value))
}

/// PHP `pathinfo($name, PATHINFO_EXTENSION)` of a base name: after the last dot, `""` without one. PHP probe:
/// `.kml` gives `kml`, `a.` gives `""`.
fn pathinfo_extension(name: &str) -> &str {
  name.rsplit_once('.').map_or("", |(_, extension)| extension)
}

/// PHP `pathinfo($name, PATHINFO_FILENAME)` of a base name: before the last dot. PHP probe: `.geojson` gives `""`,
/// `x.y.json` gives `x.y`.
fn pathinfo_filename(name: &str) -> &str {
  name.rsplit_once('.').map_or(name, |(filename, _)| filename)
}

/// PHP `deg2rad`: `(deg / 180) * M_PI`. `f64::to_radians` multiplies by `PI / 180` and differs in the last digit
/// for about a quarter of the inputs (PHP probe, 100000 values), which can move a distance across `DEDUPE_METERS`.
fn deg2rad(deg: f64) -> f64 {
  deg / 180.0 * PI
}

/// The bounds print as PHP printed its floats: `36` for 36.0.
fn serialize_bounds<S: Serializer>(bounds: &Option<[f64; 4]>, serializer: S) -> Result<S::Ok, S::Error> {
  bounds.map(|bounds| bounds.map(php::num)).serialize(serializer)
}

// PORT STATUS
//   source:     app/Services/TransitKmlImportService.php (589 lines)
//   confidence: medium
//   todos:      2
//   notes:      roxmltree and zip are in Cargo.toml (zip with deflate-flate2-zlib-rs, without it a deflated KMZ entry does not read); their calls compile in the pilot and no test runs them; the controller's 422 is a downcast to RuntimeException (core/error.rs:238 and :452, not in verified.md, the handler test of wave 8 checks it); the dropped retry(1, 500) relies on verified.md 14.3 and has no 503 test yet; Candidate has no suggested_city_id, the controller wraps it; todos: an undeclared namespace prefix and a KML that is not UTF-8 both answer 422 where PHP imported
//   review:     11 fixed, 2 rejected
