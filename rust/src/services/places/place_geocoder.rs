//! Google Places text search, proxied so the key stays server side. Results are
//! biased to the same Syria box the submit form enforces and remembered per
//! query for a day.
//!
//! PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (DECISIONS.md, Structure).
//! That parameter is `PlacesBudget`, a module of free functions here, so the struct holds nothing. The handler takes
//! it as `Inject<PlaceGeocoder>`.
//!
//! PORT NOTE: a list of suggestions is a `serde_json::Value`: a JSON list of `{name, address, lat, lng}` objects. The
//! cache holds it, and a struct that prints its floats through `serialize_with` must not be cached (foundation.md
//! section 5). `lat` and `lng` go through `php::num`, so a whole coordinate prints `36` as in PHP. A cached value is
//! read as a `Value`, so any stored JSON reads, and `is_array` is a list or a map (php-to-rust.md section 3).

use std::sync::LazyLock;

use laravel::cache;
use laravel::container::singleton;
use laravel::http::client;
use laravel::prelude::*;
use regex::Regex;
use serde_json::{Value, json};

use crate::config::services::Services;
use crate::services::places::place_rules;
use crate::support::facts;
use crate::support::google::places_budget;
use crate::support::php;

// PORT NOTE: the PHP pattern is `/\s+/u`. PCRE2 counts U+180E as a space and the `\s` of `regex` does not, the same
// difference as in support/seo/preview/arabic.rs.
static SPACES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\s\x{180E}]+/u"));

#[singleton]
#[derive(Debug)]
pub struct PlaceGeocoder;

impl PlaceGeocoder {
  const REMEMBER_SECONDS: i64 = 86400;

  /// Up to five named positions for a query. Empty when nothing matches, and
  /// also when the lookup could not be made (no key, the site-wide budget is
  /// spent, Google failed): `remembers()` tells the two apart.
  pub async fn suggest(&self, query: &str) -> laravel::Result<Value> {
    let key = {
      let config = laravel::config();
      let services = config.section::<Services>();
      services.google_places_key.clone()
    };
    let Some(key) = key.filter(|key| php::truthy_str(key)) else {
      return Ok(json!([]));
    };

    let query = Self::normalized(query);
    let cache_key = Self::cache_key(&query);
    let suggestions = cache::get::<Value>(&cache_key).await?;
    if let Some(suggestions) = suggestions.filter(|suggestions| suggestions.is_array() || suggestions.is_object()) {
      return Ok(suggestions);
    }

    // past the site-wide Google budget the search simply has no suggestions
    if !places_budget::allow().await? {
      return Ok(json!([]));
    }

    // PORT NOTE: the `try` is an async block, and its `Err` is the `catch (\Throwable)`. The facts and the box bounds
    // are read inside it, as PHP read them inside the `try`. A missing `country_code` threw in PHP, so it is an `Err`
    // here and answers [] with nothing sent; indexing the `Value` would send `null` and cache the answer.
    let response = async {
      let region_code = facts::syria()?
        .get("country_code")
        .ok_or_else(|| laravel::Error::msg("Undefined array key \"country_code\""))?;
      let lat_min = php::num(php::to_float(&place_rules::lat_min()?));
      let lng_min = php::num(php::to_float(&place_rules::lng_min()?));
      let lat_max = php::num(php::to_float(&place_rules::lat_max()?));
      let lng_max = php::num(php::to_float(&place_rules::lng_max()?));

      let response = client::post("https://places.googleapis.com/v1/places:searchText")
        .timeout(5.seconds())
        .headers([
          ("X-Goog-Api-Key", key.as_str()),
          ("X-Goog-FieldMask", "places.displayName,places.formattedAddress,places.location"),
        ])
        .json(json!({
          "textQuery": query,
          "languageCode": "ar",
          "regionCode": region_code,
          "locationBias": { "rectangle": {
            "low": { "latitude": lat_min, "longitude": lng_min },
            "high": { "latitude": lat_max, "longitude": lng_max },
          }},
          "maxResultCount": 5,
        }))
        .await?;

      Ok::<_, laravel::Error>(response)
    }
    .await;
    let Ok(response) = response else {
      return Ok(json!([]));
    };

    if !response.successful() {
      // failures are not remembered so a transient error does not stick for a day
      return Ok(json!([]));
    }

    // Keep only results with a name and a position, then type each field:
    // Google's coordinates are numbers, and the contract says so.
    // PORT NOTE: `$response->json('places') ?? []` then `collect(..)`: a body that is not JSON reads as null, as PHP
    // `json()` gave, a list gives its items and a map its values. A scalar has no `displayName`, so the filter drops
    // it in PHP and here it is never iterated.
    let body = response.json::<Value>().unwrap_or(Value::Null);
    let places: Vec<&Value> = match body.get("places") {
      Some(Value::Array(places)) => places.iter().collect(),
      Some(Value::Object(places)) => places.values().collect(),
      _ => Vec::new(),
    };
    let suggestions = Value::Array(
      places
        .into_iter()
        .filter(|p| {
          p.pointer("/displayName/text")
            .is_some_and(|text| !text.is_null() && text.as_str() != Some(""))
            && p.pointer("/location/latitude").is_some_and(|latitude| !latitude.is_null())
            && p.pointer("/location/longitude").is_some_and(|longitude| !longitude.is_null())
        })
        .map(|p| {
          json!({
            "name": php::value_to_string(&p["displayName"]["text"]),
            "address": php::value_to_string(&p["formattedAddress"]),
            "lat": php::num(php::value_to_float(&p["location"]["latitude"])),
            "lng": php::num(php::value_to_float(&p["location"]["longitude"])),
          })
        })
        .collect(),
    );
    cache::put(&cache_key, &suggestions, Self::REMEMBER_SECONDS.seconds()).await?;

    Ok(suggestions)
  }

