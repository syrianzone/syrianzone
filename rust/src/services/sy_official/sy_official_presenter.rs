//! The single shape SyOfficial records are presented in, for both the admin UI
//! and agents.
//!
//! Same reasoning as PlacePresenter: a human and an agent looking at the same
//! directory must see the same field names, or a change made by one is invisible
//! to the other.
//!
//! Everything here is derived from columns already on the two tables. No new
//! queries, so presenting a listing stays a single read.
//!
//! PORT NOTE: the PHP class has no constructor and no property, so it is a module of free functions (DECISIONS.md,
//! Structure). A caller that took `SyOfficialPresenter $presenter` calls these functions by path. The PHP array
//! shapes are the structs `PublicEntity`, `PresentedCategory` and `PresentedEntity`, with the fields in the PHP key
//! order. A `Collection` parameter is a slice of models.

use indexmap::IndexMap;
use laravel::config::filesystems::DiskConfig;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::models::official_category::OfficialCategory;
use crate::models::official_entity::OfficialEntity;
use crate::services::sy_official::sy_official_directory_service::SyOfficialDirectoryService;
use crate::support::{facts, json_map, php};

/// PHP `array{id: string, name: string, name_ar: string, description: string, description_ar: string, image: ?string,
/// category: string, socials: array<string, string>}`.
///
/// PORT NOTE: `socials` is an `IndexMap`, which always prints as an object, so `JsonMap::of` has nothing to do.
/// The struct derives `Deserialize` because `SyOfficialDirectoryService::public_entities` caches it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PublicEntity {
  pub id: String,
  pub name: String,
  pub name_ar: String,
  pub description: String,
  pub description_ar: String,
  pub image: Option<String>,
  pub category: String,
  pub socials: IndexMap<String, String>,
}

/// PHP `array{id: string, label_ar: string, label_en: string, icon: string|null, order_column: int, is_active:
/// bool}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PresentedCategory {
  pub id: String,
  pub label_ar: String,
  pub label_en: String,
  pub icon: Option<String>,
  pub order_column: i64,
  pub is_active: bool,
}

/// PHP `array{id: string, category_id: string, category_label_ar: string|null, category_label_en: string|null, name:
/// string, name_ar: string, description: string|null, description_ar: string|null, image: string|null, socials:
/// array<string, string>, order_column: int, is_active: bool}`.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PresentedEntity {
  pub id: String,
  pub category_id: String,
  pub category_label_ar: Option<String>,
  pub category_label_en: Option<String>,
  pub name: String,
  pub name_ar: String,
  pub description: Option<String>,
  pub description_ar: Option<String>,
  pub image: Option<String>,
  pub socials: Value,
  pub order_column: i64,
  pub is_active: bool,
}

pub fn public_entities(entities: &[OfficialEntity]) -> laravel::Result<Vec<PublicEntity>> {
  let mut items = Vec::new();
  for entity in entities {
    items.push(public_entity(entity)?);
  }

  Ok(items)
}

pub fn public_entity(entity: &OfficialEntity) -> laravel::Result<PublicEntity> {
  // Only the platforms that carry a link; `{}` when none does.
  let mut socials: IndexMap<String, String> = IndexMap::new();
  // PORT NOTE: a PHP array is a list or a map. A stored list has its positions as keys.
  let pairs: Vec<(String, &Value)> = match &entity.socials {
    Some(Value::Object(map)) => map.iter().map(|(platform, url)| (platform.clone(), url)).collect(),
    Some(Value::Array(list)) => list.iter().enumerate().map(|(platform, url)| (platform.to_string(), url)).collect(),
    _ => Vec::new(),
  };
  for (platform, url) in pairs {
    if let Some(url) = url.as_str()
      && !php::trim(url).is_empty()
    {
      socials.insert(platform, php::trim(url).to_owned());
    }
  }

  Ok(PublicEntity {
    id: entity.id.clone(),
    name: entity.name.clone(),
    name_ar: entity.name_ar.clone(),
    description: entity.description.clone().unwrap_or_default(),
    description_ar: entity.description_ar.clone().unwrap_or_default(),
    image: public_image(entity.image.as_deref())?,
    category: entity.category_id.clone(),
    socials,
  })
}

