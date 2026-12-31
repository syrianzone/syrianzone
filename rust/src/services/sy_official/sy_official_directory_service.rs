//! The SyOfficial directory domain, transport-free.
//!
//! Extracted from SyOfficialAdminController so the dashboard and the agent MCP
//! surface run the same rules instead of two copies drifting. The rules that
//! must not be relaxed:
//!
//!  - Category ids and entity ids are caller-supplied slugs, unique per table.
//!  - An entity's order_column is scoped to its category, not the table.
//!  - Deleting a category cascades to its entities at the database level. That is
//!    destructive and silent, so callers are expected to warn about it.
//!  - Any write forgets both public read caches, which are cached for 600s.
//!
//! Validation lives in the callers (controller and tool), matching the places
//! precedent: the service takes scalars and arrays, never an HTTP Request.
//! Every write takes the Actor performing it and checks SyOfficialPolicy.
//!
//! PORT NOTE: `array $attributes` is a `&serde_json::Map<String, Value>`, the type that
//! `sy_official_policy::authorize_changes` takes. A model takes no map, so each write names the `$fillable` keys of
//! its model and sets a key only when the map has it. A key outside `$fillable` is dropped, as in PHP. A create
//! leaves unset a required column that the map holds as null (and, in `create_category`, one that the map lacks):
//! the create then fails before the insert, where PHP failed in the database. The PHP failures that have no such
//! path are kept as errors without a status (500): `$array[$key]` without the key (`defined`), null for
//! `string $categoryId` (`category_id_text`), and null for a NOT NULL column in `update_category` (`not_null`).

use std::sync::Arc;

use laravel::cache;
use laravel::container::singleton;
use laravel::db;
use laravel::http::UploadedFile;
use laravel::model::update;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::exceptions::directories::directory_action_exception;
use crate::models::official_category::OfficialCategory;
use crate::models::official_entity::OfficialEntity;
use crate::services::directories::square_webp_image_service::SquareWebpImageService;
use crate::services::sy_official::sy_official_policy;
use crate::services::sy_official::sy_official_presenter::{self, PublicEntity};
use crate::support::arabic_search;
use crate::support::auth::actor::Actor;
use crate::support::php;
use crate::support::security::safe_remote_image_fetcher::SafeRemoteImageFetcher;

/// PORT NOTE: a `#[singleton]` struct, because the PHP constructor has parameters (DECISIONS.md, Structure).
/// `SyOfficialPolicy` is a module of free functions, so it is not a field. `remote_images` has no `#[inject]`: it
/// starts as `None`, the PHP default, and `store_image_from_url` then takes the fetcher from the container, as
/// `$this->remoteImages ?? app(SafeRemoteImageFetcher::class)` did.
// TODO(port): a `#[singleton]` struct with an `#[inject]` field of `Arc<T>` and a field that starts from `Default`
// is core.md section 10 and the framework's own test (laravel-rust-0.1.3/tests/container_discovery.rs:66), not
// verified.md. transit_cities.rs has the same form and the same TODO. If CI rejects the field, drop it and take
// the service with `laravel::resolve::<SquareWebpImageService>()` at the two call sites. `remote_images` is an
// `Option<Arc<..>>` that no test of the framework has, and `laravel::resolve::<SafeRemoteImageFetcher>()` in
// `store_image_from_url` asks for a type that a `#[singleton] async fn` provides
// (safe_remote_image_fetcher.rs:88), a second form that verified.md does not have. No caller sets `remote_images`:
// if CI rejects the struct form, drop the field and always resolve.
#[singleton]
#[derive(Debug)]
pub struct SyOfficialDirectoryService {
  #[inject]
  images: Arc<SquareWebpImageService>,
  remote_images: Option<Arc<SafeRemoteImageFetcher>>,
}

