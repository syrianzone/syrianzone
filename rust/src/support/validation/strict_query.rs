//! A query string validated as PHP validated it. `$request->validate([..])` on a GET route answered 422 for a bad
//! filter. `Query<T>` drops a bad optional value without a word and answers 400 for a bad required one.
//!
//! `strict_query` reads the query string the way PHP fills `$_GET`, trims every string and makes an empty one `null`
//! as the global middleware of the PHP app did (`TrimStrings`, `ConvertEmptyStringsToNull`), runs the declared rules
//! of the struct over the result, and then decodes the struct as `Query<T>` does:
//!
//! ```ignore
//! use crate::support::validation::strict_query::strict_query;
//!
//! pub async fn index(request: Request) -> laravel::Result<Response> {
//!   let filters: HotelFiltersQuery = strict_query(&request).await?;
//!   // ..
//! }
//! ```
//!
//! No validated GET endpoint of the PHP app declares an array or a nested field: the 35 rule sets are flat (`q`,
//! `page`, `status`, `lat` and so on). The bracket keys still matter, because the PHP tests send them to flat
//! filters: `?q[]=x` and `?q[a]=x` make `q` an array in PHP, the `string` rule fails, and the answer is a 422 on
//! `q` (`tests/Feature/PublicApiQueryValidationTest.php`). `parse_query` builds the same array, and a text rule of
//! the struct (`max_length`, `one_of`) then fails on it with "must be a string". A field with no rule at all still
//! falls back, so give every filter the rules of its PHP line.
//!
//! An empty value (`?q=`) reaches the rules as `null`. The macro marks every `Option<T>` field nullable, so `null`
//! passes there, and it fails every other field. So the type follows the PHP rule: `nullable|string` is
//! `Option<String>`, and `sometimes|string` without `nullable` is a `String` with `#[default]`, which answers 422
//! for `?q=` as PHP did.
//!
//! Golden values for `parse_query`: the `parse_str` records of `tests/fixtures/golden/hash_url.json`.

use laravel::http::{QueryInput, Request};
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

use crate::support::php;

/// PHP `$request->validate($rules)` on a GET route, for a `#[laravel::query]` struct that carries the rules: a
/// value that fails a rule is a 422 with the messages of the struct. A valid query decodes as `Query<T>` decodes it.
pub async fn strict_query<T>(request: &Request) -> laravel::Result<T>
where
  T: DeserializeOwned + QueryInput + Send,
{
  let query = parse_query(request.uri().query().unwrap_or_default());
  let input: Map<String, Value> = query.into_iter().map(|(key, value)| (key, normalize(value))).collect();

  T::declared_rules().validate(&input).await?;

  request.query::<T>().await
}

/// What the global middleware of Laravel PHP did to the input before a rule saw it: `TrimStrings` trims every
/// string as `Str::trim` does, and `ConvertEmptyStringsToNull` makes an empty string `null`, also inside an array.
fn normalize(value: Value) -> Value {
  match value {
    Value::String(text) => match php::str_trim(&text) {
      "" => Value::Null,
      trimmed => Value::String(trimmed.to_owned()),
    },
    Value::Array(items) => Value::Array(items.into_iter().map(normalize).collect()),
    Value::Object(map) => Value::Object(map.into_iter().map(|(key, item)| (key, normalize(item))).collect()),
    other => other,
  }
}

/// The most variables PHP reads from one query string (`max_input_vars`).
const MAX_VARIABLES: usize = 1000;

/// The deepest bracket nesting PHP reads (`max_input_nesting_level`).
const MAX_NESTING: usize = 64;

/// PHP `parse_str($query, $result)`, which is how PHP fills `$_GET`: `a[]=1&a[]=2` is a list, `a[b]=c` is a map,
/// the last value of a plain key wins, a space or a dot in a name is `_`, and a key without `=` has the value `""`.
/// A PHP array whose keys are 0, 1, 2 in order is a JSON list, and any other array is a JSON object.
pub fn parse_query(query: &str) -> Map<String, Value> {
  let mut root = Branch::default();
  for pair in query.split('&').filter(|pair| !pair.is_empty()).take(MAX_VARIABLES) {
    let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
    let name = url_decode(name);
    // PHP reads the name as a C string: it ends at a NUL byte.
    let name = name.split('\0').next().unwrap_or_default();
    register(&mut root, name, url_decode(value));
  }

  root.entries.into_iter().map(|(key, node)| (key, node.into_value())).collect()
}

/// PHP `urldecode`: `+` is a space and `%XX` is a byte. Bytes that are not UTF-8 become U+FFFD.
fn url_decode(text: &str) -> String {
  let bytes = text.as_bytes();
  let hex = |at: usize| bytes.get(at).and_then(|byte| char::from(*byte).to_digit(16));
  let mut out = Vec::with_capacity(bytes.len());
  let mut at = 0;
  while at < bytes.len() {
    match (bytes[at], hex(at + 1), hex(at + 2)) {
      (b'+', _, _) => out.push(b' '),
      (b'%', Some(high), Some(low)) => {
        out.push(u8::try_from(high * 16 + low).unwrap_or(b'?'));
        at += 2;
      }
      (byte, _, _) => out.push(byte),
    }
    at += 1;
  }

  String::from_utf8_lossy(&out).into_owned()
}

enum Node {
  Leaf(String),
  Branch(Branch),
}

impl Node {
  fn into_value(self) -> Value {
    match self {
      Self::Leaf(text) => Value::String(text),
      Self::Branch(branch) => {
        let is_list = branch.entries.iter().enumerate().all(|(index, (key, _))| *key == index.to_string());
        if is_list {
          Value::Array(branch.entries.into_iter().map(|(_, node)| node.into_value()).collect())
        } else {
          Value::Object(branch.entries.into_iter().map(|(key, node)| (key, node.into_value())).collect())
        }
      }
    }
  }
}

