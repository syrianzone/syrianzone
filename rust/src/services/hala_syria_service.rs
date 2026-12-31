//! PORT NOTE: a `#[singleton]` because the PHP class has a constructor and properties (DECISIONS.md, Structure).
//! `SyncHalaSyriaHotels` takes it as `Inject<HalaSyriaService>`. `MAP_CACHE_KEY` is an associated constant and the
//! static `forgetMapCache` is the associated `HalaSyriaService::forget_map_cache()`, as in place_moderation_service.rs.

use laravel::cache;
use laravel::config::Section;
use laravel::container::singleton;
use laravel::http::client;
use laravel::model::create;
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};

use crate::config::services::Services;
use crate::models::hotel::Hotel;
use crate::support::php;

pub struct HalaSyriaService {
  api_key: String,
  base_url: String,
}

/// PHP `__construct()`: the container builds the service once.
///
/// PORT NOTE: source looks wrong: PHP assigned `config('services.halasyria.api_key')` to a `string` property, so an
/// unset HALASYRIA_API was a TypeError when the container built the service, and `hotels:sync` never printed its
/// "not configured" line. The env layer reads an empty value as unset (config/services.rs), so the two cases are
/// one here, and both give '' as an empty HALASYRIA_API gave in PHP.
#[singleton]
async fn construct(services: Section<Services>) -> laravel::Result<HalaSyriaService> {
  Ok(HalaSyriaService {
    api_key: services.halasyria_api_key.clone().unwrap_or_default(),
    base_url: services.halasyria_base_url.clone(),
  })
}

impl HalaSyriaService {
  pub fn is_configured(&self) -> bool {
    // PHP `!empty($s)`: '' and '0' are empty.
    php::truthy_str(&self.api_key)
  }

  // Hard page cap so a misbehaving upstream that ignores `offset` cannot
  // spin this loop forever.
  const MAX_PAGES: usize = 50;

  /// The public hotel map payload. This service owns the hotel rows, so it owns
  /// the cache key and the one way to drop it; the map endpoint reads under the
  /// same constant.
  pub const MAP_CACHE_KEY: &'static str = "hotels:map";

  /// PORT NOTE: PHP returned the decoded hotels as an array. Each is a `serde_json::Value` here, read by `sync`.
  pub async fn fetch_all(&self) -> laravel::Result<Vec<Value>> {
    if !self.is_configured() {
      return Ok(Vec::new());
    }

    let mut hotels: Vec<Value> = Vec::new();
    let mut offset: usize = 0;
    let limit: usize = 100;

    for _page in 0..Self::MAX_PAGES {
      // TODO(port): `headers` with a JSON query is not in verified.md (client pending.rs:274, 338). PHP encoded the
      // query as RFC 3986 (`select=%2A`), reqwest writes `select=*`. PostgREST reads both the same.
      let response = client::get(format!("{}/hotels", self.base_url))
        .headers([("apikey", self.api_key.clone()), ("Authorization", format!("Bearer {}", self.api_key))])
        .timeout(15.seconds())
        .query(json!({
          "select": "*",
          "visible": "eq.true",
          "limit": limit,
          "offset": offset,
        }))
        .await?;

      // A failed fetch must be distinguishable from an empty result set:
      // treating it as [] made the scheduled sync log success while data
      // silently went stale.
      if !response.successful() {
        tracing::error!("HalaSyria API returned status {}", response.status().as_u16());
        return Err(laravel::Error::msg(format!(
          "HalaSyria API request failed with status {}",
          response.status().as_u16()
        )));
      }

      // PHP `$response->json()` is null for a body that is not JSON.
      // PORT NOTE: a JSON object counts its values as hotels. PHP `array_merge` kept its keys, so a key repeated on a
      // later page replaced a hotel there. The REST API answers a list.
      let batch: Vec<Value> = match response.json::<Value>().unwrap_or(Value::Null) {
        Value::Array(batch) if !batch.is_empty() => batch,
        Value::Object(batch) if !batch.is_empty() => batch.into_iter().map(|(_, hotel)| hotel).collect(),
        _ => break,
      };

      let count = batch.len();
      hotels.extend(batch);
      offset += limit;

      if count < limit {
        break;
      }
    }

    Ok(hotels)
  }

