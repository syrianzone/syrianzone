//! A JSON object whose keys belong to its author, not to the API: a board widget's own settings, a GeoJSON
//! feature's `properties`, an editor-managed settings blob.
//!
//! PORT NOTE: PHP has a class that is never instantiated, a marker that Scramble reads in a `@return` shape. Rust
//! handlers use it as the type of such a field (DECISIONS.md, Tests), so it is an alias of `serde_json::Value`: the
//! value prints as it was stored, also a PHP `[]`.

pub type FreeFormJson = serde_json::Value;

// PORT STATUS
//   source:     app/Support/ApiDocs/FreeFormJson.php (18 lines)
//   confidence: high
//   todos:      0
//   notes:      a type alias of serde_json::Value; FreeFormJsonToSchema (Scramble) is not ported
//   review:     0 fixed, 0 rejected
