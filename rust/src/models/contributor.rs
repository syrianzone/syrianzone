use laravel::model::{Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::contribution::Contribution;
use crate::support::eloquent;

#[model(table = "contributors")]
pub struct Contributor {
  pub id: i64,
  pub name: String,
  pub avatar_url: Option<String>,
  pub profile_url: Option<String>,
  #[default]
  pub total_contributions: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[has_many]
  pub contributions: HasMany<Contribution>,
}

#[factory(Contributor)]
pub struct ContributorFactory;

impl ContributorFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Contributor> {
    create!(Contributor {
      name: fake.name(),
      // PORT NOTE: the framework's Faker has no `imageUrl()` (models.md section 9). `fake.url()` stands in.
      // TODO(port): url() and number(1..=100_i64) are in faker.rs and docs/factories.md, not verified.md.
      avatar_url: fake.url(),
      profile_url: fake.url(),
      total_contributions: fake.number(1..=100_i64),
    })
  }
}

// PORT STATUS
//   source:     app/Models/Contributor.php (14 lines), database/factories/ContributorFactory.php (21 lines)
//   confidence: medium
//   todos:      1
//   notes:      same cycle as contribution.rs; contributions reads contributions.contributor_id (the default key); the factory forms fake.url() and fake.number(1..=100_i64) are from faker.rs:231, 457 and docs/factories.md, not verified.md (TODO); a String fills an Option<String> column as in verified.md 11.9; imageUrl() became fake.url(); the timestamps print through support/eloquent.rs.
//   review:     2 fixed, 0 rejected
