//! Read-only data-quality audit over approved Mishwar places.
//!
//! Surfaces duplicate names (with distance + governorate heuristics so operators
//! can distinguish true duplicates from same-named places in different cities),
//! nearby similar names, Latin-only names, thin noindex pages, and pins falling
//! outside every governorate polygon.

use std::sync::{Arc, LazyLock};

use indexmap::IndexMap;
use laravel::container::singleton;
use regex::Regex;
use serde_json::{Map, Value, json};

use crate::models::place::Place;
use crate::services::places::place_governorates::PlaceGovernorates;
use crate::services::places::place_indexability;
use crate::support::arabic_search;
use crate::support::eloquent;
use crate::support::php;

// TODO(port): a `#[singleton]` struct with an `#[inject]` field of `Arc<T>` is core.md section 10 and the form of
// services/transit/transit_cities.rs, not verified.md. If CI rejects the field, drop it and take the service with
// `laravel::resolve::<PlaceGovernorates>()` in `audit`.
#[singleton]
#[derive(Debug)]
pub struct PlaceAuditService {
  #[inject]
  governorates: Arc<PlaceGovernorates>,
}

/// One place of `nearby_similar`, with its fold and its position.
struct Prepared<'a> {
  place: &'a Place,
  fold: String,
  lat: f64,
  lng: f64,
}

impl PlaceAuditService {
  pub const KIND_DUPLICATE_NAMES: &'static str = "duplicate_names";

  pub const KIND_NEARBY_SIMILAR: &'static str = "nearby_similar";

  pub const KIND_LATIN_ONLY_NAMES: &'static str = "latin_only_names";

  pub const KIND_THIN: &'static str = "thin";

  pub const KIND_NO_GOVERNORATE: &'static str = "no_governorate";

  pub const KINDS: [&'static str; 5] = [
    Self::KIND_DUPLICATE_NAMES,
    Self::KIND_NEARBY_SIMILAR,
    Self::KIND_LATIN_ONLY_NAMES,
    Self::KIND_THIN,
    Self::KIND_NO_GOVERNORATE,
  ];

  pub const VERDICT_DUPLICATE: &'static str = "duplicate";

  pub const VERDICT_SAME_NAME_DIFFERENT_PLACE: &'static str = "same_name_different_place";

  pub const VERDICT_CHECK_COORDINATES: &'static str = "check_coordinates";

  pub const DUPLICATE_MAX_KM: f64 = 1.0;

  pub const DIFFERENT_PLACE_MIN_KM: f64 = 25.0;

  pub const NEARBY_SIMILAR_MAX_KM: f64 = 0.2;

  pub const DEFAULT_LIMIT: i64 = 50;

  /// Cheap bounding-box degrees covering 0.2 km at Syria's latitudes (~32 to 37.5°N).
  const NEARBY_LAT_DELTA: f64 = 0.002;

  const NEARBY_LNG_DELTA: f64 = 0.003;

  /// Great-circle distance in kilometres between two WGS84 coordinates.
  pub fn haversine_km(lat1: f64, lng1: f64, lat2: f64, lng2: f64) -> f64 {
    let d_lat = (lat2 - lat1).to_radians();
    let d_lng = (lng2 - lng1).to_radians();

    let a = (d_lat / 2.0).sin().powi(2) + lat1.to_radians().cos() * lat2.to_radians().cos() * (d_lng / 2.0).sin().powi(2);

    6371.0 * 2.0 * a.sqrt().min(1.0).asin()
  }

  /// Pure heuristic for two approved places sharing the same folded name:
  ///  - <= 1 km -> "duplicate"
  ///  - >= 25 km in different known governorates -> "same_name_different_place"
  ///  - everything else (1 to 25 km, >= 25 km in the same governorate, or unknown governorate) -> "check_coordinates"
  pub fn classify_duplicate_pair(distance_km: f64, first_governorate: Option<&str>, member_governorate: Option<&str>) -> &'static str {
    if distance_km <= Self::DUPLICATE_MAX_KM {
      return Self::VERDICT_DUPLICATE;
    }