/// One item of `public_categories()`: the JSON of an `OfficialCategory` model, key for key.
///
/// PORT NOTE: PHP cached the Eloquent collection. A model does not read back from the cache (foundation.md section
/// 5), so the cache holds this plain struct with the model's field names, as `phonebook_cache::Category` does. The
/// timestamps are the `toJSON()` text of the model, so the Inertia prop `categories` of `SyOfficialController::index`
/// prints as PHP printed the collection. The fields copy the columns of models/official_category.rs in their order:
/// a new column goes in both.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Category {
  pub id: String,
  pub label_ar: String,
  pub label_en: String,
  pub icon: Option<String>,
  pub order_column: i64,
  pub is_active: bool,
  pub created_at: Option<String>,
  pub updated_at: Option<String>,
}

impl From<&OfficialCategory> for Category {
  fn from(category: &OfficialCategory) -> Self {
    Self {
      id: category.id.clone(),
      label_ar: category.label_ar.clone(),
      label_en: category.label_en.clone(),
      icon: category.icon.clone(),
      order_column: category.order_column,
      is_active: category.is_active,
      created_at: category.created_at.as_ref().map(php::to_json),
      updated_at: category.updated_at.as_ref().map(php::to_json),
    }
  }
}

/// PHP `array{id: string, label_ar: string, label_en: string, order_column: int}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PublicCategoryItem {
  pub id: String,
  pub label_ar: String,
  pub label_en: String,
  pub order_column: i64,
}

/// PORT NOTE: PHP passed `OfficialCategory::class` or `OfficialEntity::class` as a `class-string` and called
/// `$model::where(..)`. A model type is not a value, so `apply_order` and `assert_id_free` take this and branch.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum DirectoryModel {
  OfficialCategory,
  OfficialEntity,
}

impl SyOfficialDirectoryService {
  pub const CATEGORIES_CACHE_KEY: &'static str = "syofficial:db_categories_v2";

  pub const ENTITIES_CACHE_KEY: &'static str = "syofficial:db_entities_v3";

  pub const IMAGE_DIR: &'static str = "syofficial/entities";

  pub const PLACEHOLDER_IMAGE: &'static str = "images/governorates/placeholder.webp";

  /// Public cached active categories, shared by Web, JSON API and MCP. A
  /// read never seeds: an empty table is an empty directory (the first rows
  /// come from `datasets:seed-once` at deploy).
  ///
  /// PHP `@return Collection<int, OfficialCategory>`, here the cached `Category` items.
  pub async fn public_categories() -> laravel::Result<Vec<Category>> {
    cache::remember(Self::CATEGORIES_CACHE_KEY, 600.seconds(), async || {
      let categories = OfficialCategory::query()
        .filter(OfficialCategory::is_active.eq(true))
        .order_by(OfficialCategory::order_column)
        .get()
        .await?;

      Ok::<_, laravel::Error>(categories.iter().map(Category::from).collect::<Vec<Category>>())
    })
    .await
  }

  /// Public cached active entities shaped by SyOfficialPresenter.
  ///
  /// PORT NOTE: the `SyOfficialPresenter $presenter` parameter is gone here and in `search_public_entities`: the
  /// presenter is a module.
  pub async fn public_entities() -> laravel::Result<Vec<PublicEntity>> {
    cache::remember(Self::ENTITIES_CACHE_KEY, 600.seconds(), async || {
      let entities = OfficialEntity::query()
        .with(OfficialEntity::category)
        .filter(OfficialEntity::is_active.eq(true))
        .has_where(OfficialEntity::category, OfficialCategory::is_active.eq(true))
        .order_by(OfficialEntity::order_column)
        .get()
        .await?;

      sy_official_presenter::public_entities(&entities)
    })
    .await
  }

  /// The public entities in one category (blank for all) that match a query
  /// across the id, both names and both descriptions, folding Arabic spelling
  /// variants. A blank query matches every entity.
  pub async fn search_public_entities(category_id: &str, query: &str) -> laravel::Result<Vec<PublicEntity>> {
    let folded = arabic_search::fold(query);
    let mut matches = Vec::new();
    for item in Self::public_entities().await? {
      if !category_id.is_empty() && item.category != category_id {
        continue;
      }
      if !folded.is_empty()
        && !arabic_search::fold(
          &[
            item.id.as_str(),
            item.name.as_str(),
            item.name_ar.as_str(),
            item.description.as_str(),
            item.description_ar.as_str(),
          ]
          .join(" "),
        )
        .contains(folded.as_str())
      {
        continue;
      }
      matches.push(item);
    }

    Ok(matches)
  }

