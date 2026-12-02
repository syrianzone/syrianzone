use laravel::db::{self, AnyTransaction};
use serde_json::{Map, Value};

use crate::support::php;

/// The first seed omitted explicit `null` entries for an axis that does not apply, so a figure saved with N/A axes
/// (ret_rec, ris_communal) was stored with those keys missing rather than null and the editor rendered them blank.
/// Backfill the full 11-axis vector for every already-seeded row.
const AXIS_IDS: [&str; 11] = [
  "auth_lib",
  "rel_sec",
  "soc_cap",
  "nat_glob",
  "mil_pac",
  "ret_rec",
  "central_federal",
  "identity_civic",
  "ris_communal",
  "women_rights",
  "sect_memory",
];

// TODO(port): unverified, #[db(json)] Value on a MySQL JSON column and on SQLite text (from_row.rs:36-48).
#[derive(db::FromRow)]
struct Row {
  id: i64,
  #[db(json)]
  positions: Value,
}

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // PORT NOTE: PHP read `positions` as text and skipped a row whose text was not JSON. sqlx does not decode a MySQL
  // JSON column into a String, so the column is read as JSON, and text that is not JSON fails the read.
  // PERF(port): each() read the table 1000 rows at a time.
  let rows = db::query!(tx, "SELECT id, positions FROM compass_figures ORDER BY id")
    .select_as::<Row>()
    .await?;
  for row in rows {
    let positions = row.positions;
    if !(positions.is_array() || positions.is_object()) {
      continue;
    }

    let mut normalised = Map::new();
    for axis in AXIS_IDS {
      let value = positions.get(axis).filter(|value| !value.is_null());
      normalised.insert(
        axis.to_string(),
        value.map_or(Value::Null, |value| Value::from(php::value_to_float(value))),
      );
    }

    if identical(&normalised, &positions) {
      continue;
    }

    let id = row.id;
    let positions = php::json_encode(&Value::Object(normalised), php::JsonFlags::UNESCAPED_UNICODE);
    db::query!(tx, "UPDATE compass_figures SET positions = {positions} WHERE id = {id}")
      .update()
      .await?;
  }

  Ok(())
}

/// PHP `$normalised === $positions`: the same keys in the same order, and every stored value is null or a float
/// already. A stored integer is not identical to its float. `Map == Map` ignores the key order, and a serde_json
/// number compares as its text, so both are checked by hand.
fn identical(normalised: &Map<String, Value>, positions: &Value) -> bool {
  let Some(positions) = positions.as_object() else {
    return false;
  };

  normalised.len() == positions.len()
    && normalised.iter().zip(positions).all(|((axis, value), (key, stored))| {
      let same = if value.is_null() {
        stored.is_null()
      } else {
        stored.is_f64() && stored.as_f64() == value.as_f64()
      };
      axis == key && same
    })
}

// PORT STATUS
//   source:     database/migrations/2026_10_04_030000_backfill_compass_figure_positions.php (46 lines)
//   confidence: medium
//   todos:      1
//   notes:      class C, ported in full. Calls php::json_encode, php::JsonFlags and php::value_to_float from src/support/php.rs (php/json.rs:59, php/number.rs:171). Runs on MySQL in CI, where the keys of a JSON column come back sorted, so every row is rewritten there with equal content: not observed yet. down() is empty in PHP.
//   review:     3 fixed, 0 rejected
