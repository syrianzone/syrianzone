//! The published species of the wildlife guide (the `wildlife_species` table),
//! and the props of `/wild` and `/wild/{slug}` built from them, so each page
//! receives only what it renders instead of the whole guide shipping in the
//! JavaScript bundle. Drafts and hidden species never reach this module's
//! callers: the pages, share cards, sitemaps and governorate pages.
//!
//! PORT NOTE: the PHP class is final, has no constructor and no state, so it is a module of free functions
//! (DECISIONS.md, Structure). Every public function but `card` reads the cache, so it is async and returns
//! `laravel::Result`. A species record stays a `serde_json::Value`, the PHP `array<string, mixed>`. The fixed outer
//! shapes are the structs `Hub`, `HubStats`, `SpeciesPage` and `GovernorateSpecies`, with the fields in the PHP key
//! order.
//!
//! PORT NOTE: PHP read `$species['slug']` and the other record keys without a guard. A missing key was an
//! `ErrorException` there (Laravel turns the warning into one). Here `species["slug"]` is `null`. `WildlifeRules`
//! holds every published record to the shape, so no stored record has a missing key.

use std::collections::HashSet;

use laravel::cache;
use laravel::prelude::*;
use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::models::wildlife_species::WildlifeSpecies;
use crate::services::wildlife::wildlife_rules;
use crate::support::arabic_search;
use crate::support::facts;
use crate::support::php;

/// How many other species a species page links to.
const RELATED: usize = 3;

const THREATENED: &[&str] = wildlife_rules::THREATENED;

const GONE: &[&str] = wildlife_rules::GONE;

/// The cached list lives under a key that names a generation, and every
/// write starts a new generation after it commits (forget()). A reader that
/// queried the old rows just before a write cannot overwrite the new list:
/// it fills the old generation's key, which no one reads any more. The
/// lifetime only bounds how long such a dead entry lingers.
const GENERATION_KEY: &str = "wildlife:published:generation";

const CACHE_TTL: i64 = 86400;

/// PHP `array{species: list<..>, stats: array{total: int, threatened: int, sources: int}, sources: list<array{title:
/// string, url: string}>}`, the return of `forHub` and `filteredHub`.
#[derive(Clone, Debug, Serialize)]
pub struct Hub {
  pub species: Vec<Value>,
  pub stats: HubStats,
  pub sources: Vec<Value>,
}

#[derive(Clone, Debug, Serialize)]
pub struct HubStats {
  pub total: usize,
  pub threatened: usize,
  pub sources: usize,
}

/// PHP `array{species: array{..}, related: list<..>}`, the return of `forSpecies`.
#[derive(Clone, Debug, Serialize)]
pub struct SpeciesPage {
  pub species: Value,
  pub related: Vec<Value>,
}

/// PHP `array{slug: string, nameAr: string, group: string, syriaStatus: string, historical: bool, url: string}`.
#[derive(Clone, Debug, Serialize)]
pub struct GovernorateSpecies {
  pub slug: String,
  #[serde(rename = "nameAr")]
  pub name_ar: String,
  pub group: String,
  #[serde(rename = "syriaStatus")]
  pub syria_status: String,
  pub historical: bool,
  pub url: String,
}

/// Every public species record, in the guide's order.
pub async fn all() -> laravel::Result<Vec<Value>> {
  // PORT NOTE: `Cache::rememberForever` has no counterpart (verified.md 14.2). The generation key lives 365 days, and
  // an expired generation key only causes one rebuild (services.md 4.1).
  let generation: String = cache::remember(GENERATION_KEY, 365.days(), async || {
    Ok::<_, laravel::Error>(laravel::str::uuid().to_string())
  })
  .await?;

  cache::remember(&format!("wildlife:published:{generation}"), CACHE_TTL.seconds(), async || {
    // PERF(port): `->get(['record'])` read one column. The model query reads every column.
    // PORT NOTE: `is_not_null()` is on every `Column<M, Option<T>>` (laravel-rust-database model/column.rs:288 to
    // 297). verified.md has it only on an `Option<Date>` column.
    let rows = WildlifeSpecies::query()
      .filter(WildlifeSpecies::record.is_not_null())
      .filter(WildlifeSpecies::is_hidden.eq(false))
      .order_by(WildlifeSpecies::position)
      .order_by(WildlifeSpecies::id)
      .get()
      .await?;

    // PORT NOTE: source looks wrong, a record that is a stored JSON `null` or a JSON scalar fails the whole list. It
    // passes `whereNotNull` (here it reads as `Some(Value::Null)`, models/wildlife_species.rs), and the `array` return
    // type of the PHP closure refused it with a TypeError. Nothing is cached then, as in PHP.
    let mut records: Vec<Value> = Vec::new();
    for species in rows {
      match species.record {
        Some(record @ (Value::Array(_) | Value::Object(_))) => records.push(record),
        _ => return Err(laravel::Error::msg("Return value must be of type array")),
      }
    }

    Ok::<_, laravel::Error>(records)
  })
  .await
}