  pub async fn sync(&self) -> laravel::Result<i64> {
    if !self.is_configured() {
      tracing::warn!("HalaSyria API key not configured, skipping hotel sync");
      return Ok(0);
    }

    let remote_hotels = self.fetch_all().await?;
    if remote_hotels.is_empty() {
      // Genuinely empty upstream: prune nothing and sync nothing, but make it
      // visible: an unexpectedly empty catalog usually means an API change.
      tracing::warn!("HalaSyria API returned zero hotels, skipping sync/prune");
      return Ok(0);
    }

    let mut synced = 0;
    // PORT NOTE: whole seconds. PHP wrote `last_synced_at` and bound `$now` in the prune below with the date format
    // `Y-m-d H:i:s`, so both dropped the fraction. The model drops it on the write here, and a prune bound with a
    // fraction would delete every row that this run wrote.
    let now = Timestamp::from_second(laravel::now().timestamp().as_second())?;

    for remote in &remote_hotels {
      let slug = field(remote, "slug").filter(|slug| php::truthy(slug));
      let city_slug = field(remote, "city_slug").filter(|city_slug| php::truthy(city_slug));
      let (Some(slug), Some(city_slug)) = (slug, city_slug) else {
        continue;
      };
      let slug = php::value_to_string(slug);
      let city_slug = php::value_to_string(city_slug);

      let source_url = format!("https://halasyria.com/hotels/{city_slug}/{slug}");

      // PORT NOTE: PDO bound each decoded value as it came, and the column coerced it. Here each value is cast to the
      // field type: a text column takes `(string)`, a flag `(bool)`, and an integer or a DECIMAL column the value that
      // PDO sent, read as MySQL's strict mode read it. A row without `id` was an undefined key, an ErrorException, in
      // PHP.
      let Some(hala_syria_id) = field(remote, "id") else {
        return Err(laravel::Error::msg("Undefined array key \"id\""));
      };
      let hala_syria_id = php::value_to_string(hala_syria_id);
      let name = field(remote, "name").map_or_else(String::new, php::value_to_string);
      let name_ar = field(remote, "name_ar").map(php::value_to_string);
      let city = field(remote, "city").map_or_else(String::new, php::value_to_string);
      let city_ar = field(remote, "city_ar").map(php::value_to_string);
      let lat = decimal(field(remote, "lat").unwrap_or(&Value::from(0)))?;
      let lng = decimal(field(remote, "lng").unwrap_or(&Value::from(0)))?;
      let star_rating = field(remote, "star_rating").map(integer).transpose()?;
      let rating = field(remote, "rating").map(decimal).transpose()?;
      let review_count = field(remote, "review_count").map_or(Ok(0), integer)?;
      let now_show_rate = field(remote, "now_show_rate").map(decimal).transpose()?;
      let currency = field(remote, "currency").map_or_else(|| "USD".to_owned(), php::value_to_string);
      let address = field(remote, "address").map(php::value_to_string);
      let address_ar = field(remote, "address_ar").map(php::value_to_string);
      let phone = field(remote, "phone").map(php::value_to_string);
      let email = field(remote, "email").map(php::value_to_string);
      let description = field(remote, "description").map(php::value_to_string);
      let description_ar = field(remote, "description_ar").map(php::value_to_string);
      let images = field(remote, "images").cloned();
      let has_restaurant = field(remote, "has_restaurant").is_some_and(php::truthy);
      let has_swimming_pool = field(remote, "has_swimming_pool").is_some_and(php::truthy);
      let has_spa = field(remote, "has_spa").is_some_and(php::truthy);
      let has_fitness_center = field(remote, "has_fitness_center").is_some_and(php::truthy);
      let has_parking = field(remote, "has_parking").is_some_and(php::truthy);
      let has_airport_shuttle = field(remote, "has_airport_shuttle").is_some_and(php::truthy);
      let has_bar = field(remote, "has_bar").is_some_and(php::truthy);
      let has_room_service = field(remote, "has_room_service").is_some_and(php::truthy);

      // TODO(port): unverified, `update_or_create` is in verified.md 11.5 with one field and `..`. These fields are
      // locals in shorthand, `Option<T>` locals on the nullable columns and a `Timestamp` on `Option<Timestamp>`
      // (FillValue for T and for Option<T>, database model/write.rs:106, 118).
      Hotel::update_or_create(
        Hotel::hala_syria_id.eq(&hala_syria_id),
        create!(Hotel {
          name,
          name_ar,
          city,
          city_ar,
          city_slug,
          slug,
          lat,
          lng,
          star_rating,
          rating,
          review_count,
          now_show_rate,
          currency,
          address,
          address_ar,
          phone,
          email,
          description,
          description_ar,
          images,
          has_restaurant,
          has_swimming_pool,
          has_spa,
          has_fitness_center,
          has_parking,
          has_airport_shuttle,
          has_bar,
          has_room_service,
          source_url,
          last_synced_at: now,
          ..
        }),
      )
      .await?;
      synced += 1;
    }

    // Reconcile deletions: anything the upstream no longer returns was not
    // touched this run (its last_synced_at predates it), so remove it.
    Hotel::query().filter(Hotel::last_synced_at.lt(now)).delete().await?;

    Self::forget_map_cache().await?;

    Ok(synced)
  }

