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
      avatar_url: fake.url(),
      profile_url: fake.url(),
      total_contributions: fake.number(1..=100_i64),
    })
  }
}

// PORT STATUS
//   source:     app/Models/Contributor.php (14 lines), database/factories/ContributorFactory.php (21 lines)
//   confidence: high
//   todos:      0
//   notes:      same cycle as contribution.rs; contributions reads contributions.contributor_id (the default key); the factory forms fake.url(), fake.number(1..=100_i64) and a String into an Option<String> column are not in verified.md (the nearest are 11.3, a literal, and 11.9 UserFactory, a Timestamp into Option<Timestamp>): the proof is CI, where tests/foundation/pilot_routes.rs:290 runs Contributor::factory().create() green on SQLite and MySQL (green.txt lists this file); imageUrl() became fake.url(); the timestamps print through support/eloquent.rs.
//   review:     3 fixed, 1 rejected
