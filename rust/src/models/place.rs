use std::collections::HashSet;

use laravel::db::Builder;
use laravel::model::{BelongsTo, Changes, Draft, Faker, HasMany, Hooks, IntoCreate, create, factory, model};
use laravel::numeric::Decimal;
use laravel::time::Timestamp;

use crate::models::concerns::folds_search_columns;
use crate::models::place_photo::PlacePhoto;
use crate::models::place_report::PlaceReport;
use crate::models::place_save::PlaceSave;
use crate::models::user::User;
use crate::services::places::{place_rules, place_urls};
use crate::support::{eloquent, php};

// PORT NOTE: the column order is the MySQL order of the migrations: each `*_fold` column after the column it folds,
// `merged_into_id` after `approved_at`. `saves_count` is a stored column next to the relation `saves`, so
// `with_count(Place::saves)` would print the key `saves_count` twice (models.md gotcha 14).
#[model(hooks, table = "places")]
pub struct Place {
  pub id: i64,
  pub user_id: i64,
  pub name: String,
  pub name_fold: Option<String>,
  pub category: String,
  pub description: String,
  pub description_fold: Option<String>,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: Decimal,
  #[serde(serialize_with = "eloquent::float")]
  pub lng: Decimal,
  #[default]
  pub status: String,
  pub rejection_reason: Option<String>,
  #[default]
  pub saves_count: i64,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub approved_at: Option<Timestamp>,
  pub merged_into_id: Option<i64>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // withTrashed: authors may soft-delete their account, content must keep resolving
  #[belongs_to]
  pub user: BelongsTo<User>,
  #[has_many]
  pub photos: HasMany<PlacePhoto>,
  #[has_many]
  pub saves: HasMany<PlaceSave>,
  #[has_many]
  pub reports: HasMany<PlaceReport>,
  #[belongs_to(foreign_key = "merged_into_id")]
  pub merged_into: BelongsTo<Option<Place>>,
}

// PORT NOTE: `use FoldsSearchColumns`. The trait's `saving` closure is both hooks here, with the pairs of
// `search_fold::COLUMNS` for `places` (models/concerns/folds_search_columns.rs).
impl Hooks for Place {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    // TODO(port): CI has not compiled `folds_search_columns::creating` yet (its own TODO): `Draft::get` on a
    // `Column<Place, String>` and `Draft::set` on the `Column<Place, Option<String>>` fold are not in verified.md.
    // Prove it: create a Place with `description` set, assert `name_fold` and `description_fold` are Some.
    folds_search_columns::creating(draft, Self::name, Self::name_fold);
    folds_search_columns::creating(draft, Self::description, Self::description_fold);

    Ok(())
  }

  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.name_fold = folds_search_columns::fold(&self.name);
    self.description_fold = folds_search_columns::fold(&self.description);

    Ok(())
  }
}

impl Place {
  // PORT NOTE: a relation definition takes no order (models.md section 3). Every load and every query of `photos`
  // applies this: `.with(Place::photos.query(Place::photos_order))`, `place.photos().scope(Place::photos_order)`.
  // A bare `.with(Place::photos)` or `place.photos().get()` gives the rows in database order. `count`, `max` and
  // `with_count` need no order.
  pub fn photos_order(query: Builder<PlacePhoto>) -> Builder<PlacePhoto> {
    query.order_by(PlacePhoto::sort)
  }

  /// Follow `merged_into_id` chains (A -> B -> C) to the final approved target.
  /// Returns None if the chain is broken, cyclic, or ends on a non-approved place.
  ///
  /// PORT NOTE: PHP `int $maxHops = 10`. Rust has no default argument, so each caller passes 10. `Place::find` makes
  /// this async and fallible: a caller writes `place.resolve_canonical_target(10).await?`.
  pub async fn resolve_canonical_target(&self, max_hops: i64) -> laravel::Result<Option<Place>> {
    let mut current = self.clone();
    let mut visited = HashSet::from([self.id]);

    let mut hop = 0;
    while hop < max_hops {
      let Some(next_id) = current.merged_into_id else {
        break;
      };
      if visited.contains(&next_id) {
        return Ok(None);
      }
      visited.insert(next_id);

      let next = Place::find(next_id).await?;
      let Some(next) = next else {
        return Ok(None);
      };

      current = next;
      hop += 1;
    }

    if current.merged_into_id.is_some() || current.status != "approved" {
      return Ok(None);
    }

    Ok(Some(current))
  }

  /// Percent-encoded /mishwar/{id}-{slug}; see PlaceUrls.
  pub fn public_path(&self) -> String {
    place_urls::path(self.id, &self.name)
  }
}

// ***** database/factories/PlaceFactory.php *****