  /// Drop the cached map payload after the roster changed.
  pub async fn forget_map_cache() -> laravel::Result<()> {
    cache::forget(Self::MAP_CACHE_KEY).await?;

    Ok(())
  }
}

// ***** PHP reads of a decoded hotel (no PHP source) *****

/// `$remote[$key] ?? ..`: the value, or `None` for a missing key, a `null`, or a hotel that is not an array.
fn field<'a>(remote: &'a Value, key: &str) -> Option<&'a Value> {
  remote.get(key).filter(|value| !value.is_null())
}

/// An integer column from a decoded value: PDO sent an integer as it was and a float as its text with 14 significant
/// digits, and MySQL rounded a fraction half away from zero (`4.5` is 5). A text that is not a number fails, as
/// MySQL's strict mode refused it.
fn integer(value: &Value) -> laravel::Result<i64> {
  if let Some(whole) = value.as_i64() {
    return Ok(whole);
  }

  let text = match value {
    Value::Bool(flag) => return Ok(i64::from(*flag)),
    Value::Number(_) => php::float_str(php::value_to_float(value)),
    other => php::value_to_string(other),
  };

  match text.parse::<f64>() {
    Ok(number) if number.is_finite() => Ok(number.round() as i64),
    _ => Err(laravel::Error::msg(format!("Incorrect integer value: '{text}'"))),
  }
}

/// A DECIMAL column from a decoded value: PDO sent a float as its text with 14 significant digits, and an integer or
/// a text as it was. A text that is not a number fails, as MySQL's strict mode refused it.
fn decimal(value: &Value) -> laravel::Result<Decimal> {
  let text = match value {
    Value::Number(number) if !number.is_i64() && !number.is_u64() => php::float_str(php::value_to_float(value)),
    other => php::value_to_string(other),
  };

  Ok(text.parse::<Decimal>()?)
}

// PORT STATUS
//   source:     app/Services/HalaSyriaService.php (162 lines)
//   confidence: medium
//   todos:      2
//   notes:      #[singleton] struct with private api_key and base_url, built by the #[singleton] async fn construct(Section<Services>) (verified.md 14.1); is_configured(&self) -> bool, fetch_all(&self) -> laravel::Result<Vec<Value>>, sync(&self) -> laravel::Result<i64>, the associated async fn forget_map_cache() -> laravel::Result<()> and pub const MAP_CACHE_KEY (&'static str) for HotelDirectory; MAX_PAGES is a private usize const; last_synced_at and the prune bound are cut to whole seconds; each remote value goes through php::value_to_string, truthy or the private integer() and decimal(), which read a number as MySQL strict mode did (integer() rounds a fraction half away from zero, both fail on a text that is not a number); not from verified.md: Section<Services> fields from config/services.rs, client headers([..]) and query(json!), response.json::<Value>(), Timestamp::from_second (as the green place_image_service.rs), lt on an Option<Timestamp> column (ComparableTo<Option<T>> for T, database model/column.rs:638), query delete (verified 11.5), str::parse::<Decimal> (as the green http/handlers/place.rs)
//   review:     2 fixed, 0 rejected