/// Called after a write commits: later reads use a fresh generation.
pub async fn forget() -> laravel::Result<()> {
  // PORT NOTE: `Cache::forever` is a put with a lifetime of 365 days (services.md 4.1). `cache::put` takes any
  // `impl Serialize` value (laravel-rust-cache cache.rs:399). verified.md passes a `&String` and a `json!` value.
  cache::put(GENERATION_KEY, laravel::str::uuid().to_string(), 365.days()).await?;

  Ok(())
}

pub async fn find(slug: &str) -> laravel::Result<Option<Value>> {
  for species in all().await? {
    if species.get("slug").and_then(Value::as_str) == Some(slug) {
      return Ok(Some(species));
    }
  }

  Ok(None)
}

/// The hub: a card per species, the headline counts and the main references.
///
/// The shape is the documented contract of the public API too (see
/// DocumentedArrayShapeExtension); WildlifeRules holds every record to it.
pub async fn for_hub() -> laravel::Result<Hub> {
  let all = all().await?;
  let mut urls: HashSet<String> = HashSet::new();
  for species in &all {
    for source in values(&species["sources"]) {
      urls.insert(php::value_to_string(&source["url"]));
    }
  }

  Ok(Hub {
    species: all.iter().map(card).collect(),
    stats: HubStats {
      total: all.len(),
      threatened: all
        .iter()
        .filter(|s| s["iucn"]["category"].as_str().is_some_and(|category| THREATENED.contains(&category)))
        .count(),
      sources: urls.len(),
    },
    sources: values(&facts::json("wildlife")?["meta"]["sources"]).into_iter().cloned().collect(),
  })
}

/// The hub with its species cards narrowed for the public API: by group,
/// by status (the Red List category or the status in Syria), and by an
/// Arabic-folded search over the names. The counts and sources stay whole.
// PORT NOTE: the PHP defaults `''` of the three arguments have no counterpart: a caller passes `""`.
pub async fn filtered_hub(query: &str, group: &str, status: &str) -> laravel::Result<Hub> {
  let mut hub = for_hub().await?;
  let folded = arabic_search::fold(query);

  hub.species.retain(|card| {
    if !group.is_empty() && card["group"].as_str() != Some(group) {
      return false;
    }
    if !status.is_empty() && card["iucn"]["category"].as_str() != Some(status) && card["syriaStatus"].as_str() != Some(status) {
      return false;
    }
    if folded.is_empty() {
      return true;
    }

    arabic_search::fold(
      &[
        php::value_to_string(&card["slug"]),
        php::value_to_string(&card["nameAr"]),
        values(&card["altNamesAr"])
          .into_iter()
          .map(php::value_to_string)
          .collect::<Vec<String>>()
          .join(" "),
        php::value_to_string(&card["nameEn"]),
        php::value_to_string(&card["scientific"]),
        card.get("subspecies").map(php::value_to_string).unwrap_or_default(),
      ]
      .join(" "),
    )
    .contains(folded.as_str())
  });

  Ok(hub)
}

/// One species page: the full record and the cards of the species it links to.
pub async fn for_species(slug: &str) -> laravel::Result<Option<SpeciesPage>> {
  let Some(species) = find(slug).await? else {
    return Ok(None);
  };

  let related = related(&species).await?.iter().map(card).collect();

  Ok(Some(SpeciesPage { species, related }))
}

