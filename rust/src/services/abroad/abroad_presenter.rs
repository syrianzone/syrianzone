//! Canonical admin representation of Syrians-abroad countries and resources,
//! shared by the Inertia admin page, the admin JSON API, and the admin MCP tools.
//!
//! PORT NOTE: the class has no constructor and no property, so it is a module of free functions (DECISIONS.md,
//! Structure). A caller that took `AbroadPresenter $presenter` or `app(AbroadPresenter::class)` calls these
//! functions by path. The array shapes are the structs `PresentedCountry` and `PresentedResource`, with the fields in
//! the PHP key order. A channel is `abroad_directory::Channel`, the same `{platform, url}` shape.

use serde::Serialize;
use serde_json::Value;

use crate::models::abroad_country::AbroadCountry;
use crate::models::abroad_resource::AbroadResource;
use crate::services::abroad::abroad_directory::Channel;
use crate::support::php;

#[derive(Clone, Debug, Serialize)]
pub struct PresentedCountry {
  pub id: i64,
  pub slug: String,
  pub iso2: String,
  pub name_ar: String,
  pub name_en: String,
  pub sort_order: i64,
  pub is_active: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct PresentedResource {
  pub slug: String,
  pub country: Option<String>,
  pub country_name_ar: Option<String>,
  pub kind: String,
  pub name_ar: String,
  pub name_original: Option<String>,
  pub name_original_lang: Option<String>,
  pub publisher: Option<String>,
  pub url: String,
  pub languages: Vec<String>,
  pub topics: Vec<String>,
  pub description_ar: String,
  pub channels: Vec<Channel>,
  pub internal_path: Option<String>,
  pub sensitive: bool,
  pub source_url: String,
  // PORT NOTE: `verified_at?->toDateString()` is never null: the column is NOT NULL (`Date` on the model).
  pub verified_at: String,
  pub verified_via: String,
  pub link_status: Option<String>,
  pub link_http_status: Option<i64>,
  pub link_checked_at: Option<String>,
  pub sort_order: i64,
  pub is_active: bool,
}

pub fn country(country: &AbroadCountry) -> PresentedCountry {
  PresentedCountry {
    id: country.id,
    slug: country.slug.clone(),
    iso2: country.iso2.clone(),
    name_ar: country.name_ar.clone(),
    name_en: country.name_en.clone(),
    sort_order: country.sort_order,
    is_active: country.is_active,
  }
}

/// PORT NOTE: PHP `$resource->country` reads the loaded relation, or lazy-loads it. Every PHP caller loads it
/// (`AbroadService::listResources`, `findResourceOrFail`, `fresh(['country:..'])`), except the `?? $resource` fallback
/// of `fresh()`. The query below is that lazy load: a Rust relation that is not loaded panics. So the function is
/// async and returns `laravel::Result`.
pub async fn resource(resource: &AbroadResource) -> laravel::Result<PresentedResource> {
  let mut channels = Vec::new();
  for channel in resource.channels.as_ref().map(items).unwrap_or_default() {
    // `is_array($channel) && isset($channel['platform'], $channel['url'])`: a list has no such keys.
    if let Value::Object(channel) = channel
      && let (Some(platform), Some(url)) = (channel.get("platform"), channel.get("url"))
      && !platform.is_null()
      && !url.is_null()
    {
      channels.push(Channel {
        platform: php::value_to_string(platform),
        url: php::value_to_string(url),
      });
    }
  }

  let fetched_country;
  let country = match resource.country.try_loaded() {
    Some(country) => country.as_ref(),
    None => {
      fetched_country = match resource.abroad_country_id {
        Some(id) => AbroadCountry::find(id).await?,
        None => None,
      };
      fetched_country.as_ref()
    }
  };

  Ok(PresentedResource {
    slug: resource.slug.clone(),
    country: country.map(|country| country.slug.clone()),
    country_name_ar: country.map(|country| country.name_ar.clone()),
    kind: resource.kind.clone(),
    name_ar: resource.name_ar.clone(),
    name_original: resource.name_original.clone(),
    name_original_lang: resource.name_original_lang.clone(),
    publisher: resource.publisher.clone(),
    url: resource.url.clone(),
    languages: items(&resource.languages).into_iter().map(php::value_to_string).collect(),
    topics: items(&resource.topics).into_iter().map(php::value_to_string).collect(),
    description_ar: resource.description_ar.clone(),
    channels,
    internal_path: resource.internal_path.clone(),
    sensitive: resource.sensitive,
    source_url: resource.source_url.clone(),
    verified_at: php::to_date_string(&resource.verified_at),
    verified_via: resource.verified_via.clone(),
    link_status: resource.link_status.clone(),
    link_http_status: resource.link_http_status,
    link_checked_at: resource.link_checked_at.as_ref().map(php::to_iso8601_string),
    sort_order: resource.sort_order,
    is_active: resource.is_active,
  })
}

// ***** PHP array idioms over a JSON column (no PHP source) *****

/// What `foreach` and `array_map` visit in an `array` cast: the items of a list, or the values of a map. A `null`
/// is no item (`?? []`). The same reading as the private `items` of `abroad_directory.rs`.
///
/// PORT NOTE: a stored scalar was no item for `channels` (`is_array`) and a `TypeError` (a 500) for `languages` and
/// `topics`. Here it is no item for all three. A list or a map nested inside `languages`, `topics` or a channel's
/// `platform` or `url` was an "Array to string conversion" `ErrorException` (a 500) in PHP, and prints `Array` here
/// (`php::value_to_string`). `AbroadService` only stores validated lists of strings, so neither case has a row.
fn items(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(list) => list.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

// PORT STATUS
//   source:     app/Services/Abroad/AbroadPresenter.php (71 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free functions; country(&AbroadCountry) -> PresentedCountry is sync; resource(&AbroadResource) -> laravel::Result<PresentedResource> is async because it lazy-loads `country` with AbroadCountry::find when the relation is not loaded (place_presenter.rs report() form), so callers that mapped a collection await each item; channels reuse abroad_directory::Channel; forms from ported code, not verified.md: BelongsTo<Option<T>>::try_loaded() -> Option<&Option<T>> (database model/loaded.rs:438, green in the pilot as transit_presenter.rs:245 `linked_route.try_loaded().and_then(Option::as_ref)`), the lazy load in an async presenter (green in the pilot as place_presenter.rs report()), php::to_iso8601_string over Option<&Timestamp> via map (place_presenter.rs), let chains (edition 2024, as abroad_directory.rs); verified_at is a String, never null, because the column is NOT NULL (PORT NOTE).
//   review:     0 fixed, 2 rejected