  /// The active categories as the public API presents them.
  pub async fn public_category_items() -> laravel::Result<Vec<PublicCategoryItem>> {
    let mut out = Vec::new();
    for cat in Self::public_categories().await? {
      out.push(PublicCategoryItem {
        id: cat.id,
        label_ar: cat.label_ar,
        label_en: cat.label_en,
        order_column: cat.order_column,
      });
    }

    Ok(out)
  }

  pub async fn categories(&self) -> laravel::Result<Vec<OfficialCategory>> {
    OfficialCategory::query().order_by(OfficialCategory::order_column).get().await
  }

  pub async fn entities(&self) -> laravel::Result<Vec<OfficialEntity>> {
    OfficialEntity::query()
      .with(OfficialEntity::category)
      .order_by(OfficialEntity::order_column)
      .get()
      .await
  }

  /// Err: DirectoryActionException (404) `not_found`.
  pub async fn find_category(&self, id: &str) -> laravel::Result<OfficialCategory> {
    let category = OfficialCategory::find(id).await?;

    let Some(category) = category else {
      return Err(directory_action_exception::not_found(id, "Category").into());
    };

    Ok(category)
  }

  /// Err: DirectoryActionException (404) `not_found`.
  pub async fn find_entity(&self, id: &str) -> laravel::Result<OfficialEntity> {
    let entity = OfficialEntity::query().with(OfficialEntity::category).find(id).await?;

    let Some(entity) = entity else {
      return Err(directory_action_exception::not_found(id, "Entity").into());
    };

    Ok(entity)
  }

  /// Err: DirectoryActionException (422) `id_required`, `id_taken`. ActionNotAllowed (403) `missing`.
  pub async fn create_category(&self, actor: &Actor, attributes: &Map<String, Value>) -> laravel::Result<OfficialCategory> {
    sy_official_policy::authorize(actor, sy_official_policy::CREATE)?;

    self
      .assert_id_free(DirectoryModel::OfficialCategory, text(attributes, "id").as_deref())
      .await?;

    let order_column = OfficialCategory::query().max::<i64>(OfficialCategory::order_column).await?.unwrap_or(0) + 1;
    let is_active = attributes.get("is_active").filter(|value| !value.is_null()).is_none_or(php::truthy);

    // TODO(port): `Model::create()` with a setter for each column, awaited after the branches, is the framework docs
    // form (docs/models.md#building-a-create-in-steps), not verified.md. The same holds for `model.update()` in
    // `update_category` and `update_entity` (docs/models.md#building-an-update-in-steps), where the builder also
    // lives across the awaits of the branches. Setters that no probe compiled: `.id(String)` on a String key
    // (verified.md 11.12 sets the key only through `create!`), `.socials(Value)` on the `Option<serde_json::Value>`
    // column (the model's own TODO: a stored `[]` is not verified), `.image(&'static str)` and `.image(String)` on
    // an `Option<String>` column, and `.icon(Option<String>)` and `.description(Option<String>)`.
    let mut create = OfficialCategory::create().order_column(order_column).is_active(is_active);
    if let Some(id) = text(attributes, "id") {
      create = create.id(id);
    }
    if let Some(label_ar) = text(attributes, "label_ar") {
      create = create.label_ar(label_ar);
    }
    if let Some(label_en) = text(attributes, "label_en") {
      create = create.label_en(label_en);
    }
    if attributes.contains_key("icon") {
      create = create.icon(text(attributes, "icon"));
    }
    let category = create.await?;

    self.flush_cache().await?;

    Ok(category)
  }

