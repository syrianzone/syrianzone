//! Queries, thresholds and copy for Mishwar governorate and category hub pages
//! (`/mishwar/{governorate}` and `/mishwar/{governorate}/{category}`).
//!
//! Shared by PlaceHubController, PlaceHubPreview and SitemapBuilder so counts,
//! ordering, indexability thresholds and wording cannot drift.
//!
//! PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (DECISIONS.md, Structure).
//! `PlaceGovernorates` is a struct, so it is an `#[inject]` field (core.md section 10). Callers take it as
//! `Inject<PlaceHubService>`, or `laravel::resolve::<PlaceHubService>()`.
//!
//! PORT NOTE: the PHP payload arrays are `#[derive(Serialize)]` structs with the PHP keys in the PHP order: `Hub` and
//! its parts. The tagged array of `for_category` (`status` is `not_found`, `redirect` or `ok`) is the enum
//! `CategoryHub`.

use std::collections::HashMap;
use std::sync::Arc;

use indexmap::IndexMap;
use laravel::container::singleton;
use laravel::time::Timestamp;
use serde::Serialize;

use crate::config::places::Places;
use crate::models::place::Place;
use crate::services::places::place_directory;
use crate::services::places::place_governorates::PlaceGovernorates;
use crate::services::sitemap::sitemap_url::SitemapUrl;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::preview::arabic::{self, CountedForms};

// TODO(port): a `#[singleton]` struct with an `#[inject]` field of `Arc<T>` is core.md section 10 and the form of
// services/transit/transit_cities.rs and place_audit_service.rs, not verified.md. If CI rejects the field, drop it and
// take the service with `laravel::resolve::<PlaceGovernorates>().await?` where `self.governorates` is read.
#[singleton]
pub struct PlaceHubService {
  #[inject]
  governorates: Arc<PlaceGovernorates>,
}

/// `governorate` of a hub payload.
#[derive(Debug, Clone, Serialize)]
pub struct HubGovernorate {
  pub id: String,
  pub name_ar: String,
}

/// `category` of a category hub payload.
#[derive(Debug, Clone, Serialize)]
pub struct HubCategory {
  pub key: String,
  pub label: String,
  pub hub_title: String,
}

/// One item of `categories`: a category of the governorate with its count, and its hub URL when it has one.
#[derive(Debug, Clone, Serialize)]
pub struct HubCategoryCount {
  pub key: String,
  pub label: String,
  pub count: i64,
  pub url: Option<String>,
}

/// One item of `places` (`formatPlace`).
#[derive(Debug, Clone, Serialize)]
pub struct HubPlace {
  pub id: i64,
  pub name: String,
  pub category: String,
  pub category_label: String,
  pub description: String,
  pub thumb_url: Option<String>,
  pub photos_count: i64,
  pub saves_count: i64,
  pub url: String,
}

/// One item of `place_items`. PHP `array{name: string, path: string}`.
#[derive(Debug, Clone, Serialize)]
pub struct HubPlaceItem {
  pub name: String,
  pub path: String,
}

/// One item of `other_hubs`. PHP `array{id: string, name_ar: string, count: int, url: string}`.
#[derive(Debug, Clone, Serialize)]
pub struct OtherHub {
  pub id: String,
  pub name_ar: String,
  pub count: i64,
  pub url: String,
}

/// The hub payload of `for_governorate`, and the `data` of `for_category`.
#[derive(Debug, Clone, Serialize)]
pub struct Hub {
  pub governorate: HubGovernorate,
  pub category: Option<HubCategory>,
  pub h1: String,
  pub intro: String,
  pub description: String,
  pub total: i64,
  pub indexable: bool,
  pub map_url: String,
  pub governorate_url: String,
  pub hub_url: String,
  pub categories: Vec<HubCategoryCount>,
  pub places: Vec<HubPlace>,
  pub place_items: Vec<HubPlaceItem>,
  pub other_hubs: Vec<OtherHub>,
}

/// PHP `array{status: 'not_found'}|array{status: 'redirect', to: string}|array{status: 'ok', data: array}`.
#[derive(Debug, Clone)]
pub enum CategoryHub {
  NotFound,
  Redirect { to: String },
  Ok { data: Box<Hub> },
}