    if distance_km >= Self::DIFFERENT_PLACE_MIN_KM
      && let Some(first_governorate) = first_governorate
      && let Some(member_governorate) = member_governorate
      && first_governorate != member_governorate
    {
      return Self::VERDICT_SAME_NAME_DIFFERENT_PLACE;
    }

    Self::VERDICT_CHECK_COORDINATES
  }

  /// True when the name contains no Arabic letter at all.
  pub fn is_latin_only_name(name: &str) -> bool {
    // PORT NOTE: the PHP pattern is `/\p{Arabic}/u`. PCRE2 10.44 of PHP 8.4 reads a script name as its script
    // extensions (a probe in sz-php-cli matches U+060C, U+0640 and U+064B), and `regex` reads it as the script
    // alone, which has none of those three. `scx=` names the extensions.
    // TODO(port): `\p{scx=Arabic}` through `php::preg` is not in the golden file of the helper.
    static ARABIC: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/\p{scx=Arabic}/u"));

    !ARABIC.is_match(name)
  }

  /// Run the audit across all approved places.
  // PORT NOTE: the PHP defaults are `$kinds = null` and `$limit = self::DEFAULT_LIMIT`. A caller without them
  // passes `None` and `Self::DEFAULT_LIMIT`.
  pub async fn audit(&self, kinds: Option<&[String]>, limit: i64) -> laravel::Result<Value> {
    let requested_kinds: Vec<&'static str> = match kinds {
      None | Some([]) => Self::KINDS.to_vec(),
      Some(kinds) => Self::KINDS.into_iter().filter(|kind| kinds.iter().any(|given| given == kind)).collect(),
    };

    let limit = limit.max(1);

    // PERF(port): `get(['id', 'name', 'category', 'description', 'lat', 'lng', 'saves_count', 'status'])`, the
    // column list is dropped because the code calls model methods (`public_path`, `is_thin`).
    let places = Place::query()
      .filter(Place::status.eq("approved"))
      .with_count(Place::photos)
      .order_by(Place::id)
      .get()
      .await?;

    let gov_map = self.governorates.map().await?;

    let mut counts = Map::new();
    let mut findings = Map::new();

    for kind in requested_kinds {
      let all = match kind {
        Self::KIND_DUPLICATE_NAMES => self.duplicate_names(&places, &gov_map),
        Self::KIND_NEARBY_SIMILAR => self.nearby_similar(&places, &gov_map),
        Self::KIND_LATIN_ONLY_NAMES => self.latin_only_names(&places, &gov_map),
        Self::KIND_THIN => self.thin_places(&places, &gov_map).await?,
        Self::KIND_NO_GOVERNORATE => self.no_governorate(&places, &gov_map),
        _ => Vec::new(),
      };

      counts.insert(kind.to_owned(), json!(all.len()));
      findings.insert(kind.to_owned(), Value::Array(all.into_iter().take(limit as usize).collect()));
    }

    // An empty PHP array prints as `[]`. That is the case when no kind is left (every given kind is unknown).
    let counts = if counts.is_empty() {
      Value::Array(Vec::new())
    } else {
      Value::Object(counts)
    };
    let findings = if findings.is_empty() {
      Value::Array(Vec::new())
    } else {
      Value::Object(findings)
    };

    Ok(json!({
      "approved_places_checked": places.len(),
      "limit_per_kind": limit,
      "counts": counts,
      "findings": findings,
    }))
  }

  fn duplicate_names(&self, places: &[Place], gov_map: &IndexMap<i64, String>) -> Vec<Value> {
    // PORT NOTE: a PHP array turns a key of digits into an integer, so a group whose folded name is `123` printed
    // `"folded_name": 123`. Here it prints the text.
    let mut grouped: IndexMap<String, Vec<&Place>> = IndexMap::new();
    for place in places {
      let folded = arabic_search::fold(&place.name);
      if folded.is_empty() {
        continue;
      }
      grouped.entry(folded).or_default().push(place);
    }

    let verdict_order = |verdict: &str| -> i64 {
      match verdict {
        Self::VERDICT_DUPLICATE => 0,
        Self::VERDICT_CHECK_COORDINATES => 1,
        _ => 2,
      }
    };

    // (the group's verdict, the id of its first member, the group)
    let mut groups: Vec<(&'static str, i64, Value)> = Vec::new();
    for (folded, members) in &grouped {
      if members.len() < 2 {
        continue;
      }

      let first = members[0];
      let first_gov = gov_map.get(&first.id).map(String::as_str);
      let (first_lat, first_lng) = (first.lat.to_f64().unwrap_or_default(), first.lng.to_f64().unwrap_or_default());

      // For member 0, classify against its closest sibling so a 2-place
      // pair 185 km apart does not falsely label member 0 as "duplicate".
      let mut closest_dist: Option<f64> = None;
      let mut closest_gov: Option<&str> = None;
      for other in &members[1..] {
        let dist = Self::haversine_km(
          first_lat,
          first_lng,
          other.lat.to_f64().unwrap_or_default(),
          other.lng.to_f64().unwrap_or_default(),
        );
        if closest_dist.is_none_or(|closest| dist < closest) {
          closest_dist = Some(dist);
          closest_gov = gov_map.get(&other.id).map(String::as_str);
        }
      }

      let first_likely = Self::classify_duplicate_pair(closest_dist.unwrap_or(0.0), first_gov, closest_gov);

      let mut rows = Vec::new();
      let mut group_likely = Self::VERDICT_SAME_NAME_DIFFERENT_PLACE;

      for (index, member) in members.iter().enumerate() {
        let member_gov = gov_map.get(&member.id).map(String::as_str);
        let (km, likely) = if index == 0 {
          (0.0, first_likely)
        } else {
          let km = Self::haversine_km(
            first_lat,
            first_lng,
            member.lat.to_f64().unwrap_or_default(),
            member.lng.to_f64().unwrap_or_default(),
          );

          (km, Self::classify_duplicate_pair(km, first_gov, member_gov))
        };

        if verdict_order(likely) < verdict_order(group_likely) {
          group_likely = likely;
        }

        rows.push(json!({
          "id": member.id,
          "name": member.name,
          "category": member.category,
          "governorate": member_gov,
          "photos_count": member.photos.count(),
          "saves_count": member.saves_count,
          "word_count": place_indexability::word_count(Some(&member.description)),
          "lat": eloquent::float_value(&member.lat),
          "lng": eloquent::float_value(&member.lng),
          "km_from_first": php::num(php::round(km, 2)),
          "likely": likely,
          "url": member.public_path(),
        }));
      }

      groups.push((
        group_likely,
        first.id,
        json!({
          "folded_name": folded,
          "count": rows.len(),
          "likely": group_likely,
          "members": rows,
        }),
      ));
    }

    groups.sort_by(|a, b| verdict_order(a.0).cmp(&verdict_order(b.0)).then(a.1.cmp(&b.1)));

    groups.into_iter().map(|(_, _, group)| group).collect()
  }

  fn nearby_similar(&self, places: &[Place], gov_map: &IndexMap<i64, String>) -> Vec<Value> {
    let mut prepared = Vec::new();
    for place in places {
      let fold = arabic_search::fold(&place.name);
      if fold.chars().count() < 2 {
        continue;
      }
      prepared.push(Prepared {
        place,
        fold,
        lat: place.lat.to_f64().unwrap_or_default(),
        lng: place.lng.to_f64().unwrap_or_default(),
      });
    }

    prepared.sort_by(|a, b| a.lat.total_cmp(&b.lat));

    // (the rounded distance, the id of the first place, the pair)
    let mut pairs: Vec<(f64, i64, Value)> = Vec::new();
    let count = prepared.len();

    for i in 0..count {
      let a = &prepared[i];

      for b in &prepared[i + 1..count] {
        if b.lat - a.lat > Self::NEARBY_LAT_DELTA {
          break;
        }

        if (b.lng - a.lng).abs() > Self::NEARBY_LNG_DELTA {
          continue;
        }

        if a.fold == b.fold {
          continue;
        }

        if !a.fold.contains(b.fold.as_str()) && !b.fold.contains(a.fold.as_str()) {
          continue;
        }

        let km = Self::haversine_km(a.lat, a.lng, b.lat, b.lng);
        if km > Self::NEARBY_SIMILAR_MAX_KM {
          continue;
        }

        let (first, second) = if a.place.id < b.place.id {
          (a.place, b.place)
        } else {
          (b.place, a.place)
        };

        let distance_km = php::round(km, 3);
        pairs.push((
          distance_km,
          first.id,
          json!({
            "distance_km": php::num(distance_km),
            "places": [
              self.place_summary(first, gov_map),
              self.place_summary(second, gov_map),
            ],
          }),
        ));
      }
    }

    pairs.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));

    pairs.into_iter().map(|(_, _, pair)| pair).collect()
  }

  fn latin_only_names(&self, places: &[Place], gov_map: &IndexMap<i64, String>) -> Vec<Value> {
    let mut items = Vec::new();
    for place in places {
      if !Self::is_latin_only_name(&place.name) {
        continue;
      }

      items.push(self.place_summary(place, gov_map));
    }

    items
  }

  async fn thin_places(&self, places: &[Place], gov_map: &IndexMap<i64, String>) -> laravel::Result<Vec<Value>> {
    let mut items = Vec::new();
    for place in places {
      let photos_count = place.photos.count() as i64;
      if !place_indexability::is_thin(place, Some(photos_count)).await? {
        continue;
      }

      items.push(json!({
        "id": place.id,
        "name": place.name,
        "category": place.category,
        "governorate": gov_map.get(&place.id),
        "word_count": place_indexability::word_count(Some(&place.description)),
        "photos_count": photos_count,
        "saves_count": place.saves_count,
        "url": place.public_path(),
      }));
    }

    Ok(items)
  }

  fn no_governorate(&self, places: &[Place], gov_map: &IndexMap<i64, String>) -> Vec<Value> {
    let mut items = Vec::new();
    for place in places {
      if gov_map.contains_key(&place.id) {
        continue;
      }

      items.push(json!({
        "id": place.id,
        "name": place.name,
        "category": place.category,
        "governorate": null,
        "lat": eloquent::float_value(&place.lat),
        "lng": eloquent::float_value(&place.lng),
        "photos_count": place.photos.count(),
        "saves_count": place.saves_count,
        "url": place.public_path(),
      }));
    }

    items
  }

  fn place_summary(&self, place: &Place, gov_map: &IndexMap<i64, String>) -> Value {
    json!({
      "id": place.id,
      "name": place.name,
      "category": place.category,
      "governorate": gov_map.get(&place.id),
      "photos_count": place.photos.count(),
      "saves_count": place.saves_count,
      "word_count": place_indexability::word_count(Some(&place.description)),
      "lat": eloquent::float_value(&place.lat),
      "lng": eloquent::float_value(&place.lng),
      "url": place.public_path(),
    })
  }
}

