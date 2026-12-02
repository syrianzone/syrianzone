//! The one table of public pages: `resources/data/seo.json`.
//!
//! A page is one record there: its path, title, description, share card, og:type, JSON-LD type, breadcrumb parent
//! and sitemap priority. `SeoMeta`, `Og\StaticCards`, `SitemapBuilder` and the share card renderer in `scripts/og`
//! all read the same file, so a page cannot be added to one and forgotten in another. See docs/guidelines/seo.md.
//!
//! A missing or malformed file is a deploy error, not a runtime condition: it would empty every <head> on the site,
//! so it is an `Err` instead.
//!
//! PORT NOTE: a page record is a `&'static serde_json::Value`, borrowed from the memo of `facts::json`. Every reader
//! returns `laravel::Result`, because `data` can fail where PHP threw. PHP rebuilt the two memos each request under
//! FPM, and Rust keeps them for the process.
//!
//! PORT NOTE: after a failure PHP kept the `$pages` memo at what it had (`[]`, or the rows before the bad one), so
//! in the same request a later `get` gave null and `card`, `schema`, `type`, `parent` and `breadcrumb_label` gave
//! their defaults, while `data()` threw again on each call. Rust keeps no partial memo: every reader returns the
//! `Err` again on every call until the file is right.

use std::sync::OnceLock;

use indexmap::IndexMap;
use serde_json::Value;

use crate::support::facts;
use crate::support::php;

static DATA: OnceLock<&'static Value> = OnceLock::new();

/// path => record
static PAGES: OnceLock<IndexMap<String, &'static Value>> = OnceLock::new();

/// One page's record, or `None` when the path is not a fixed page.
///
/// The record has `path`, `title`, `description`, `card`, and the optional `type`, `schema`, `suffix`, `parent` and
/// `parentLabel`.
pub fn get(path: &str) -> laravel::Result<Option<&'static Value>> {
  Ok(pages()?.get(path).copied())
}

/// Every fixed page path, in declaration order.
pub fn paths() -> laravel::Result<Vec<String>> {
  Ok(pages()?.keys().cloned().collect())
}

/// The fixed pages as the sitemap lists them: [path, priority, changefreq].
///
/// Priority and changefreq are record fields, so a page reaches the sitemap by having a record here rather than by
/// a second hand-kept list; a record opts out with `"sitemap": false`. Google ignores priority and almost ignores
/// changefreq, but the crawlers that still read them get a value.
pub fn sitemap_pages() -> laravel::Result<Vec<(String, f64, String)>> {
  let mut pages_out = Vec::new();

  for (path, page) in pages()? {
    if field(Some(*page), "sitemap") == Some(&Value::Bool(false)) {
      continue;
    }

    pages_out.push((
      path.clone(),
      field(Some(*page), "priority").map_or(0.5, php::value_to_float),
      field(Some(*page), "changefreq").map_or_else(|| "monthly".to_owned(), php::value_to_string),
    ));
  }

  Ok(pages_out)
}

/// The share-card slug of a fixed page.
pub fn card(path: &str) -> laravel::Result<Option<String>> {
  let card = field(get(path)?, "card");

  Ok(card.and_then(Value::as_str).map(str::to_owned))
}

/// The fixed-page cards, as path => slug. This is what the card renderer and `StaticCards::forPath()` read;
/// `resources/og/cards.json` no longer repeats the path list.
pub fn card_paths() -> laravel::Result<IndexMap<String, String>> {
  let mut paths = IndexMap::new();
  for (path, page) in pages()? {
    paths.insert(path.clone(), php::value_to_string(offset(*page, "card")?));
  }

  Ok(paths)
}

/// The JSON-LD type of the page node; a plain WebPage unless the record says otherwise.
pub fn schema(path: &str) -> laravel::Result<String> {
  Ok(field(get(path)?, "schema").map_or_else(|| "WebPage".to_owned(), php::value_to_string))
}

/// The og:type of the page; `website` unless the record says otherwise.
pub fn r#type(path: &str) -> laravel::Result<String> {
  Ok(field(get(path)?, "type").map_or_else(|| "website".to_owned(), php::value_to_string))
}