/// The count and the newest timestamp of one sitemap hub. PHP `array{count: int, lastmod: ?Carbon}`.
#[derive(Debug, Clone, Copy, Default)]
struct HubStats {
  count: i64,
  lastmod: Option<Timestamp>,
}

impl PlaceHubService {
  pub fn min_governorate_places(&self) -> i64 {
    let config = laravel::config();

    config.section::<Places>().min_governorate_places.max(1)
  }

  pub fn min_category_places(&self) -> i64 {
    let config = laravel::config();

    config.section::<Places>().min_category_places.max(1)
  }

  pub fn is_hub_category(&self, category: &str) -> laravel::Result<bool> {
    Ok(category != "other" && facts::place_category_hub_titles()?.contains_key(category))
  }

  /// Resolve `/mishwar/{governorate}` hub payload, or None when the governorate
  /// is unknown or has zero approved places (404).
  pub async fn for_governorate(&self, governorate_id: &str) -> laravel::Result<Option<Hub>> {
    let Some(gov) = facts::governorate(governorate_id)? else {
      return Ok(None);
    };

    let places = self.places_in_governorate(governorate_id).await?;
    if places.is_empty() {
      return Ok(None);
    }

    let total = places.len() as i64;
    let min_gov = self.min_governorate_places();
    let min_cat = self.min_category_places();
    let gov_name_ar = php::value_to_string(&gov["name_ar"]);
    let category_labels = self.category_labels()?;

    let mut counts: IndexMap<String, i64> = IndexMap::new();
    for place in &places {
      *counts.entry(place.category.clone()).or_insert(0) += 1;
    }

    let category_order: HashMap<String, i64> = facts::place_categories()?
      .into_iter()
      .enumerate()
      .map(|(index, key)| (key, index as i64))
      .collect();
    // PORT NOTE: `uksort` is stable in PHP 8, as `IndexMap::sort_by` is.
    counts.sort_by(|a, count_a, b, count_b| {
      count_b.cmp(count_a).then_with(|| {
        category_order
          .get(a)
          .copied()
          .unwrap_or(999)
          .cmp(&category_order.get(b).copied().unwrap_or(999))
      })
    });

    let mut categories = Vec::new();
    for (key, count) in &counts {
      let linkable = self.is_hub_category(key)? && *count >= min_cat;
      categories.push(HubCategoryCount {
        key: key.clone(),
        label: category_labels.get(key).cloned().unwrap_or_else(|| key.clone()),
        count: *count,
        url: linkable.then(|| format!("/mishwar/{governorate_id}/{key}")),
      });
    }

    // PORT NOTE: `format_place` awaits the thumb URL, so the places are formatted in a loop before the literal.
    let mut formatted_places = Vec::new();
    for place in &places {
      formatted_places.push(self.format_place(place, &category_labels).await?);
    }

    Ok(Some(Hub {
      governorate: HubGovernorate {
        id: governorate_id.to_owned(),
        name_ar: gov_name_ar.clone(),
      },
      category: None,
      h1: self.h1(&gov_name_ar, None)?,
      intro: self.intro(total, &gov_name_ar, None),
      description: self.meta_description(&places, total, &gov_name_ar, None),
      total,
      indexable: total >= min_gov,
      map_url: format!("/mishwar?gov={governorate_id}"),
      governorate_url: format!("/governorates/{governorate_id}"),
      hub_url: format!("/mishwar/{governorate_id}"),
      categories,
      places: formatted_places,
      place_items: self.item_list_entries(&places),
      other_hubs: self.other_indexable_hubs(governorate_id).await?,
    }))
  }