// PORT STATUS
//   source:     app/Services/Places/PlaceAuditService.php (432 lines)
//   confidence: medium
//   todos:      2
//   notes:      #[singleton] struct with one #[inject] governorates: Arc<PlaceGovernorates>, taken as Inject<PlaceAuditService> or laravel::resolve::<PlaceAuditService>(); audit(&self, Option<&[String]>, i64) is async and returns laravel::Result<Value> with the PHP key order, and the PHP defaults are None and Self::DEFAULT_LIMIT; the constants are associated consts, KINDS is a [&str; 5]; haversine_km, classify_duplicate_pair(f64, Option<&str>, Option<&str>) -> &'static str and is_latin_only_name are associated fns; the places are whole models with with_count(Place::photos), read as place.photos.count() (a u64); calls the real place_indexability::word_count(Option<&str>) -> i64 and async is_thin(&Place, Option<i64>) -> laravel::Result<bool>; counts and findings print [] when no kind is left, as PHP did; no laravel::prelude import, because the file calls no prelude trait or type (with_count, eq, order_by, the loaded count() and Decimal::to_f64 are inherent): add one item by name if CI asks for it; floats go out through php::num and eloquent::float_value; is_latin_only_name uses \p{scx=Arabic}, because PCRE2 matches a script name by script extensions; not from verified.md: the #[inject] field, \p{scx=..} in php::preg, Option::is_none_or, let chains
//   review:     4 fixed, 0 rejected