/// The breadcrumb parent of a nested page as [path, label]. The label is the parent page's own name, unless the
/// record overrides it with `parentLabel` (for a parent whose full title is too long to repeat in a breadcrumb).
pub fn parent(path: &str) -> laravel::Result<Option<(String, String)>> {
  let page = get(path)?;
  let parent = field(page, "parent");
  let Some(parent) = parent.and_then(Value::as_str) else {
    return Ok(None);
  };

  let label = match field(page, "parentLabel") {
    Some(label) => Some(label),
    None => field(get(parent)?, "title"),
  };

  Ok(label.map(|label| (parent.to_owned(), php::value_to_string(label))))
}

/// Optional short label for the current page's final breadcrumb item.
pub fn breadcrumb_label(path: &str) -> laravel::Result<Option<String>> {
  let label = field(get(path)?, "breadcrumbLabel");

  Ok(label.and_then(Value::as_str).filter(|label| !label.is_empty()).map(str::to_owned))
}

/// The GET routes that answer without being a page (endpoints, shims, infrastructure), as route URIs without the
/// leading slash.
pub fn non_pages() -> laravel::Result<Vec<String>> {
  // PORT NOTE: PHP returned the decoded list as it was, typed `list<string>` by a docblock only.
  let non_pages = rows(field(Some(data()?), "non_pages")).into_iter().map(php::value_to_string).collect();

  Ok(non_pages)
}

fn pages() -> laravel::Result<&'static IndexMap<String, &'static Value>> {
  if let Some(pages) = PAGES.get() {
    return Ok(pages);
  }

  // PORT NOTE: PHP set the memo to `[]` before the read, so later calls of the same request after a malformed file
  // saw no pages. Rust returns the error each time (the file comment has the whole difference).
  let mut pages = IndexMap::new();
  for row in rows(field(Some(data()?), "pages")) {
    pages.insert(php::value_to_string(offset(row, "path")?), row);
  }

  Ok(PAGES.get_or_init(|| pages))
}

fn data() -> laravel::Result<&'static Value> {
  if let Some(data) = DATA.get() {
    return Ok(data);
  }

  let data = facts::json("seo")?;
  if !field(Some(data), "pages").is_some_and(|pages| pages.is_array() || pages.is_object()) {
    return Err(laravel::Error::msg("Malformed SEO page table: resources/data/seo.json"));
  }

  Ok(DATA.get_or_init(|| data))
}

// ***** PHP array idioms over a decoded file (no PHP source) *****

/// PHP `$array[$key] ?? null`, also when `$array` itself is null: `None` for a missing key and for a JSON `null`.
fn field(array: Option<&'static Value>, key: &str) -> Option<&'static Value> {
  array.and_then(|array| array.get(key)).filter(|value| !value.is_null())
}

/// PHP `$array[$key]` with no `??`: a missing key was a warning that Laravel raised as an `ErrorException`, and a
/// row that is not an array failed too. A JSON `null` is a key that exists.
fn offset(array: &'static Value, key: &str) -> laravel::Result<&'static Value> {
  array
    .get(key)
    .ok_or_else(|| laravel::Error::msg(format!("Undefined array key \"{key}\"")))
}

/// What a PHP `foreach` over `$value ?? []` visits: the items of a list, or the values of a map.
fn rows(value: Option<&'static Value>) -> Vec<&'static Value> {
  match value {
    Some(Value::Array(items)) => items.iter().collect(),
    Some(Value::Object(map)) => map.values().collect(),
    _ => Vec::new(),
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Pages.php (181 lines)
//   confidence: medium
//   todos:      0
//   notes:      every reader is sync and returns laravel::Result; a record is a &'static serde_json::Value; type is pages::r#type; sitemap_pages returns Vec<(String, f64, String)> and parent Option<(String, String)> (tuples print as JSON lists, a whole f64 priority needs php::num before it reaches JSON); the memos live for the process; the first call must be inside the application (facts::json reads config); a record without path (in pages) or without card (in card_paths) is an Err, as PHP threw
//   review:     3 fixed, 0 rejected