  /// Resolve `/mishwar/{governorate}/{category}`.
  pub async fn for_category(&self, governorate_id: &str, category: &str) -> laravel::Result<CategoryHub> {
    let gov = facts::governorate(governorate_id)?;
    let Some(gov) = gov else {
      return Ok(CategoryHub::NotFound);
    };
    if !self.is_hub_category(category)? {
      return Ok(CategoryHub::NotFound);
    }

    let all_in_gov = self.places_in_governorate(governorate_id).await?;
    if all_in_gov.is_empty() {
      return Ok(CategoryHub::NotFound);
    }

    let places: Vec<Place> = all_in_gov.into_iter().filter(|place| place.category == category).collect();
    let total = places.len() as i64;

    if total < self.min_category_places() {
      return Ok(CategoryHub::Redirect {
        to: format!("/mishwar/{governorate_id}"),
      });
    }

    let gov_name_ar = php::value_to_string(&gov["name_ar"]);
    let category_labels = self.category_labels()?;
    let category_label = category_labels.get(category).cloned().unwrap_or_else(|| category.to_owned());

    // PORT NOTE: `format_place` awaits the thumb URL, so the places are formatted in a loop before the literal.
    let mut formatted_places = Vec::new();
    for place in &places {
      formatted_places.push(self.format_place(place, &category_labels).await?);
    }

    Ok(CategoryHub::Ok {
      data: Box::new(Hub {
        governorate: HubGovernorate {
          id: governorate_id.to_owned(),
          name_ar: gov_name_ar.clone(),
        },
        category: Some(HubCategory {
          key: category.to_owned(),
          label: category_label.clone(),
          hub_title: facts::place_category_hub_titles()?
            .get(category)
            .cloned()
            .unwrap_or_else(|| category_label.clone()),
        }),
        h1: self.h1(&gov_name_ar, Some(category))?,
        intro: self.intro(total, &gov_name_ar, Some(category_label.as_str())),
        description: self.meta_description(&places, total, &gov_name_ar, Some(category_label.as_str())),
        total,
        indexable: true,
        map_url: format!("/mishwar?gov={governorate_id}"),
        governorate_url: format!("/governorates/{governorate_id}"),
        hub_url: format!("/mishwar/{governorate_id}"),
        categories: Vec::new(),
        places: formatted_places,
        place_items: self.item_list_entries(&places),
        other_hubs: self.other_indexable_hubs(governorate_id).await?,
      }),
    })
  }

  /// Sitemap entries for every indexable Mishwar governorate and category hub.
  pub async fn sitemap_hubs(&self) -> laravel::Result<Vec<SitemapUrl>> {
    let gov_by_place = self.governorates.map().await?;
    if gov_by_place.is_empty() {
      return Ok(Vec::new());
    }

    // PERF(port): `get(['id', 'category', 'updated_at', 'approved_at'])`, column list dropped: a model query selects
    // the whole row, and place_timestamp takes the model (queries.md).
    let ids: Vec<i64> = gov_by_place.keys().copied().collect();
    let places = Place::query()
      .filter(Place::status.eq("approved"))
      .filter(Place::id.is_in(&ids))
      .get()
      .await?;

    let mut gov_stats: HashMap<String, HubStats> = HashMap::new();
    let mut cat_stats: HashMap<String, HashMap<String, HubStats>> = HashMap::new();

    for place in &places {
      let Some(gov_id) = gov_by_place.get(&place.id) else {
        continue;
      };

      let ts = self.place_timestamp(place);

      let gov_stat = gov_stats.entry(gov_id.clone()).or_default();
      gov_stat.count += 1;
      gov_stat.lastmod = self.max_carbon(gov_stat.lastmod, ts);

      let category = place.category.as_str();
      if self.is_hub_category(category)? {
        let cat_stat = cat_stats.entry(gov_id.clone()).or_default().entry(category.to_owned()).or_default();
        cat_stat.count += 1;
        cat_stat.lastmod = self.max_carbon(cat_stat.lastmod, ts);
      }
    }

    let min_gov = self.min_governorate_places();
    let min_cat = self.min_category_places();
    let hub_categories: Vec<String> = facts::place_category_hub_titles()?.into_keys().collect();

    let mut ordered_govs = facts::governorates()?;
    ordered_govs.sort_by(|a, b| php::value_to_int(&a["sort_order"]).cmp(&php::value_to_int(&b["sort_order"])));

    let mut urls = Vec::new();
    for gov in &ordered_govs {
      let gov_id = php::value_to_string(&gov["id"]);
      if let Some(g) = gov_stats.get(&gov_id).filter(|g| g.count >= min_gov) {
        urls.push(SitemapUrl::new(format!("/mishwar/{gov_id}"), 0.6, "weekly", g.lastmod));
      }

      for cat_key in &hub_categories {
        let c = cat_stats.get(&gov_id).and_then(|cats| cats.get(cat_key)).filter(|c| c.count >= min_cat);
        if let Some(c) = c {
          urls.push(SitemapUrl::new(format!("/mishwar/{gov_id}/{cat_key}"), 0.6, "weekly", c.lastmod));
        }
      }
    }

    Ok(urls)
  }