  /// Err: DirectoryActionException (404) `not_found`. ActionNotAllowed (403) `missing`.
  pub async fn update_category(&self, actor: &Actor, id: &str, attributes: &Map<String, Value>) -> laravel::Result<OfficialCategory> {
    let mut category = self.find_category(id).await?;

    sy_official_policy::authorize_changes(actor, category.is_active, attributes)?;

    // TODO(port): `id` is in `$fillable`, so PHP `update()` renamed the row when the array had the key. No caller
    // sends it (SyOfficialRules::updateCategory has no `id`, and the MCP tool removes it), and a write of the key
    // column through the update builder is not verified, so the key is not ported.
    let mut update = category.update();
    if let Some(label_ar) = not_null(attributes, "label_ar")? {
      update = update.label_ar(php::value_to_string(label_ar));
    }
    if let Some(label_en) = not_null(attributes, "label_en")? {
      update = update.label_en(php::value_to_string(label_en));
    }
    if attributes.contains_key("icon") {
      update = update.icon(text(attributes, "icon"));
    }
    if let Some(order_column) = not_null(attributes, "order_column")? {
      update = update.order_column(php::value_to_int(order_column));
    }
    if let Some(is_active) = not_null(attributes, "is_active")? {
      update = update.is_active(php::truthy(is_active));
    }
    update.await?;

    self.flush_cache().await?;

    Ok(category)
  }

  /// Err: DirectoryActionException (404) `not_found`. ActionNotAllowed (403) `missing`.
  pub async fn set_category_active(&self, actor: &Actor, id: &str, is_active: bool) -> laravel::Result<OfficialCategory> {
    let mut category = self.find_category(id).await?;

    sy_official_policy::authorize(actor, sy_official_policy::TOGGLE)?;

    update!(category { is_active: is_active }).await?;

    self.flush_cache().await?;

    Ok(category)
  }

  /// How many entities a category holds: what deleting it would take along.
  ///
  /// Err: DirectoryActionException (404) `not_found`.
  pub async fn category_entity_count(&self, id: &str) -> laravel::Result<u64> {
    self.find_category(id).await?;

    OfficialEntity::query().filter(OfficialEntity::category_id.eq(id)).count().await
  }

  /// Hard delete. The entities in this category go with it via the foreign
  /// key's ON DELETE CASCADE, so report the count before calling.
  ///
  /// Err: DirectoryActionException (404) `not_found`. ActionNotAllowed (403) `missing`.
  pub async fn delete_category(&self, actor: &Actor, id: &str) -> laravel::Result<u64> {
    let category = self.find_category(id).await?;

    sy_official_policy::authorize(actor, sy_official_policy::DELETE)?;

    let entity_count = OfficialEntity::query().filter(OfficialEntity::category_id.eq(id)).count().await?;

    category.delete().await?;

    self.flush_cache().await?;

    Ok(entity_count)
  }

  /// `socials`: platform key => URL. PHP defaults it to `[]` and `image` to null: a caller that left them out
  /// passes `&json!([])` and `None`.
  ///
  /// Err: DirectoryActionException (404) `category_not_found`, (422) `id_required`, `id_taken`,
  /// `socials_not_keyed`. ActionNotAllowed (403) `missing`.
  pub async fn create_entity(
    &self,
    actor: &Actor,
    attributes: &Map<String, Value>,
    socials: &Value,
    image: Option<&UploadedFile>,
  ) -> laravel::Result<OfficialEntity> {
    sy_official_policy::authorize(actor, sy_official_policy::CREATE)?;

    self
      .assert_id_free(DirectoryModel::OfficialEntity, text(attributes, "id").as_deref())
      .await?;

    let category_id = category_id_text(defined(attributes.get("category_id"), "category_id")?)?;
    self.assert_category_exists(&category_id).await?;

    // PORT NOTE: PHP built `new OfficialEntity`, assigned each attribute and called `save()`. A model value cannot
    // be built by hand, so the create builder takes the same assignments in the same order.
    let id = text(attributes, "id").unwrap_or_default();
    let mut entity = OfficialEntity::create().id(id.clone()).category_id(category_id.clone());
    defined(attributes.get("name"), "name")?;
    if let Some(name) = text(attributes, "name") {
      entity = entity.name(name);
    }
    defined(attributes.get("name_ar"), "name_ar")?;
    if let Some(name_ar) = text(attributes, "name_ar") {
      entity = entity.name_ar(name_ar);
    }
    entity = entity.description(text(attributes, "description"));
    entity = entity.description_ar(text(attributes, "description_ar"));
    entity = entity.socials(socials_column(self.filter_social_map(socials)?));
    entity = entity.is_active(attributes.get("is_active").filter(|value| !value.is_null()).is_none_or(php::truthy));
    entity = entity.order_column(
      OfficialEntity::query()
        .filter(OfficialEntity::category_id.eq(category_id.as_str()))
        .max::<i64>(OfficialEntity::order_column)
        .await?
        .unwrap_or(0)
        + 1,
    );
    if let Some(image) = image {
      entity = entity.image(self.images.store_square_webp(image, Self::IMAGE_DIR, &id).await?);
    } else if let Some(image_url) = attributes.get("image_url")
      && php::truthy(image_url)
      && Self::is_http_url(image_url)
    {
      entity = entity.image(
        self
          .store_image_from_url(&php::value_to_string(image_url), &id)
          .await?
          .unwrap_or_else(|| Self::PLACEHOLDER_IMAGE.to_owned()),
      );
    } else {
      entity = entity.image(Self::PLACEHOLDER_IMAGE);
    }

    // Wrapped so a failure after the upload does not leave an orphaned file
    // referenced by nothing: the row is what makes the image reachable.
    //
    // PORT NOTE: the PHP `catch` called `$entity->delete()` and threw again. `delete()` of a model that was never
    // stored does nothing, so the port only returns the error.
    let entity = entity.await?;

    self.flush_cache().await?;

    Ok(entity)
  }

