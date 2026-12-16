use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::models::guess_who_category::GuessWhoCategory;
use crate::models::guess_who_character::GuessWhoCharacter;
use crate::support::eloquent;

// PORT NOTE: the model's own JSON prints the three `array` columns through `eloquent::array`, which only fixes whole floats. A stored
// empty JSON object prints as `{}`, and a stored object with the keys 0 to n-1 in order prints as an object. The
// `array` cast (`json_decode(.., true)`) made both PHP arrays, which PHP printed as lists (`[]`, `["a"]`). A
// writer stores a list, as PHP `json_encode` did for an empty or sequential array.
#[model(table = "guess_who_games")]
pub struct GuessWhoGame {
  pub id: i64,
  pub room_code: String,
  pub category_id: Option<i64>,
  #[serde(serialize_with = "eloquent::array")]
  pub character_ids: Option<Value>,
  pub player_1_session: String,
  pub player_2_session: Option<String>,
  pub player_1_character_id: Option<i64>,
  pub player_2_character_id: Option<i64>,
  #[serde(serialize_with = "eloquent::array")]
  pub player_1_eliminated: Option<Value>,
  #[serde(serialize_with = "eloquent::array")]
  pub player_2_eliminated: Option<Value>,
  #[default]
  pub status: String,
  pub turn_session: Option<String>,
  pub winner_session: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "category_id")]
  pub category: BelongsTo<Option<GuessWhoCategory>>,
  #[belongs_to(foreign_key = "player_1_character_id")]
  pub player1_character: BelongsTo<Option<GuessWhoCharacter>>,
  #[belongs_to(foreign_key = "player_2_character_id")]
  pub player2_character: BelongsTo<Option<GuessWhoCharacter>>,
}

// PORT STATUS
//   source:     app/Models/GuessWhoGame.php (50 lines)
//   confidence: high
//   todos:      0
//   notes:      same cycle as guess_who_category.rs and guess_who_character.rs; the fields follow the column order after the four later migrations (character_ids after category_id, the two eliminated lists after player_2_character_id, turn_session after status); category_id is nullable since 2026_06_06_205500, so all three relations are BelongsTo<Option<..>>; room_code is a String on a uuid column (char(36) on MySQL); the three array casts are Option<serde_json::Value> with eloquent::array, so a stored empty object or one with the keys 0 to n-1 prints as an object where PHP printed a list (PORT NOTE); a loaded player1_character or player2_character prints without image_url (the $appends key, see guess_who_character.rs); player1Character and player2Character are player1_character and player2_character.
//   review:     2 fixed, 0 rejected
