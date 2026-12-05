use laravel::model::{HasMany, model};
use laravel::time::Timestamp;

use crate::models::guess_who_character::GuessWhoCharacter;
use crate::models::guess_who_game::GuessWhoGame;
use crate::support::eloquent;

#[model(table = "guess_who_categories")]
pub struct GuessWhoCategory {
  pub id: i64,
  pub name_ar: String,
  pub name_en: String,
  pub slug: String,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[has_many(foreign_key = "category_id")]
  pub characters: HasMany<GuessWhoCharacter>,
  #[has_many(foreign_key = "category_id")]
  pub games: HasMany<GuessWhoGame>,
}

// PORT STATUS
//   source:     app/Models/GuessWhoCategory.php (35 lines)
//   confidence: high
//   todos:      0
//   notes:      same cycle as guess_who_character.rs and guess_who_game.rs; games reads guess_who_games.category_id, an Option<i64> there (ForeignKey<K> has an impl for Option<K>, database model/relation.rs:2316, not in verified.md); the PHP model has HasFactory and no factory file, so no #[factory].
//   review:     0 fixed, 0 rejected
