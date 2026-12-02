//! A keyed map that is always a JSON object: the port of `App\Support\JsonMap`.
//!
//! PHP encodes an empty array as `[]` and a list as `[..]`, so a map that is empty, or that a client stored as a
//! list, would change its JSON type with its content. `JsonMap::of` sends an object in both cases. In Rust only a
//! `serde_json::Value::Array` has that problem: a `Map`, an `IndexMap` and a struct always print as an object and
//! need no call.
//!
//! Golden values: the `json_map` records of `tests/fixtures/golden/eloquent.json`.

use serde_json::Value;

/// PHP `JsonMap::of($map)`: a list, also an empty one, becomes an object keyed by position (`["a"]` is
/// `{"0":"a"}`, `[]` is `{}`). Any other value passes as it is. Only the top level changes.
pub fn of(map: Value) -> Value {
  match map {
    Value::Array(items) => Value::Object(items.into_iter().enumerate().map(|(index, item)| (index.to_string(), item)).collect()),
    other => other,
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  const GOLDEN: &str = include_str!("../../tests/fixtures/golden/eloquent.json");

  #[test]
  fn a_map_prints_what_php_prints() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in cases.iter().filter(|case| case["fn"] == "json_map") {
      let json = serde_json::to_string(&of(case["args"][0].clone())).expect("the map serializes");
      assert_eq!(Value::from(json), case["out"], "JsonMap::of({})", case["args"][0]);
      checked += 1;
    }
    assert_eq!(checked, 10);
  }
}

// PORT STATUS
//   source:     app/Support/JsonMap.php (30 lines)
//   confidence: high
//   todos:      0
//   notes:      written with the shared foundation files, because `eloquent::json_map` calls it
//   review:     0 fixed, 0 rejected