/// A PHP array: its entries in the order they were added, and the index that `[]` gives the next one.
#[derive(Default)]
struct Branch {
  entries: Vec<(String, Node)>,
  next_index: Option<i64>,
}

impl Branch {
  /// Sets a key, in place when the array has it already.
  fn set(&mut self, key: &str, node: Node) -> &mut Node {
    // An integer key moves the next index of `[]` past it, as in a PHP array.
    if let Some(index) = integer_key(key)
      && self.next_index.is_none_or(|next| index >= next)
    {
      self.next_index = Some(index.saturating_add(1));
    }
    let at = match self.entries.iter().position(|(existing, _)| existing == key) {
      Some(at) => {
        self.entries[at].1 = node;
        at
      }
      None => {
        self.entries.push((key.to_owned(), node));
        self.entries.len() - 1
      }
    };

    &mut self.entries[at].1
  }

  /// PHP `$array[] = $node`.
  fn append(&mut self, node: Node) -> &mut Node {
    let key = self.next_index.unwrap_or(0).to_string();

    self.set(&key, node)
  }

  /// The array under a key, or under `[]` for `None`. A value that is not an array is replaced by an empty one.
  fn child(&mut self, key: Option<&str>) -> &mut Branch {
    let node = match key {
      None => self.append(Node::Branch(Branch::default())),
      Some(key) => {
        let exists = self
          .entries
          .iter()
          .any(|(existing, node)| existing == key && matches!(node, Node::Branch(_)));
        if !exists {
          self.set(key, Node::Branch(Branch::default()));
        }
        let at = self.entries.iter().position(|(existing, _)| existing == key).unwrap_or_default();
        &mut self.entries[at].1
      }
    };
    match node {
      Node::Branch(branch) => branch,
      Node::Leaf(_) => unreachable!("the node was made a branch above"),
    }
  }
}

/// The integer that PHP makes of an array key: a decimal integer in its plain form. `"08"` and `"-0"` stay strings.
fn integer_key(key: &str) -> Option<i64> {
  let digits = key.strip_prefix('-').unwrap_or(key);
  let plain = key == "0" || (!digits.is_empty() && !digits.starts_with('0') && digits.bytes().all(|byte| byte.is_ascii_digit()));

  if plain { key.parse().ok() } else { None }
}

/// PHP `php_register_variable_ex`: puts one `name=value` into the array.
fn register(root: &mut Branch, name: &str, value: String) {
  let name = name.trim_start_matches(' ');
  let open = name.find('[');
  let mut head: String = name[..open.unwrap_or(name.len())]
    .chars()
    .map(|c| if c == ' ' || c == '.' { '_' } else { c })
    .collect();
  if head.is_empty() {
    return;
  }

  // The keys in brackets after the name. `None` is `[]`.
  let mut keys: Vec<Option<&str>> = Vec::new();
  let mut rest = open.map_or("", |open| &name[open..]);
  while let Some(inner) = rest.strip_prefix('[') {
    // PHP looks past one whitespace character for the `]` of `[]`, and keeps it in a key.
    let skipped = usize::from(inner.starts_with([' ', '\t', '\n', '\r', '\u{b}', '\u{c}']));
    if inner[skipped..].starts_with(']') {
      keys.push(None);
      rest = &inner[skipped + 1..];
    } else if let Some(close) = inner[skipped..].find(']') {
      keys.push(Some(&inner[..skipped + close]));
      rest = &inner[skipped + close + 1..];
    } else {
      // Not a key: at the top the bracket and what follows join the name, and deeper they are dropped.
      if keys.is_empty() {
        head.push('_');
        head.extend(inner.chars().map(|c| if matches!(c, ' ' | '.' | '[') { '_' } else { c }));
      }
      break;
    }
    if keys.len() > MAX_NESTING {
      return;
    }
  }

  let mut branch = root;
  let mut key = Some(head.as_str());
  for next in keys {
    branch = branch.child(key);
    key = next;
  }
  match key {
    Some(key) => branch.set(key, Node::Leaf(value)),
    None => branch.append(Node::Leaf(value)),
  };
}

#[cfg(test)]
mod tests {
  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/hash_url.json");

  #[test]
  fn a_query_string_parses_as_php_parses_it() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in cases.iter().filter(|case| case["fn"] == "parse_str") {
      let query = case["args"][0].as_str().expect("a query string");
      assert_eq!(Value::Object(parse_query(query)), case["out"], "parse_str({query:?})");
      checked += 1;
    }
    assert!(checked > 80, "the golden file lost cases: {checked}");
  }

  #[test]
  fn the_input_is_trimmed_and_an_empty_string_is_null() {
    let input = Value::Object(parse_query("q=+%C2%A0abc%E2%80%8B+&empty=&spaces=+++&tags[]=+a+&tags[]=&m[k]=%09v"));
    assert_eq!(
      normalize(input),
      serde_json::json!({ "q": "abc", "empty": null, "spaces": null, "tags": ["a", null], "m": { "k": "v" } })
    );
  }

  #[test]
  fn a_bracket_key_on_a_flat_filter_is_an_array() {
    assert_eq!(Value::Object(parse_query("q[]=x")), serde_json::json!({ "q": ["x"] }));
    assert_eq!(Value::Object(parse_query("q[a]=x")), serde_json::json!({ "q": { "a": "x" } }));
    assert_eq!(
      Value::Object(parse_query("q=%D8%AF%D9%85%D8%B4%D9%82&page=2")),
      serde_json::json!({ "q": "دمشق", "page": "2" })
    );
  }
}
