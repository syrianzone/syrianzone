//! A Guess Who character as the admin API returns it.
//!
//! Written out rather than serialising the model: the `attributes` column
//! shares its name with Eloquent's own `$attributes` property, so the contract
//! generator cannot read its type from the model. These are the model's own
//! keys, `image_url` included.
//!
//! PORT NOTE: the PHP class has no constructor and no property, so it is a module of free functions (DECISIONS.md,
//! Structure). A caller that took `GuessWhoCharacterPresenter $characters` or `app(GuessWhoCharacterPresenter::class)`
//! calls these functions by path. Both are async because `image_url()` and a lazy `category` load are.

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::models::guess_who_category::GuessWhoCategory;
use crate::models::guess_who_character::GuessWhoCharacter;
use crate::support::{json_map, php};

/// PHP `array{id: int, category_id: int, name_ar: string, name_en: string, image_path: string, image_url: string,
/// attributes: array<string, string|null>|null, is_active: bool, created_at: string|null, updated_at: string|null}`.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PresentedCharacter {
  pub id: i64,
  pub category_id: i64,
  pub name_ar: String,
  pub name_en: String,
  pub image_path: String,
  pub image_url: String,
  pub attributes: Value,
  pub is_active: bool,
  pub created_at: Option<String>,
  pub updated_at: Option<String>,
}

pub async fn present(character: &GuessWhoCharacter) -> laravel::Result<PresentedCharacter> {
  Ok(PresentedCharacter {
    id: character.id,
    category_id: character.category_id,
    name_ar: character.name_ar.clone(),
    name_en: character.name_en.clone(),
    image_path: character.image_path.clone(),
    image_url: character.image_url().await?,
    // A keyed map: always a JSON object, `{}` when every attribute was cleared.
    attributes: attributes(character.attributes.as_ref()),
    is_active: character.is_active,
    created_at: character.created_at.as_ref().map(php::to_json),
    updated_at: character.updated_at.as_ref().map(php::to_json),
  })
}

/// A character as the MCP tools return it: its category's Arabic name
/// (load `category:id,name_ar`), and its traits unless `with_attributes`
/// is false (the list leaves them out).
///
/// PORT NOTE: PHP's default `$withAttributes = true` is an argument that every caller passes.
///
/// PORT NOTE: a relation never loads lazily here (queries.md section 8). A `category` that the caller did not load is
/// read with `GuessWhoCategory::find`, the query of PHP's lazy load.
///
/// PORT NOTE: `getAttribute('attributes')` is the `array` cast, which decoded every JSON object into a PHP array.
/// `php_array` prints the stored JSON as `json_encode` printed that array, whatever form a writer stored.
pub async fn for_agent(character: &GuessWhoCharacter, with_attributes: bool) -> laravel::Result<Value> {
  let category_name_ar = match character.category.try_loaded() {
    Some(category) => Some(category.name_ar.clone()),
    None => GuessWhoCategory::find(character.category_id).await?.map(|category| category.name_ar),
  };

  let mut row = json!({
    "id": character.id,
    "category_id": character.category_id,
    "category_name_ar": category_name_ar,
    "name_ar": character.name_ar,
    "name_en": character.name_en,
    "image_path": character.image_path,
  });

  if with_attributes {
    row["attributes"] = character.attributes.clone().map_or(Value::Null, php_array);
  }

  row["is_active"] = json!(character.is_active);

  Ok(row)
}

/// The traits as stored, with every value a string or null: writes are
/// validated that way, and this keeps a hand-edited row to the contract.
///
/// PORT NOTE: `is_array` is true for a JSON object and a JSON list. A list is keyed by position, as PHP keyed it.
/// `(string)` of a scalar is `php::value_to_string`.
fn attributes(stored: Option<&Value>) -> Value {
  let pairs: Vec<(String, &Value)> = match stored {
    Some(Value::Object(map)) => map.iter().map(|(name, value)| (name.clone(), value)).collect(),
    Some(Value::Array(list)) => list.iter().enumerate().map(|(name, value)| (name.to_string(), value)).collect(),
    _ => return Value::Null,
  };

  let mut traits = Map::new();
  for (name, value) in pairs {
    let is_scalar = matches!(value, Value::Bool(_) | Value::Number(_) | Value::String(_));
    traits.insert(
      name,
      if is_scalar {
        Value::String(php::value_to_string(value))
      } else {
        Value::Null
      },
    );
  }

  json_map::of(Value::Object(traits))
}

/// A decoded `array` cast as `json_encode` prints it, at any depth: an object whose keys are 0 to n-1 in order, the
/// empty one too, is a list (`{}` prints `[]`), and a whole float prints as an integer (`1.0` prints `1`).
fn php_array(value: Value) -> Value {
  match value {
    Value::Object(map) if map.keys().enumerate().all(|(index, key)| *key == index.to_string()) => {
      Value::Array(map.into_iter().map(|(_, item)| php_array(item)).collect())
    }
    Value::Object(map) => Value::Object(map.into_iter().map(|(key, item)| (key, php_array(item))).collect()),
    Value::Array(items) => Value::Array(items.into_iter().map(php_array).collect()),
    other => php::whole_floats_as_integers(other),
  }
}

// PORT STATUS
//   source:     app/Services/GuessWho/GuessWhoCharacterPresenter.php (84 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free async fns: present(&GuessWhoCharacter) -> laravel::Result<PresentedCharacter> (a Serialize struct in the PHP key order) and for_agent(&GuessWhoCharacter, bool) -> laravel::Result<serde_json::Value> (attributes only when the bool is true, the PHP default true is passed by the caller); for_agent reads a loaded category with try_loaded() and else queries GuessWhoCategory::find, the query of PHP's lazy load; present's attributes always prints an object or null, as JsonMap::of did; for_agent's attributes goes through the private php_array, the PHP array form of the cast (an empty or 0..n-1 object prints as a list, whole floats as integers); timestamps print through php::to_json; sources: BelongsTo::try_loaded compiled in the green transit_presenter.rs (porting/green.txt, database model/loaded.rs:438), Model::find is verified.md 11.5, row["key"] = .. is serde_json's own IndexMut
//   review:     2 fixed, 1 rejected