  /// Approved places in one governorate, ordered by most saves first, then
  /// most recently approved.
  async fn places_in_governorate(&self, governorate_id: &str) -> laravel::Result<Vec<Place>> {
    let map = self.governorates.map().await?;
    let ids: Vec<i64> = map.iter().filter(|(_, gov)| gov.as_str() == governorate_id).map(|(id, _)| *id).collect();

    if ids.is_empty() {
      return Ok(Vec::new());
    }

    Place::query()
      .filter(Place::status.eq("approved"))
      .filter(Place::id.is_in(&ids))
      .with(place_directory::thumb_photos())
      // Counts every photo, as PHP did: the count loader is built from the bare relation and never merges with the
      // cover-photo `with` (database model/relation.rs:507-533, 640), and the field keeps the count apart from the rows.
      .with_count(Place::photos)
      .order_by(Place::saves_count.desc())
      .order_by(Place::approved_at.desc())
      .order_by(Place::id.desc())
      .get()
      .await
  }

  fn h1(&self, gov_name_ar: &str, category: Option<&str>) -> laravel::Result<String> {
    let Some(category) = category else {
      return Ok(format!("أماكن سياحية في {gov_name_ar}"));
    };

    let hub_title = facts::place_category_hub_titles()?
      .get(category)
      .cloned()
      .unwrap_or_else(|| category.to_owned());

    Ok(format!("{hub_title} في {gov_name_ar}"))
  }

  fn intro(&self, count: i64, gov_name_ar: &str, category_label: Option<&str>) -> String {
    let count_phrase = self.counted_places(count);
    let verb = match count {
      1 => "أضافه",
      2 => "أضافهما",
      _ => "أضافها",
    };

    if let Some(category_label) = category_label {
      return format!("{count_phrase} من فئة {category_label} في {gov_name_ar} {verb} زوار مشوار، مع الصور والموقع.");
    }

    format!("{count_phrase} في {gov_name_ar} {verb} زوار مشوار، مع الصور والموقع.")
  }

  fn meta_description(&self, places: &[Place], count: i64, gov_name_ar: &str, category_label: Option<&str>) -> String {
    let top_names: Vec<&str> = places
      .iter()
      .take(3)
      .map(|place| place.name.as_str())
      .filter(|name| php::truthy_str(name))
      .collect();
    let mut names = top_names.join("، و");
    if count > 3 && !names.is_empty() {
      names.push_str("، و…");
    }

    let count_phrase = self.counted_places(count);
    let tail = match category_label {
      Some(category_label) => format!("{count_phrase} من فئة {category_label} في {gov_name_ar} مع الصور والموقع على مشوار."),
      None => format!("{count_phrase} في {gov_name_ar} مع الصور والموقع على مشوار."),
    };

    // PORT NOTE: the PHP text has U+2014 between the names and the tail, written as an escape here (PORTING.md rule 9).
    if names.is_empty() {
      tail
    } else {
      arabic::excerpt(Some(format!("{names} \u{2014} {tail}").as_str()), 160)
    }
  }

  fn counted_places(&self, count: i64) -> String {
    match count {
      1 => "مكان واحد".to_owned(),
      2 => "مكانان".to_owned(),
      _ => format!(
        "{count} {}",
        arabic::counted(
          count,
          &CountedForms {
            one: "مكان",
            two: "مكان",
            few: "أماكن",
            many: "مكاناً",
          },
        )
      ),
    }
  }

