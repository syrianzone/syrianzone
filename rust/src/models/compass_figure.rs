use laravel::db::Condition;
use laravel::model::model;
use laravel::time::Timestamp;
use serde::Serialize;
use serde_json::{Value, json};

use crate::support::{eloquent, json_map, php};

/// A character/personality on the compass: its position vector on the numeric
/// axes, its foreign-alignment bloc(s), and the portrait it renders.
///
/// Rows are admin-managed and DISABLED by default; the compass page is handed
/// only the enabled ones, so an operator chooses the roster deliberately.
///
/// PORT NOTE: the model's own JSON prints a stored empty JSON object as `{}`, also a nested one, and a stored object
/// with the keys 0 to n-1 in order (`{"0":"a"}`) as an object. The `array` cast (`json_decode(.., true)`) made both
/// PHP arrays, which PHP printed as lists (`[]`, `["a"]`). The payload methods are the PHP shapes, so a caller
/// prints those and not the model.
#[model(table = "compass_figures")]
pub struct CompassFigure {
  pub id: i64,
  pub name: String,
  pub category: String,
  #[default]
  pub align: String,
  #[serde(serialize_with = "eloquent::array")]
  pub positions: Value,
  pub image_path: Option<String>,
  pub image_url: Option<String>,
  #[default]
  pub enabled: bool,
  #[default]
  pub sort_order: i64,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

/// The shape of `to_figure_payload()`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct CompassFigurePayload {
  pub name: String,
  pub category: String,
  pub align: String,
  pub positions: Value,
  pub image: Option<String>,
}

/// The shape of `to_admin_payload()`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompassFigureAdminPayload {
  pub id: i64,
  pub name: String,
  pub category: String,
  pub align: String,
  pub positions: Value,
  pub image_path: Option<String>,
  pub image_url: Option<String>,
  pub enabled: bool,
  pub sort_order: i64,
}

impl CompassFigure {
  pub const CATEGORIES: &'static [&'static str] = &["founder", "baath", "islam", "civ", "kurd", "minority", "current"];

  pub fn scope_enabled() -> Condition {
    Self::enabled.eq(true)
  }

  /// The shape the client engine expects (mirrors data/figures.ts).
  pub fn to_figure_payload(&self) -> laravel::Result<CompassFigurePayload> {
    Ok(CompassFigurePayload {
      name: self.name.clone(),
      category: self.category.clone(),
      align: self.align.clone(),
      positions: map_of(&self.positions)?,
      image: self.image_url.clone().filter(|image_url| php::truthy_str(image_url)),
    })
  }

  /// The figure as the admin roster shows it. `positions` is keyed by axis
  /// id, so it is always a JSON object (`{}` when the figure has none).
  pub fn to_admin_payload(&self) -> laravel::Result<CompassFigureAdminPayload> {
    Ok(CompassFigureAdminPayload {
      id: self.id,
      name: self.name.clone(),
      category: self.category.clone(),
      align: self.align.clone(),
      positions: map_of(&self.positions)?,
      image_path: self.image_path.clone(),
      image_url: self.image_url.clone(),
      enabled: self.enabled,
      sort_order: self.sort_order,
    })
  }
}

// PORT NOTE: `JsonMap::of($this->positions ?? [])`. The whole floats become integers here, because PHP decoded the
// column and `json_encode` then printed 1.0 as `1`. A stored scalar is the TypeError of `JsonMap::of(array $map)`,
// a 500: `json_map::of` lets a scalar pass, so the check is here.
fn map_of(stored: &Value) -> laravel::Result<Value> {
  if !(stored.is_null() || stored.is_array() || stored.is_object()) {
    return Err(laravel::Error::msg(
      "App\\Support\\JsonMap::of(): Argument #1 ($map) must be of type array",
    ));
  }

  Ok(php::whole_floats_as_integers(json_map::of(if stored.is_null() {
    json!([])
  } else {
    stored.clone()
  })))
}

// PORT STATUS
//   source:     app/Models/CompassFigure.php (76 lines)
//   confidence: high
//   todos:      0
//   notes:      the payloads are Serialize structs with the PHP keys in order (models.md section 4), the admin one camelCase; positions is a serde_json::Value on a NOT NULL json column, with eloquent::array for the model's own JSON and php::whole_floats_as_integers in the payloads; CATEGORIES is a &[&str] for Rule::one_of; scope_enabled is a Condition; sort_order is i64 on an unsigned integer; map_of is a private helper for the `JsonMap::of(.. ?? [])` line that PHP wrote twice; to_figure_payload and to_admin_payload return laravel::Result, because a stored scalar in positions is an Err (laravel::Error::msg, a 500) as the PHP TypeError was, so a caller writes `?`; the model's own JSON prints a stored empty object, and a stored object with the keys 0 to n-1, as objects where PHP printed lists (PORT NOTE).
//   review:     3 fixed, 0 rejected