  /// `socials`: `None` leaves the existing map alone.
  ///
  /// Err: DirectoryActionException (404) `category_not_found`, `not_found`, (422) `socials_not_keyed`.
  /// ActionNotAllowed (403) `missing`.
  pub async fn update_entity(
    &self,
    actor: &Actor,
    id: &str,
    attributes: &Map<String, Value>,
    socials: Option<&Value>,
    image: Option<&UploadedFile>,
  ) -> laravel::Result<OfficialEntity> {
    let mut entity = self.find_entity(id).await?;

    // The edit form also carries the visibility switch: changing it needs
    // TOGGLE as well, sending it unchanged needs nothing more than EDIT.
    sy_official_policy::authorize(actor, sy_official_policy::EDIT)?;
    if let Some(is_active) = attributes.get("is_active")
      && php::truthy(is_active) != entity.is_active
    {
      sy_official_policy::authorize(actor, sy_official_policy::TOGGLE)?;
    }

    // PORT NOTE: the update builder borrows the model until it is awaited, so the two values that the branches
    // read are copied first.
    let entity_id = entity.id.clone();
    let entity_category_id = entity.category_id.clone();
    let mut update = entity.update();

    if let Some(category_id) = attributes.get("category_id") {
      // PORT NOTE: PHP `!==` against the string attribute. A `category_id` that is not a JSON string (the rule has
      // no `string`, so the number 2024 passes for the id "2024") always counts as changed, and the entity moves to
      // the end of its own category.
      let changed = !matches!(category_id, Value::String(category_id) if *category_id == entity_category_id);
      let category_id = category_id_text(category_id)?;
      self.assert_category_exists(&category_id).await?;
      if changed {
        let order_column = OfficialEntity::query()
          .filter(OfficialEntity::category_id.eq(category_id.as_str()))
          .max::<i64>(OfficialEntity::order_column)
          .await?
          .unwrap_or(0)
          + 1;
        // PORT NOTE: PHP assigned `category_id` only, so the `category` relation that `find_entity` loaded stayed
        // the OLD category, and the presenter printed the old `category_label_*`. The column setter writes columns
        // only (database model/update.rs:236 to 240: just `belongs_to(parent)` fills the relation field), so the
        // loaded relation should stay as it was here too.
        // TODO(port): no CI run has read `entity.category.try_loaded()` after `update.category_id(..)`. Prove it:
        // move an entity to another category and assert the old labels in `sy_official_presenter::entity`.
        update = update.category_id(category_id).order_column(order_column);
      }
    }

    if let Some(name) = text(attributes, "name") {
      update = update.name(name);
    }
    if let Some(name_ar) = text(attributes, "name_ar") {
      update = update.name_ar(name_ar);
    }

    if let Some(is_active) = attributes.get("is_active") {
      update = update.is_active(php::truthy(is_active));
    }

    if attributes.contains_key("description") {
      update = update.description(text(attributes, "description"));
    }
    if attributes.contains_key("description_ar") {
      update = update.description_ar(text(attributes, "description_ar"));
    }
    if let Some(socials) = socials {
      update = update.socials(socials_column(self.filter_social_map(socials)?));
    }
    if let Some(image) = image {
      // The previous file is intentionally left in place: the column only
      // ever points at the current one, and other rows may share nothing
      // but an R2 lifecycle policy should own the orphan.
      update = update.image(self.images.store_square_webp(image, Self::IMAGE_DIR, &entity_id).await?);
    } else if let Some(image_url) = attributes.get("image_url")
      && php::truthy(image_url)
      && Self::is_http_url(image_url)
    {
      let stored = self.store_image_from_url(&php::value_to_string(image_url), &entity_id).await?;
      if let Some(stored) = stored {
        update = update.image(stored);
      }
    }

    update.await?;

    self.flush_cache().await?;

    Ok(entity)
  }

