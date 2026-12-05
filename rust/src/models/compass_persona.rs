use laravel::db::Condition;
use laravel::model::model;
use laravel::time::Timestamp;
use serde::Serialize;
use serde_json::{Value, json};

use crate::support::{eloquent, json_map, php};

/// A persona (spectrum): the umbrella label a finished compass run resolves to.
///
/// Chosen by the same whitened distance the figures use, against `center`, with
/// optional `ranges` acting as per-axis windows that filter out personas whose
/// window the run's score does not fall inside. `slug` is the stable id written
/// onto a result and read back by the stats page.
///
/// PORT NOTE: the model's own JSON prints a stored empty JSON object as `{}`, also a nested one, and a stored object
/// with the keys 0 to n-1 in order (`{"0":"a"}`) as an object. The `array` cast (`json_decode(.., true)`) made both
/// PHP arrays, which PHP printed as lists (`[]`, `["a"]`). The payload methods are the PHP shapes, so a caller
/// prints those and not the model.
#[model(table = "compass_personas")]
pub struct CompassPersona {
  pub id: i64,
  pub slug: String,
  pub name: String,
  pub icon: Option<String>,
  pub short: Option<String>,
  #[serde(serialize_with = "eloquent::array")]
  pub stances: Value,
  pub factoid: Option<String>,
  #[serde(serialize_with = "eloquent::array")]
  pub center: Value,
  #[serde(serialize_with = "eloquent::array")]
  pub ranges: Option<Value>,
  #[default]
  pub enabled: bool,
  #[default]
  pub sort_order: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

/// The shape of `to_persona_payload()`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct CompassPersonaPayload {
  pub id: String,
  pub name: String,
  pub icon: String,
  pub short: String,
  pub stances: Value,
  pub factoid: String,
  pub center: Value,
  pub ranges: Value,
}

/// The shape of `to_admin_payload()`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompassPersonaAdminPayload {
  pub id: i64,
  pub slug: String,
  pub name: String,
  pub icon: Option<String>,
  pub short: Option<String>,
  pub stances: Value,
  pub factoid: Option<String>,
  pub center: Value,
  pub ranges: Value,
  pub enabled: bool,
  pub sort_order: i64,
}

impl CompassPersona {
  pub fn scope_enabled() -> Condition {
    Self::enabled.eq(true)
  }

  /// The shape the client engine expects (mirrors data/spectra.ts).
  ///
  /// A persona's public identity is its slug, sent as `id`: the engine
  /// matches on it, saved results store it (`spectrum`) and the stats count
  /// by it, so it must not change when the row is renumbered. The numeric
  /// row id is an admin detail; to_admin_payload() carries both.
  pub fn to_persona_payload(&self) -> laravel::Result<CompassPersonaPayload> {
    Ok(CompassPersonaPayload {
      id: self.slug.clone(),
      name: self.name.clone(),
      icon: self.icon.clone().unwrap_or_else(|| "Shield".to_owned()),
      short: self.short.clone().unwrap_or_default(),
      stances: php::whole_floats_as_integers(decoded(or_empty(Some(&self.stances)))),
      factoid: self.factoid.clone().unwrap_or_default(),
      center: map_of(Some(&self.center))?,
      ranges: map_of(self.ranges.as_ref())?,
    })
  }

  /// The persona as the admin roster shows it. `center` and `ranges` are
  /// keyed by axis id, so they are always JSON objects.
  pub fn to_admin_payload(&self) -> laravel::Result<CompassPersonaAdminPayload> {
    Ok(CompassPersonaAdminPayload {
      id: self.id,
      slug: self.slug.clone(),
      name: self.name.clone(),
      icon: self.icon.clone(),
      short: self.short.clone(),
      stances: php::whole_floats_as_integers(array_values(or_empty(Some(&self.stances)))?),
      factoid: self.factoid.clone(),
      center: map_of(Some(&self.center))?,
      ranges: map_of(self.ranges.as_ref())?,
      enabled: self.enabled,
      sort_order: self.sort_order,
    })
  }
}

/// PHP `$stored ?? []`: a NULL column and a stored JSON `null` are both the empty array.
fn or_empty(stored: Option<&Value>) -> Value {
  match stored {
    Some(stored) if !stored.is_null() => stored.clone(),
    _ => json!([]),
  }
}

// PORT NOTE: `JsonMap::of($stored ?? [])`. The whole floats become integers here, because PHP decoded the column
// and `json_encode` then printed 1.0 as `1`. A stored scalar is the TypeError of `JsonMap::of(array $map)`, a 500:
// `json_map::of` lets a scalar pass, so the check is here.
fn map_of(stored: Option<&Value>) -> laravel::Result<Value> {
  let stored = or_empty(stored);
  if !(stored.is_array() || stored.is_object()) {
    return Err(laravel::Error::msg(
      "App\\Support\\JsonMap::of(): Argument #1 ($map) must be of type array",
    ));
  }

  Ok(php::whole_floats_as_integers(json_map::of(stored)))
}

// PORT NOTE: the `array` cast decoded a stored JSON object to a PHP array, and `json_encode` prints a PHP array with
// the keys 0 to n-1 in order as a list: `{}` is `[]`, and `{"0":"a","1":"b"}` is `["a","b"]`. Only the top level
// is done here: a nested empty object stays `{}`. The writes store a list.
fn decoded(value: Value) -> Value {
  match value {
    Value::Object(map) if map.keys().enumerate().all(|(index, key)| *key == index.to_string()) => {
      Value::Array(map.into_iter().map(|(_, item)| item).collect())
    }
    other => other,
  }
}

/// PHP `array_values`: the values of a map as a list, and a list as it is. A stored scalar is the PHP TypeError, a
/// 500.
fn array_values(value: Value) -> laravel::Result<Value> {
  match value {
    Value::Object(map) => Ok(Value::Array(map.into_iter().map(|(_, item)| item).collect())),
    Value::Array(items) => Ok(Value::Array(items)),
    _ => Err(laravel::Error::msg("array_values(): Argument #1 ($array) must be of type array")),
  }
}

// PORT STATUS
//   source:     app/Models/CompassPersona.php (90 lines)
//   confidence: high
//   todos:      0
//   notes:      the payloads are Serialize structs with the PHP keys in order (models.md section 4), the admin one camelCase; stances and center are serde_json::Value on NOT NULL json columns, ranges is Option<Value>; eloquent::array on center and ranges for the model's own JSON, php::whole_floats_as_integers in the payloads; or_empty, map_of, decoded and array_values are private helpers of this file (no shared array_values in foundation.md); to_persona_payload and to_admin_payload return laravel::Result, because a stored scalar in center, ranges or (admin only) stances is an Err (laravel::Error::msg, a 500) as the PHP TypeError was, so a caller writes `?`; to_persona_payload prints a stored object with the keys 0 to n-1 as a list, as the PHP decode did (top level only); stances has eloquent::array too; the model's own JSON prints a stored empty object, and a stored object with the keys 0 to n-1, as objects where PHP printed lists (PORT NOTE); scope_enabled is a Condition; sort_order is i64 on an unsigned integer.
//   review:     6 fixed, 0 rejected