/// The species with a documented record in a governorate, for its page.
pub async fn for_governorate(governorate_id: &str) -> laravel::Result<Vec<GovernorateSpecies>> {
  let mut matched = Vec::new();
  for species in all().await? {
    let governorates = species.get("governorates").filter(|governorates| !governorates.is_null());
    if !governorates.is_some_and(|governorates| values(governorates).into_iter().any(|id| id.as_str() == Some(governorate_id))) {
      continue;
    }
    matched.push(GovernorateSpecies {
      slug: php::value_to_string(&species["slug"]),
      name_ar: php::value_to_string(&species["nameAr"]),
      group: php::value_to_string(&species["group"]),
      syria_status: php::value_to_string(&species["syriaStatus"]),
      historical: species["syriaStatus"].as_str().is_some_and(|status| GONE.contains(&status)),
      url: format!("/wild/{}", php::value_to_string(&species["slug"])),
    });
  }

  Ok(matched)
}

/// What a card in a grid needs, and nothing more.
pub fn card(species: &Value) -> Value {
  let mut card = Map::new();
  card.insert("slug".to_owned(), species["slug"].clone());
  card.insert("nameAr".to_owned(), species["nameAr"].clone());
  card.insert(
    "altNamesAr".to_owned(),
    species
      .get("altNamesAr")
      .filter(|names| !names.is_null())
      .cloned()
      .unwrap_or_else(|| json!([])),
  );
  card.insert("nameEn".to_owned(), species["nameEn"].clone());
  card.insert("scientific".to_owned(), species["scientific"].clone());
  card.insert("subspecies".to_owned(), species["subspecies"].clone());
  card.insert("group".to_owned(), species["group"].clone());
  card.insert("iucn".to_owned(), json!({ "category": species["iucn"]["category"] }));
  card.insert("syriaStatus".to_owned(), species["syriaStatus"].clone());
  card.insert(
    "image".to_owned(),
    json!({
      "commonsFile": species["image"]["commonsFile"],
      "r2Key": species["image"]["r2Key"],
    }),
  );
  // `array_filter` with `$v !== null`: only the top level, so a null `r2Key` stays.
  card.retain(|_, v| !v.is_null());

  Value::Object(card)
}

/// The species that follow this one in its group, wrapping round, so every
/// page in a group is linked from others instead of all linking to its
/// first few; topped up from the other groups when the group is small.
async fn related(species: &Value) -> laravel::Result<Vec<Value>> {
  let all = all().await?;
  let index = all.iter().filter_map(|other| other.get("slug")).position(|slug| *slug == species["slug"]);
  // PORT NOTE: `array_search` gives `false` when the list changed between `find` and this read. PHP then computed
  // with it: `array_slice($all, false + 1)` is the list without its first item, and `array_slice($all, 0, false)` is
  // empty. `None` keeps that result.
  let rotated: Vec<&Value> = match index {
    Some(index) => all.iter().skip(index + 1).chain(all.iter().take(index)).collect(),
    None => all.iter().skip(1).collect(),
  };

  let same = rotated.iter().copied().filter(|o| o["group"] == species["group"]);
  let other = rotated.iter().copied().filter(|o| o["group"] != species["group"]);

  Ok(same.chain(other).take(RELATED).cloned().collect())
}

/// PORT NOTE: no PHP source. The items of a `foreach` over a decoded JSON value: the items of a list and the values
/// of a map. PORT NOTE: source threw here on a scalar or null (an `ErrorException` from `foreach`, a TypeError from
/// `implode` and `in_array`), and this gives no items. `WildlifeRules` holds every published record to the shape, so
/// no stored record reaches that arm.
fn values(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

// PORT STATUS
//   source:     app/Services/Wildlife/WildlifeData.php (228 lines)
//   confidence: medium
//   todos:      0
//   notes:      module of free functions, all async and laravel::Result but card(&Value) -> Value; all() -> Vec<Value>, find(&str) -> Option<Value>, for_hub() and filtered_hub(&str, &str, &str) -> Hub, for_species(&str) -> Option<SpeciesPage>, for_governorate(&str) -> Vec<GovernorateSpecies>, forget() -> (); records and cards are serde_json::Value and the cache holds Vec<Value>; a caller passes "" where PHP used the default arguments of filteredHub; the generation key lives 365 days (no rememberForever); the model query reads whole rows (PERF); all() fails with laravel::Error::msg when a published record is a JSON null or a scalar, as the PHP TypeError did; read in the framework source and marked with a PORT NOTE at the site, not in verified.md: is_not_null() on an Option<serde_json::Value> column (database model/column.rs:288), cache::put with an owned String (cache cache.rs:399); two chained order_by are as in models/crossing.rs; Map::retain and the indexing of a &'static Value are plain serde_json; wildlife_rules::THREATENED and GONE are the consts of the other file of this unit
//   review:     3 fixed, 1 rejected