  async fn store_image_from_url(&self, url: &str, entity_id: &str) -> laravel::Result<Option<String>> {
    let bytes = match &self.remote_images {
      Some(fetcher) => fetcher.fetch(url).await,
      None => laravel::resolve::<SafeRemoteImageFetcher>().await?.fetch(url).await,
    };

    let Some(bytes) = bytes else {
      return Ok(None);
    };

    self.images.store_square_webp_from_bytes(bytes, Self::IMAGE_DIR, entity_id).await
  }

  /// Err: DirectoryActionException (404) `not_found`. ActionNotAllowed (403) `missing`.
  pub async fn set_entity_active(&self, actor: &Actor, id: &str, is_active: bool) -> laravel::Result<OfficialEntity> {
    let mut entity = self.find_entity(id).await?;

    sy_official_policy::authorize(actor, sy_official_policy::TOGGLE)?;

    update!(entity { is_active: is_active }).await?;

    self.flush_cache().await?;

    Ok(entity)
  }

  /// Err: DirectoryActionException (404) `not_found`. ActionNotAllowed (403) `missing`.
  pub async fn delete_entity(&self, actor: &Actor, id: &str) -> laravel::Result<()> {
    let entity = self.find_entity(id).await?;

    sy_official_policy::authorize(actor, sy_official_policy::DELETE)?;

    entity.delete().await?;

    self.flush_cache().await?;

    Ok(())
  }

  /// Apply a caller-supplied ordering. ids are validated to exist, matching the
  /// dashboard's rule; the caller is trusted for the ordinal values themselves.
  ///
  /// `orders` is PHP `array<int, array{id: string, order_column: int}>`. Returns the number of rows written.
  ///
  /// Err: ActionNotAllowed (403) `missing`.
  pub async fn reorder_categories(&self, actor: &Actor, orders: &[Value]) -> laravel::Result<u64> {
    sy_official_policy::authorize(actor, sy_official_policy::REORDER)?;

    self.apply_order(DirectoryModel::OfficialCategory, orders).await
  }

  /// Err: ActionNotAllowed (403) `missing`.
  pub async fn reorder_entities(&self, actor: &Actor, orders: &[Value]) -> laravel::Result<u64> {
    sy_official_policy::authorize(actor, sy_official_policy::REORDER)?;

    self.apply_order(DirectoryModel::OfficialEntity, orders).await
  }

  async fn apply_order(&self, model: DirectoryModel, orders: &[Value]) -> laravel::Result<u64> {
    let written = db::transaction(async |_| {
      let mut count: u64 = 0;

      for item in orders {
        let id = php::value_to_string(defined(item.get("id"), "id")?);
        let order_column = php::value_to_int(defined(item.get("order_column"), "order_column")?);
        count += match model {
          DirectoryModel::OfficialCategory => {
            update!(OfficialCategory::query().filter(OfficialCategory::id.eq(id.as_str())) {
              order_column: order_column
            })
            .await?
          }
          DirectoryModel::OfficialEntity => {
            update!(OfficialEntity::query().filter(OfficialEntity::id.eq(id.as_str())) {
              order_column: order_column
            })
            .await?
          }
        };
      }

      Ok(count)
    })
    .await?;

    self.flush_cache().await?;

    Ok(written)
  }