/// A stored file name is served from the public asset host; an absolute URL
/// or a site path is already usable as it is.
fn public_image(image: Option<&str>) -> laravel::Result<Option<String>> {
  if let Some(image) = image
    && !image.is_empty()
    && !image.starts_with("http")
    && !image.starts_with('/')
  {
    // TODO(port): `config('filesystems.disks.r2.url')` is read from the typed disk (config/filesystems.rs sets
    // `public_url` from R2_URL only when it is not empty). The field path `config.filesystems.disks` and the
    // `DiskConfig::S3` variant are from the framework source (core config/filesystems.rs:46, 102, 212), not from
    // verified.md. The variant has no `cfg` gate, so the read needs no `s3` feature (Cargo.toml does not turn it
    // on yet), but no CI run has built an S3 disk. PHP read the config repository, so a test that set
    // `config(['filesystems.disks.r2.url' => ..])` sets R2_URL here. Prove it: one test with R2_URL set, one
    // without, each asserting the image URL of `public_entity`.
    let config = laravel::config();
    let r2_url = match config.filesystems.disks.get("r2") {
      Some(DiskConfig::S3(disk)) => disk.public_url.clone().filter(|url| php::truthy_str(url)),
      _ => None,
    };
    let r2_url = match r2_url {
      Some(r2_url) => r2_url,
      None => facts::media()?["public_base"].as_str().unwrap_or_default().to_owned(),
    };

    // PORT NOTE: `basename()` is the text after the last slash, without the trailing slashes.
    let basename = image.trim_end_matches('/').rsplit('/').next().unwrap_or_default();

    return Ok(Some(format!(
      "{}/{}/{}",
      r2_url.trim_end_matches('/'),
      SyOfficialDirectoryService::IMAGE_DIR,
      basename
    )));
  }

  Ok(image.map(str::to_owned))
}

pub fn categories(categories: &[OfficialCategory]) -> Vec<PresentedCategory> {
  categories
    .iter()
    .map(|c| PresentedCategory {
      id: c.id.clone(),
      label_ar: c.label_ar.clone(),
      label_en: c.label_en.clone(),
      icon: c.icon.clone(),
      order_column: c.order_column,
      is_active: c.is_active,
    })
    .collect()
}

pub fn entities(entities: &[OfficialEntity]) -> Vec<PresentedEntity> {
  entities.iter().map(entity).collect()
}

/// An entity as the dashboard and the agent tools show it. The category
/// labels are filled only when the category is loaded; `socials` is keyed
/// by platform, an empty object when there are none.
pub fn entity(entity: &OfficialEntity) -> PresentedEntity {
  // PORT NOTE: `(array) ($entity->socials ?? [])`. The PHP cast reads a stored scalar as null, so anything that is
  // not a list or a map is the empty array here.
  let socials = entity
    .socials
    .clone()
    .filter(|socials| socials.is_array() || socials.is_object())
    .unwrap_or_else(|| json!([]));

  PresentedEntity {
    id: entity.id.clone(),
    category_id: entity.category_id.clone(),
    category_label_ar: entity.category.try_loaded().map(|category| category.label_ar.clone()),
    category_label_en: entity.category.try_loaded().map(|category| category.label_en.clone()),
    name: entity.name.clone(),
    name_ar: entity.name_ar.clone(),
    description: entity.description.clone(),
    description_ar: entity.description_ar.clone(),
    image: entity.image.clone(),
    socials: json_map::of(socials),
    order_column: entity.order_column,
    is_active: entity.is_active,
  }
}

pub fn category(category: &OfficialCategory) -> PresentedCategory {
  categories(std::slice::from_ref(category)).remove(0)
}

// PORT STATUS
//   source:     app/Services/SyOfficial/SyOfficialPresenter.php (135 lines)
//   confidence: medium
//   todos:      1
//   notes:      module of free functions (no state), so callers drop the presenter argument; public_entities and public_entity return laravel::Result (public_image reads facts::media()); categories, entities, entity, category are plain; a Collection is a &[Model]; PublicEntity derives Deserialize for the cache and holds socials as IndexMap<String, String>; PresentedEntity.socials is a Value through json_map::of; the category labels use BelongsTo::try_loaded (the form of transit_presenter.rs); not from verified.md: config.filesystems.disks.get("r2") with DiskConfig::S3(disk).public_url (TODO), let chains (edition 2024); the r2 URL is read from the typed disk without the s3 feature, both branches (R2_URL set and unset) need a test
//   review:     1 fixed, 0 rejected