// PORT NOTE: `fake()->city()` under the app's Faker locale (config/app.php `faker_locale`, ar_SA) is one of these
// names (vendor/fakerphp/faker/src/Faker/Provider/ar_SA/Address.php, `$cityName`). The Rust `fake.city()` is English
// only, and a Latin name changes the slug, the fold and the `latin_only_names` audit.
const AR_SA_CITY_NAMES: &[&str] = &[
  "الرياض",
  "جدة",
  "مكة",
  "المدينة المنورة",
  "تبوك",
  "الدمام",
  "الأحساء",
  "القطيف",
  "خميس مشيط",
  "المظيلف",
  "الهفوف",
  "المبرز",
  "الطائف",
  "نجران",
  "حفر الباطن",
  "الجبيل",
  "ضباء",
  "الخرج",
  "الثقبة",
  "ينبع البحر",
  "الخبر",
  "عرعر",
  "الحوية",
  "عنيزة",
  "سكاكا",
  "جيزان",
  "القريات",
  "الظهران",
  "الزلفي",
  "الباحة",
  "الرس",
  "وادي الدواسر",
  "بيشة",
  "سيهات",
  "شرورة",
  "الدوادمي",
  "الأفلاج",
];

#[factory(Place)]
pub struct PlaceFactory;

impl PlaceFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Place> {
    // A definition is not fallible, so a data file that does not read panics here, as models/promise.rs does.
    let [min_lng, min_lat, max_lng, max_lat] = place_rules::syria_box().expect("resources/data/syria.json reads");
    let categories = place_rules::categories().expect("resources/data/places.json reads");

    // PORT NOTE: PHP `sentence(12)`: `randomizeNbElements(12)` words (Lorem.php:226, 8 to 17), the first one
    // `ucwords`, then a dot. `fake.sentence()` takes no count and gives 4 to 10 words, which is always thin
    // (place_indexability, 15 words) and can be under `place_rules::MIN_DESCRIPTION`.
    let nb_words = 12 * fake.number(60..=140_i64) / 100 + 1;
    let description = format!("{}.", php::ucfirst(&fake.words(nb_words as usize)));

    // PORT NOTE: `user: User::factory()` leaves `user` loaded on the created place (verified.md trap 11), where PHP
    // `'user_id' => User::factory()` set only the key. A test that prints a factory place calls
    // `.without_relations()` first.
    create!(Place {
      user: User::factory(),
      name: fake.pick(AR_SA_CITY_NAMES).to_string(),
      category: fake.pick(&categories).clone(),
      description: description,
      // `fake.decimal` takes whole bounds only (faker.rs:244), and the box has fractions (models.md section 9).
      lat: format!("{:.7}", fake.float(min_lat..=max_lat))
        .parse::<Decimal>()
        .expect("a formatted float parses"),
      lng: format!("{:.7}", fake.float(min_lng..=max_lng))
        .parse::<Decimal>()
        .expect("a formatted float parses"),
      status: "pending",
    })
  }

  pub fn approved(self) -> Self {
    self.state(|place, _| place.status("approved").approved_at(laravel::now()))
  }

  pub fn rejected(self) -> Self {
    self.state(|place, _| place.status("rejected"))
  }
}

// PORT STATUS
//   source:     app/Models/Place.php (58 lines), database/factories/PlaceFactory.php (38 lines)
//   confidence: medium
//   todos:      1
//   notes:      i64 key; hooks fold name and description through concerns::folds_search_columns (creating is not compiled by CI yet: the TODO; both sources are NOT NULL Strings; updating is not PHP saving, see that file); lat and lng are Decimal with eloquent::float, approved_at has eloquent::datetime_opt; user is a plain belongs_to (withTrashed); photos is ordered through photos_order, which every load and query must apply (checked on 2026-12-04: place_directory.rs, place_moderation_service.rs, place_merge_service.rs and place_preview.rs apply it, the other reads are count, max and with_count; a later caller must do the same); merged_into is a self BelongsTo<Option<Place>> (the form of models/govt_office_slot.rs, not verified.md); saves_count is a stored column next to the relation saves (gotcha 14); resolve_canonical_target is async, returns laravel::Result<Option<Place>> and takes max_hops with no default (callers write resolve_canonical_target(10).await?; no Rust caller yet); public_path calls place_urls::path; the factory calls the real place_rules::syria_box() -> laravel::Result<[f64; 4]> and place_rules::categories() -> laravel::Result<Vec<String>> and panics when a data file does not read; factory names are the 37 ar_SA city names of PHP Faker (AR_SA_CITY_NAMES), the description has the PHP word count (8 to 17) with Rust lorem words, built with fake.number, fake.words and php::ucfirst; fake.float(..), fake.pick(..), fake.words(..) and fake.number(..) are from faker.rs and models.md section 9, not verified.md; the factory leaves user loaded (trap 11, PORT NOTE: without_relations() before a print).
//   review:     7 fixed, 2 rejected