  /// The backstop for a URL that reaches a column: callers validate, but an
  /// empty string, a bare "http://" or a `javascript:` URL must never be
  /// stored.
  fn is_http_url(url: &Value) -> bool {
    let Some(url) = url.as_str() else {
      return false;
    };

    let url = php::trim(url);

    !url.is_empty() && (url.starts_with("http://") || url.starts_with("https://"))
  }

  /// The filter for `official_entities.socials`, which is an object keyed by
  /// platform (`{"facebook": "https://…"}`): the readers resolve the icon and
  /// the label from that key, so the keys are the data, not decoration. Empty
  /// values and non-http links drop out; the platform keys stay.
  ///
  /// A list is refused rather than stored: it cannot say which platform each
  /// link belongs to, and the next edit of that entity (whose form reads the
  /// map by key) would submit an empty map and lose every link.
  ///
  /// This is deliberately *not* the list helper GovAppService keeps for
  /// `gov_apps.links`, where a list is the right shape: copying that one here
  /// is what flattened the column in the first place.
  fn filter_social_map(&self, socials: &Value) -> laravel::Result<Map<String, Value>> {
    // PORT NOTE: `array_is_list` is more than `is_array()` here. PHP decodes the JSON object `{"0": .., "1": ..}`
    // to the list `[0 => .., 1 => ..]`, so an object whose keys are "0", "1", .. in order is a list too.
    let is_list = socials.as_array().is_some_and(|socials| !socials.is_empty())
      || socials
        .as_object()
        .is_some_and(|socials| !socials.is_empty() && socials.keys().enumerate().all(|(index, key)| *key == index.to_string()));
    if is_list {
      return Err(directory_action_exception::socials_not_keyed().into());
    }

    let mut filtered = Map::new();

    // PORT NOTE: PHP took an `array`. A value that is not a map (the empty list, or a scalar that PHP refused with a
    // TypeError) has no entries.
    for (platform, url) in socials.as_object().into_iter().flatten() {
      if is_int_key(platform) || platform.is_empty() || !Self::is_http_url(url) {
        continue;
      }

      filtered.insert(platform.clone(), Value::from(php::trim(url.as_str().unwrap_or_default())));
    }

    Ok(filtered)
  }

  async fn assert_id_free(&self, model: DirectoryModel, id: Option<&str>) -> laravel::Result<()> {
    let Some(id) = id.filter(|id| !php::trim(id).is_empty()) else {
      return Err(directory_action_exception::id_required("Record").into());
    };

    let exists = match model {
      DirectoryModel::OfficialCategory => OfficialCategory::query().filter(OfficialCategory::id.eq(id)).exists().await?,
      DirectoryModel::OfficialEntity => OfficialEntity::query().filter(OfficialEntity::id.eq(id)).exists().await?,
    };
    if exists {
      return Err(directory_action_exception::id_taken(id, "Record").into());
    }

    Ok(())
  }

  async fn assert_category_exists(&self, category_id: &str) -> laravel::Result<()> {
    if !OfficialCategory::query().filter(OfficialCategory::id.eq(category_id)).exists().await? {
      return Err(directory_action_exception::category_not_found(category_id).into());
    }

    Ok(())
  }

  async fn flush_cache(&self) -> laravel::Result<()> {
    cache::forget(Self::CATEGORIES_CACHE_KEY).await?;
    cache::forget(Self::ENTITIES_CACHE_KEY).await?;

    Ok(())
  }
}

/// `$attributes[$key]` as the text that a column takes. `None`: the map lacks the key, or holds null (PHP `??`).
fn text(attributes: &Map<String, Value>, key: &str) -> Option<String> {
  attributes.get(key).filter(|value| !value.is_null()).map(php::value_to_string)
}

