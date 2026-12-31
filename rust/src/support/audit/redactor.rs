//! Masks credential-looking keys before a payload is written to an audit trail.
//!
//! Audit rows store what the caller sent, verbatim otherwise, so a token or a
//! password in a payload would be persisted in plaintext. Matching is recursive
//! and by pattern, not by exact key: a key is masked when it contains any
//! pattern, ignoring case and the `_`, `-` and space that separate its words, so
//! `access_token`, `newPassword` and `X-Api-Key` are caught without being
//! listed. Masking a harmless key that merely contains "token" costs a value in
//! a log; missing a credential stores it.
//!
//! The patterns are PATTERNS plus config('mcp.audit.redact'), shared by the
//! agent trail and the admin trail.

use serde_json::{Map, Value};

use crate::config::mcp::Mcp;
use crate::support::php;

pub const MASK: &str = "[redacted]";

const PATTERNS: [&str; 9] = [
  "token",
  "secret",
  "password",
  "passwd",
  "passphrase",
  "authorization",
  "apikey",
  "privatekey",
  "credential",
];

// PORT NOTE: PHP `array $data` is a JSON object here. Both callers pass one: the request input
// (AuditAdminWrites.php:100) and the tool arguments (AgentAudit.php:73, `mcp::tool::Args`).
// PORT NOTE: the result is a `Value`, because PHP printed an array with the keys 0 to n-1 in order as a list, at the
// top and at any depth, and a `Map` prints an object. The empty array is the common case: the row of a refused call
// stores `[]` (tests/Feature/Agent/RefusedToolCallAuditTest.php:44 and 65), and AgentTokenResource.php:58 sends it.
// So an object with the keys "0" to "n-1" in order, or with no key, comes out as a list.
pub fn redact(data: &Map<String, Value>) -> Value {
  let config = laravel::config();
  let mut patterns: Vec<String> = Vec::new();
  // PORT NOTE: no `(array)` cast and no `is_string` filter. The section field is a `Vec<String>` with no env
  // variable, filled from the literal list of config/mcp.php.
  let mcp = config.section::<Mcp>();
  for pattern in PATTERNS
    .iter()
    .map(|pattern| normalise(pattern))
    .chain(mcp.audit_redact.iter().map(|pattern| normalise(pattern)))
  {
    if php::truthy_str(&pattern) && !patterns.contains(&pattern) {
      patterns.push(pattern);
    }
  }

  walk(data, &patterns)
}

// PORT NOTE: the PHP closure `$walk` is two functions. A PHP array is a JSON object (string keys, tested) or a JSON
// list (int keys, never tested), and `walk_value` is the `is_array($value) ? $walk($value) : $value` of the loop.
fn walk(carry: &Map<String, Value>, patterns: &[String]) -> Value {
  let mut out = Map::new();
  for (key, value) in carry {
    if !is_int_key(key) && looks_secret(key, patterns) {
      out.insert(key.clone(), Value::String(MASK.to_owned()));

      continue;
    }

    out.insert(key.clone(), walk_value(value, patterns));
  }

  if out.keys().enumerate().all(|(index, key)| *key == index.to_string()) {
    return Value::Array(out.into_iter().map(|(_, value)| value).collect());
  }

  Value::Object(out)
}

// PORT NOTE: the `is_string($key)` of the loop. PHP turns an array key that is a decimal integer in canonical form
// ("0", "123", "-5", not "007", "+5" or "-0") into an int key, and the loop never tests an int key.
fn is_int_key(key: &str) -> bool {
  key.parse::<i64>().is_ok_and(|number| number.to_string() == key)
}

fn walk_value(value: &Value, patterns: &[String]) -> Value {
  match value {
    Value::Object(map) => walk(map, patterns),
    Value::Array(list) => Value::Array(list.iter().map(|item| walk_value(item, patterns)).collect()),
    _ => value.clone(),
  }
}

fn looks_secret(key: &str, patterns: &[String]) -> bool {
  let key = normalise(key);

  for pattern in patterns {
    if key.contains(pattern.as_str()) {
      return true;
    }
  }

  false
}

fn normalise(key: &str) -> String {
  key.to_lowercase().replace(['_', '-', ' '], "")
}

// PORT STATUS
//   source:     app/Support/Audit/Redactor.php (86 lines)
//   confidence: high
//   todos:      0
//   notes:      pub fn redact(data: &Map<String, Value>) -> Value, sync; the result is an object, or a list for an object with the keys "0" to "n-1" in order (so `[]` for an empty one) at any depth, as PHP printed it; a key that PHP held as an int is not tested (`is_int_key`), so a caller stores and prints the Value as it is; reads the Mcp section through laravel::config(), so a test needs an application
//   review:     3 fixed, 2 rejected