  /// Whether the query has a remembered answer: a lookup that succeeded, even
  /// with no match. A failed lookup is never remembered.
  pub async fn remembers(&self, query: &str) -> laravel::Result<bool> {
    let key = {
      let config = laravel::config();
      let services = config.section::<Services>();
      services.google_places_key.clone()
    };

    Ok(
      key.as_deref().is_some_and(php::truthy_str)
        && cache::get::<Value>(&Self::cache_key(&Self::normalized(query)))
          .await?
          .is_some_and(|suggestions| suggestions.is_array() || suggestions.is_object()),
    )
  }

  // one cache entry per query, not per spelling of it: case and spacing
  // variants of a query must not each cost a paid call
  fn normalized(query: &str) -> String {
    php::trim(&php::preg_replace(&SPACES, query, " ")).to_owned()
  }

  // PORT NOTE: `to_lowercase` knows 97 newer case pairs than `mb_strtolower` (foundation.md section 11), so two
  // queries that differ only in one of them share a cache entry here where PHP kept two.
  fn cache_key(query: &str) -> String {
    format!("places:geo:{}", php::md5_hex(query.to_lowercase()))
  }
}

// PORT STATUS
//   source:     app/Services/Places/PlaceGeocoder.php (110 lines)
//   confidence: high
//   todos:      0
//   notes:      #[singleton] unit struct (PlacesBudget is the module places_budget), handler takes Inject<PlaceGeocoder>; suggest(&self, &str) -> laravel::Result<Value> (a JSON list, cached as a Value for 86400 s), remembers(&self, &str) -> laravel::Result<bool>; the key is Services::google_places_key read by PHP truthiness; places_budget::allow() errors propagate as in PHP, every error inside the request block answers [] (the catch), a missing country_code included (read with get, Err as PHP's undefined key); floats of the body and of each suggestion go through php::num; the whitespace pattern adds U+180E (PORT NOTE); cache_key lowercases with to_lowercase, 97 newer case pairs than mb_strtolower (PORT NOTE); not from verified.md: client::post(..).json(..) and .headers([..]) (client/pending.rs:375, 274), cache::get::<Value>, an async block as the try, Value::pointer
//   review:     2 fixed, 0 rejected