/// PHP `$array[$key]`: a missing key is the "Undefined array key" ErrorException, a 500.
fn defined<'a>(value: Option<&'a Value>, key: &str) -> laravel::Result<&'a Value> {
  value.ok_or_else(|| laravel::Error::msg(format!("Undefined array key \"{key}\"")))
}

/// The argument of `assertCategoryExists(string $categoryId)`. The PHP file has no `strict_types`, so a scalar is
/// cast to its text, and null or an array is a TypeError, a 500.
fn category_id_text(category_id: &Value) -> laravel::Result<String> {
  if category_id.is_null() || category_id.is_array() || category_id.is_object() {
    return Err(laravel::Error::msg(
      "assertCategoryExists(): Argument #1 ($categoryId) must be of type string",
    ));
  }

  Ok(php::value_to_string(category_id))
}

/// `$attributes[$key]` for a NOT NULL column of `update_category`. `None`: the map lacks the key. PHP sent a null
/// to the database, which refused it (500), so a null is an error here, before the write.
fn not_null<'a>(attributes: &'a Map<String, Value>, key: &str) -> laravel::Result<Option<&'a Value>> {
  match attributes.get(key) {
    Some(Value::Null) => Err(laravel::Error::msg(format!("Column '{key}' cannot be null"))),
    value => Ok(value),
  }
}

/// PHP `! is_string($platform)`: PHP holds a key of decimal digits as an integer ("5" and "-5", not "05" and not
/// "-0"), so `filter_social_map` drops it.
fn is_int_key(key: &str) -> bool {
  let digits = key.strip_prefix('-').unwrap_or(key);

  !digits.is_empty()
    && digits.bytes().all(|byte| byte.is_ascii_digit())
    && (digits == "0" || !digits.starts_with('0'))
    && key != "-0"
    && key.parse::<i64>().is_ok()
}

/// The value of the `socials` column for a filtered map. PHP encodes an empty array as `[]`, also for a map, and the
/// column keeps that text (models.md section 4, the factory of models/official_entity.rs).
fn socials_column(filtered: Map<String, Value>) -> Value {
  if filtered.is_empty() { json!([]) } else { Value::Object(filtered) }
}

// PORT STATUS
//   source:     app/Services/SyOfficial/SyOfficialDirectoryService.php (554 lines)
//   confidence: medium
//   todos:      4
//   notes:      #[singleton] struct (images injected as Arc, remote_images starts None and falls back to laravel::resolve), taken as Inject<SyOfficialDirectoryService>; the four PHP static methods are associated async fns without the presenter argument (the presenter is a module): public_categories() -> Vec<Category> (plain cached struct with the model's JSON keys, as phonebook_cache), public_entities() and search_public_entities(&str, &str) -> Vec<PublicEntity>, public_category_items() -> Vec<PublicCategoryItem>; the constants are associated consts; attributes is &Map<String, Value>, socials is &Value (create, PHP default [] is &json!([])) and Option<&Value> (update), image is Option<&UploadedFile>, orders is &[Value]; counts are u64; class-string $model is the private enum DirectoryModel; not from verified.md: #[inject] and a Default field on a #[singleton] struct, Model::create() and model.update() builders with setters (the update builder is held across awaits, so it must be Send), laravel::resolve, max::<i64> of an integer column filtered by a condition, has_where on a foreign_key BelongsTo (as phonebook_cache), update!(query { .. }) inside db::transaction with borrowed captures, Option::is_none_or and let chains; update_category does not write the key column (TODO); an empty socials map is stored as [] like PHP; setters no probe compiled: .id(String) on a String key, .socials(Value) on Option<Value>, .image(&'static str | String) and Option<String> on Option<String> columns; laravel::resolve::<SafeRemoteImageFetcher>() asks for a type that a #[singleton] async fn provides; the PHP 500s are laravel::Error::msg (as facts.rs): missing array key (defined), null or array category_id (category_id_text), null for a NOT NULL column in update_category (not_null); a socials object keyed "0".."n-1" is refused as a list; update_entity leaves the loaded category relation as the old one after a category change, from the framework source only (TODO)
//   review:     7 fixed, 0 rejected
