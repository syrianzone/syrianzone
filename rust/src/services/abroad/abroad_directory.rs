//! The one reader of the Syrians-abroad directory. The pages, the public API
//! and the share previews all take their rows from here, so they cannot
//! disagree. Only active rows are public; an empty table is an empty directory.
//!
//! PORT NOTE: the class has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure). The PHP array shapes are the structs `Country`, `Resource`, `Channel` and `CountryWithResources`, with
//! the fields in the PHP key order. Dates are `String` fields, so the cached `Snapshot` reads back (foundation.md
//! section 5, the cache).

use std::collections::HashMap;

use laravel::cache;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::models::abroad_country::AbroadCountry;
use crate::models::abroad_resource::AbroadResource;
use crate::services::abroad::abroad_rules::PublicResourceIndexInput;
use crate::support::arabic_search;
use crate::support::php;

pub const CACHE_KEY: &str = "abroad:public_v1";

const CACHE_SECONDS: i64 = 300;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Country {
  pub slug: String,
  pub iso2: String,
  pub name_ar: String,
  pub name_en: String,
  pub resource_count: i64,
  pub mission_count: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Channel {
  pub platform: String,
  pub url: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Resource {
  pub slug: String,
  pub country: Option<String>,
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
  pub verified_at: String,
  pub verified_via: String,
}

/// `[...$country, 'resources' => ..]` of `countryWithResources`.
#[derive(Clone, Debug, Serialize)]
pub struct CountryWithResources {
  #[serde(flatten)]
  pub country: Country,
  pub resources: Vec<Resource>,
}

#[derive(Serialize, Deserialize)]
struct Snapshot {
  countries: Vec<Country>,
  resources: Vec<Resource>,
}

#[derive(Default)]
struct Counts {
  resources: i64,
  missions: i64,
}

pub async fn forget_cache() -> laravel::Result<()> {
  cache::forget(CACHE_KEY).await?;

  Ok(())
}

/// Active host countries in display order, with how many resources and
/// Syrian missions each one lists.
pub async fn countries() -> laravel::Result<Vec<Country>> {
  Ok(snapshot().await?.countries)
}

/// One active country by its slug, or null.
pub async fn country(slug: &str) -> laravel::Result<Option<Country>> {
  for country in countries().await? {
    if country.slug == slug {
      return Ok(Some(country));
    }
  }

  Ok(None)
}

/// Active resources in display order. `country` is a country slug, `global`
/// for the resources that apply in every country, or null for all of them.
pub async fn resources(country: Option<&str>) -> laravel::Result<Vec<Resource>> {
  let all = snapshot().await?.resources;

  let Some(country) = country else {
    return Ok(all);
  };

  let wanted = if country == "global" { None } else { Some(country) };

  Ok(all.into_iter().filter(|r| r.country.as_deref() == wanted).collect())
}

/// One active country with the resources listed for it, or null.
pub async fn country_with_resources(slug: &str) -> laravel::Result<Option<CountryWithResources>> {
  let country = country(slug).await?;

  Ok(match country {
    None => None,
    Some(country) => Some(CountryWithResources {
      country,
      resources: resources(Some(slug)).await?,
    }),
  })
}

/// Resources matching every given filter: a country slug (or `global`), a
/// kind, a topic, a language, and free text over the names, publisher and
/// description (Arabic spelling variants fold together).
///
/// PORT NOTE: the PHP `$filters` array is the validated `AbroadRules::publicResourceIndex()` at both call sites
/// (`AbroadApiController::resources`, `ListAbroadResourcesTool::run`), so the argument is that input struct.
///
/// TODO(port): on the HTTP path PHP got every value after `TrimStrings` (`Str::trim`) and
/// `ConvertEmptyStringsToNull`. `strict_query` gives the rules such a copy, but the struct it returns has only the
/// framework's trim, which keeps U+200B, U+200F, U+FEFF and the like (foundation.md section 7). So
/// `abroad_api::resources` must pass `country`, `kind`, `topic`, `language` and `q` through `php::str_trim`, with
/// `""` as `None`, before it calls this. Not here: the MCP tool reads raw arguments, which PHP did not trim either.
pub async fn search(filters: &PublicResourceIndexInput) -> laravel::Result<Vec<Resource>> {
  let kind = filters.kind.as_deref();
  let topic = filters.topic.as_deref();
  let language = filters.language.as_deref();
  let q = php::trim(filters.q.as_deref().unwrap_or(""));
  let needle = if q.is_empty() { None } else { Some(arabic_search::fold(q)) };

  let mut matches = Vec::new();
  for r in resources(filters.country.as_deref()).await? {
    if kind.is_some_and(|kind| r.kind != kind) {
      continue;
    }
    if topic.is_some_and(|topic| !r.topics.iter().any(|item| item == topic)) {
      continue;
    }
    if language.is_some_and(|language| !r.languages.iter().any(|item| item == language)) {
      continue;
    }
    if let Some(needle) = &needle {
      let haystack = [
        Some(r.name_ar.as_str()),
        r.name_original.as_deref(),
        r.publisher.as_deref(),
        Some(r.description_ar.as_str()),
      ]
      .into_iter()
      .flatten()
      .filter(|part| php::truthy_str(part))
      .collect::<Vec<_>>()
      .join(" ");
      if !arabic_search::fold(&haystack).contains(needle.as_str()) {
        continue;
      }
    }
    matches.push(r);
  }

  Ok(matches)
}

/// The most recent date any listed resource was checked, as YYYY-MM-DD.
pub async fn last_verified_at() -> laravel::Result<Option<String>> {
  let dates = snapshot().await?.resources.into_iter().map(|r| r.verified_at);

  Ok(dates.max())
}

async fn snapshot() -> laravel::Result<Snapshot> {
  // TODO(port): verified.md 14.2 has only `async || query.await`. This closure uses `?` and ends in `Ok(..)`, which
  // no probe compiled. If inference fails, end it with `Ok::<Snapshot, laravel::Error>(..)`.
  cache::remember(CACHE_KEY, CACHE_SECONDS.seconds(), async || {
    let countries = AbroadCountry::query()
      .filter(AbroadCountry::scope_active())
      .scope(AbroadCountry::scope_ordered)
      .get()
      .await?;
    let slug_by_id: HashMap<i64, String> = countries.iter().map(|c| (c.id, c.slug.clone())).collect();

    let resources: Vec<Resource> = AbroadResource::query()
      .filter(AbroadResource::scope_active())
      .scope(AbroadResource::scope_ordered)
      .get()
      .await?
      .iter()
      // A resource whose country is inactive is not public either.
      .filter(|r| r.abroad_country_id.is_none_or(|id| slug_by_id.contains_key(&id)))
      .map(|r| present(r, r.abroad_country_id.and_then(|id| slug_by_id.get(&id).cloned())))
      .collect();

    let mut counts: HashMap<&str, Counts> = HashMap::new();
    for resource in &resources {
      let Some(country) = resource.country.as_deref() else {
        continue;
      };
      let count = counts.entry(country).or_default();
      count.resources += 1;
      if resource.kind == "mission" {
        count.missions += 1;
      }
    }

    let countries = countries
      .iter()
      .map(|c| Country {
        slug: c.slug.clone(),
        iso2: c.iso2.clone(),
        name_ar: c.name_ar.clone(),
        name_en: c.name_en.clone(),
        resource_count: counts.get(c.slug.as_str()).map_or(0, |count| count.resources),
        mission_count: counts.get(c.slug.as_str()).map_or(0, |count| count.missions),
      })
      .collect();

    Ok(Snapshot { countries, resources })
  })
  .await
}

fn present(r: &AbroadResource, country_slug: Option<String>) -> Resource {
  let mut channels = Vec::new();
  for channel in r.channels.as_ref().map(items).unwrap_or_default() {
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

  Resource {
    slug: r.slug.clone(),
    country: country_slug,
    kind: r.kind.clone(),
    name_ar: r.name_ar.clone(),
    name_original: r.name_original.clone(),
    name_original_lang: r.name_original_lang.clone(),
    publisher: r.publisher.clone(),
    url: r.url.clone(),
    languages: items(&r.languages).into_iter().map(php::value_to_string).collect(),
    topics: items(&r.topics).into_iter().map(php::value_to_string).collect(),
    description_ar: r.description_ar.clone(),
    channels,
    internal_path: r.internal_path.clone(),
    sensitive: r.sensitive,
    source_url: r.source_url.clone(),
    verified_at: php::to_date_string(&r.verified_at),
    verified_via: r.verified_via.clone(),
  }
}

// ***** PHP array idioms over a JSON column (no PHP source) *****

/// What `foreach` and `array_map` visit in an `array` cast: the items of a list, or the values of a map. A `null`
/// is no item (`?? []`).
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
//   source:     app/Services/Abroad/AbroadDirectory.php (206 lines)
//   confidence: medium
//   todos:      2
//   notes:      a module of async free functions, each returns laravel::Result; array shapes are the structs Country, Resource, Channel, CountryWithResources (serde flatten); search takes &abroad_rules::PublicResourceIndexInput and compares the values as they come, so abroad_api::resources must php::str_trim them first (TODO on search); the cached Snapshot derives Serialize and Deserialize with String dates; the cache::remember closure uses ? and Ok(..), which no probe compiled (TODO on snapshot); forms not in verified.md but read in the source: .scope(Model::scope_ordered) then .get() (database db/builder.rs:703, docs/models.md#scopes), CACHE_SECONDS.seconds() on an i64 const (jiff ToSpan for i64, in the prelude), php::to_date_string on a civil Date (impl PhpDate for Date, support/php/date.rs:258), let chains and Option::is_none_or (Cargo.toml rust-version 1.99, edition 2024).
//   review:     4 fixed, 2 rejected