  /// PORT NOTE: async and fallible, because `PlacePhoto::thumb_url` is (the URL of the media disk).
  async fn format_place(&self, place: &Place, category_labels: &IndexMap<String, String>) -> laravel::Result<HubPlace> {
    let thumb_url = match place.photos.first() {
      Some(photo) => Some(photo.thumb_url().await?),
      None => None,
    };

    Ok(HubPlace {
      id: place.id,
      name: place.name.clone(),
      category: place.category.clone(),
      category_label: category_labels.get(&place.category).cloned().unwrap_or_else(|| place.category.clone()),
      description: arabic::excerpt(Some(place.description.as_str()), 160),
      thumb_url,
      // `photos_count ?? photos->count()`: `count()` reads the `with_count` value first, then the loaded rows.
      photos_count: place.photos.count() as i64,
      saves_count: place.saves_count,
      url: place.public_path(),
    })
  }

  fn item_list_entries(&self, places: &[Place]) -> Vec<HubPlaceItem> {
    places
      .iter()
      .map(|place| HubPlaceItem {
        name: place.name.clone(),
        path: place.public_path(),
      })
      .collect()
  }

  /// Other governorate hubs that meet the indexability threshold.
  async fn other_indexable_hubs(&self, current_gov_id: &str) -> laravel::Result<Vec<OtherHub>> {
    let mut counts: HashMap<String, i64> = HashMap::new();
    for gov in self.governorates.map().await?.values() {
      *counts.entry(gov.clone()).or_insert(0) += 1;
    }
    let min_gov = self.min_governorate_places();

    let mut ordered = facts::governorates()?;
    ordered.sort_by(|a, b| php::value_to_int(&a["sort_order"]).cmp(&php::value_to_int(&b["sort_order"])));

    let mut hubs = Vec::new();
    for gov in &ordered {
      let id = php::value_to_string(&gov["id"]);
      if id == current_gov_id {
        continue;
      }
      let count = counts.get(&id).copied().unwrap_or(0);
      if count < min_gov {
        continue;
      }
      hubs.push(OtherHub {
        id: id.clone(),
        name_ar: php::value_to_string(&gov["name_ar"]),
        count,
        url: format!("/mishwar/{id}"),
      });
    }

    Ok(hubs)
  }

  fn category_labels(&self) -> laravel::Result<IndexMap<String, String>> {
    let mut labels = IndexMap::new();
    for cat in facts::places()?["categories"].as_array().into_iter().flatten() {
      labels.insert(php::value_to_string(&cat["key"]), php::value_to_string(&cat["label"]));
    }

    Ok(labels)
  }

  fn place_timestamp(&self, place: &Place) -> Option<Timestamp> {
    let candidates: Vec<Timestamp> = [place.updated_at, place.approved_at].into_iter().flatten().collect();
    if candidates.is_empty() {
      return None;
    }

    // PORT NOTE: PHP parsed each value with Carbon::parse. Both columns are `Timestamp` fields already.
    candidates.into_iter().max()
  }

  fn max_carbon(&self, a: Option<Timestamp>, b: Option<Timestamp>) -> Option<Timestamp> {
    let Some(a) = a else {
      return b;
    };
    let Some(b) = b else {
      return Some(a);
    };

    Some(if a > b { a } else { b })
  }
}

// PORT STATUS
//   source:     app/Services/Places/PlaceHubService.php (415 lines)
//   confidence: medium
//   todos:      1
//   notes:      #[singleton] struct with #[inject] governorates: Arc<PlaceGovernorates> (no Debug derive); min_*_places are sync over the Places section, is_hub_category returns laravel::Result<bool> (facts), for_governorate -> Result<Option<Hub>>, for_category -> Result<CategoryHub> (NotFound, Redirect { to }, Ok { data: Hub }), sitemap_hubs -> Result<Vec<SitemapUrl>>; Hub and its parts are Serialize structs in the PHP key order; format_place is async because PlacePhoto::thumb_url is; calls the real signatures of place_governorates.rs (map() -> IndexMap<i64, String>), place_directory.rs (thumb_photos() -> Eager<Place, PlacePhoto>), models place.rs and place_photo.rs, arabic.rs, facts.rs, sitemap_url.rs, config/places.rs; the em dash of meta_description is \u{2014}; not from verified.md: #[inject] Arc field, with(Eager) next to with_count(..) of the same relation (the count ignores the Eager constraint: relation.rs:507-533 and 640, Aggregated never merges), count() on a HasMany that is counted and loaded (loaded.rs:657, the count wins), IndexMap::sort_by and into_keys (indexmap crate)
//   review:     0 fixed, 1 rejected
