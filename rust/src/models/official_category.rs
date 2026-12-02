use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::support::eloquent;

// TODO(port): OfficialEntity is a wave 3 model (w3-models-root-1) and this file compiles in wave 1, where
// crate::models::official_entity is not declared. So the relation `entities` and `entities_order` are commented out
// below. Restore both when that module exists, with `use laravel::db::Builder;`, `HasMany` in the laravel::model
// import, and `use crate::models::official_entity::OfficialEntity;`.
#[model(table = "official_categories")]
pub struct OfficialCategory {
  pub id: String,
  pub label_ar: String,
  pub label_en: String,
  pub icon: Option<String>,
  #[default]
  pub order_column: i64,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
  //
  // #[has_many(foreign_key = "category_id")]
  // pub entities: HasMany<OfficialEntity>,
}

// Commented out with `entities` until wave 3, see the note above the struct.
// impl OfficialCategory {
//   // PORT NOTE: a relation definition takes no order. Every load and every query of `entities` applies this
//   // (models.md section 3): `.with(OfficialCategory::entities.query(OfficialCategory::entities_order))`.
//   pub fn entities_order(query: Builder<OfficialEntity>) -> Builder<OfficialEntity> {
//     query.order_by(OfficialEntity::order_column)
//   }
// }

#[factory(OfficialCategory)]
pub struct OfficialCategoryFactory;

impl OfficialCategoryFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<OfficialCategory> {
    create!(OfficialCategory {
      // PORT NOTE: PHP `slug(2)` gave 2 or 3 words (variable count). `fake.slug()` takes no count and gives three.
      id: fake.unique().slug(),
      label_ar: fake.word(),
      // TODO(port): unverified faker forms: words(2), number(1..=20_i64), and pick over Option<&str> into the
      // Option<String> column `icon` (models.md section 9, not verified.md 11.9).
      label_en: fake.words(2),
      icon: *fake.pick(&[Some("landmark"), Some("bank"), Some("hospital"), None]),
      order_column: fake.number(1..=20_i64),
      is_active: true,
    })
  }

  pub fn inactive(self) -> Self {
    self.state(|official_category, _| official_category.is_active(false))
  }
}

// PORT STATUS
//   source:     app/Models/OfficialCategory.php (36 lines), database/factories/OfficialCategoryFactory.php (28 lines)
//   confidence: medium
//   todos:      2
//   notes:      the relation entities (OfficialEntity, category_id) and entities_order are commented out until wave 3 declares crate::models::official_entity (w3-models-root-1), restore them then; entities is ordered through entities_order (no PHP caller reads the relation today); the factory forms fake.words(2), fake.number and *fake.pick with an Option list are from models.md section 9, not verified.md; a factory id has three words, PHP gave 2 or 3; the timestamps print through support/eloquent.rs.
//   review:     4 fixed, 2 rejected
