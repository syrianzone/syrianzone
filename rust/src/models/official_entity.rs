use laravel::model::{BelongsTo, Changes, Draft, Faker, Hooks, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use serde_json::json;

use crate::models::concerns::folds_search_columns;
use crate::models::official_category::OfficialCategory;
use crate::support::eloquent;

/// `socials`: the entity's links, keyed by platform (facebook, x, telegram, website, ...).
// PORT NOTE: the column order is the MySQL order of the migrations: each `*_fold` column after the column it folds.
#[model(hooks, table = "official_entities")]
pub struct OfficialEntity {
  pub id: String,
  pub category_id: String,
  pub name: String,
  pub name_ar: String,
  pub name_ar_fold: Option<String>,
  pub description: Option<String>,
  pub description_ar: Option<String>,
  pub description_ar_fold: Option<String>,
  pub image: Option<String>,
  // PORT NOTE: the `AsJsonMap` cast. The framework decodes and encodes the column, and `eloquent::json_map` prints
  // it as the cast's `get` and `serialize` did: `{}` for a stored `[]`. A write stores what serde_json prints, so an
  // empty map is `{}` where PHP stored `[]`. casts/as_json_map.rs lists every point where this path and the PHP cast
  // differ.
  #[serde(serialize_with = "eloquent::json_map")]
  pub socials: Option<serde_json::Value>,
  #[default]
  pub order_column: i64,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "category_id")]
  pub category: BelongsTo<OfficialCategory>,
}

// PORT NOTE: `use FoldsSearchColumns`. The trait's `saving` closure is both hooks here, with the pairs of
// `search_fold::COLUMNS` for `official_entities` (models/concerns/folds_search_columns.rs).
impl Hooks for OfficialEntity {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    folds_search_columns::creating(draft, Self::name_ar, Self::name_ar_fold);
    folds_search_columns::creating(draft, Self::description_ar, Self::description_ar_fold);

    Ok(())
  }

  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.name_ar_fold = folds_search_columns::fold(&self.name_ar);
    self.description_ar_fold = folds_search_columns::fold(&self.description_ar);

    Ok(())
  }
}

#[factory(OfficialEntity)]
pub struct OfficialEntityFactory;

impl OfficialEntityFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<OfficialEntity> {
    create!(OfficialEntity {
      // PORT NOTE: PHP `slug(2)` gave 2 or 3 words (variable count). `fake.slug()` takes no count and gives three.
      id: fake.unique().slug(),
      category: OfficialCategory::factory(),
      name: fake.company(),
      name_ar: fake.company(),
      // PORT NOTE: PHP `sentence(12)` asked for about twelve words. `fake.sentence()` takes no count (4 to 10).
      description: fake.sentence(),
      description_ar: fake.sentence(),
      image: "images/governorates/placeholder.webp",
      // `json!([])` stores `[]`, the text PHP stored for an empty array.
      socials: json!([]),
      // TODO(port): unverified faker forms: company() and number(1..=20_i64) (models.md section 9, not verified.md
      // 11.9).
      order_column: fake.number(1..=20_i64),
      is_active: true,
    })
  }

  pub fn inactive(self) -> Self {
    self.state(|official_entity, _| official_entity.is_active(false))
  }

  // PORT NOTE: PHP takes `string|OfficialCategory`. The state takes the id, so a caller with the model passes
  // `&category.id`. A later value for `category_id` replaces the definition's `OfficialCategory::factory()`, so no
  // extra category is made (db/model/create.rs:158, as PHP skipped the factory).
  pub fn in_category(self, category: &str) -> Self {
    let category = category.to_owned();
    self.state(move |official_entity, _| official_entity.category_id(&category))
  }
}

// PORT STATUS
//   source:     app/Models/OfficialEntity.php (45 lines), database/factories/OfficialEntityFactory.php (40 lines)
//   confidence: medium
//   todos:      1
//   notes:      String key that the caller gives; hooks fold name_ar and description_ar through concerns::folds_search_columns (updating is not probed); socials is Option<serde_json::Value> with eloquent::json_map (the AsJsonMap cast, write differences in casts/as_json_map.rs); category reads category_id; factory: company(), number(1..=20_i64) and a state that sets a String column by reference (docs/factories.md#factory-states) are not in verified.md; in_category takes the id (&str); the factory leaves category loaded (trap 11).
