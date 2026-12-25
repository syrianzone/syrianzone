//! The pre-rendered share cards of the fixed pages.
//!
//! Which page uses which card is one record per page in
//! `resources/data/seo.json` (see Pages). `resources/og/cards.json` holds only
//! what a card is drawn from (slug, wording, icon), and
//! `public/og/manifest.json`, written by `npm run og:build`, carries a content
//! hash per card. The hash goes into the URL as `?v=`: the files are served with
//! a year-long immutable cache, so a redrawn card needs a new address to be seen.

use std::path::Path;
use std::sync::LazyLock;

use indexmap::IndexMap;
use serde_json::{Map, Value};

use crate::support::php;
use crate::support::seo::pages;

/// The site's own card: the home page, and the fallback of last resort.
pub const DEFAULT: &str = "home";

/// The share card's canvas, in pixels. The Node renderer draws exactly this
/// size (`scripts/og/lib/engine.mjs`), a card photo covers this box
/// (`CardImages::SLOTS`), and the `og:image:width`/`height` tags the Blade
/// head and `<SeoHead>` print are these two numbers, sent as
/// `seo.image_width`/`seo.image_height`.
///
/// PORT NOTE: `i64`, the type of a PHP int (php-to-rust.md). inertia.md gives the `SeoData` image sizes as `u32`: the
/// SeoMeta port casts there, or takes `i64` too. The JSON is the same number.
pub const CARD_WIDTH: i64 = 1200;

pub const CARD_HEIGHT: i64 = 630;

/// The decoded public/og/manifest.json.
///
/// PORT NOTE: PHP read the manifest again on each request (FPM); Rust keeps it for the process and for every test of
/// a binary. The file changes only with a deploy. The initializer calls `laravel::config()`, which PHP
/// `public_path()` had no match for: the first call must run inside an application context, and a panic there
/// poisons the lock for the process.
///
/// PERF(port): a blocking `std::fs::read` on the first call. The functions stay plain functions, as in PHP.
static MANIFEST: LazyLock<Map<String, Value>> = LazyLock::new(|| read(&laravel::config().app.public_path("og/manifest.json")));

static NO_VERSIONS: LazyLock<Map<String, Value>> = LazyLock::new(Map::new);

/// Site-relative URL of the card a fixed page uses, or null when the path has none.
pub fn for_path(path: &str) -> laravel::Result<Option<String>> {
  let slug = pages::card(path)?;

  Ok(slug.map(|slug| url(&slug)))
}

/// Site-relative, versioned URL of a card by its slug.
pub fn url(slug: &str) -> String {
  let version = versions().get(slug).filter(|version| !version.is_null());

  format!(
    "/og/{slug}.png{}",
    version.map_or_else(String::new, |version| format!("?v={}", php::value_to_string(version)))
  )
}

/// Path of a card file on disk.
///
/// PORT NOTE: relative when APP_BASE_PATH is relative (default "."); PHP `public_path` was absolute.
pub fn file(slug: &str) -> String {
  laravel::config().app.public_path(format!("og/{slug}.png")).to_string_lossy().into_owned()
}

/// The fixed-page cards, as path => slug. The path list lives in the page
/// table; cards.json no longer repeats it.
pub fn paths() -> laravel::Result<IndexMap<String, String>> {
  pages::card_paths()
}

/// slug => content hash
///
/// PORT NOTE: a `cards` value that is not an object gives no versions. PHP returned a list as it was, and failed
/// with a TypeError on a scalar. `npm run og:build` writes an object.
pub fn versions() -> &'static Map<String, Value> {
  manifest().get("cards").and_then(Value::as_object).unwrap_or(&*NO_VERSIONS)
}

/// Hash of everything a card is drawn from (templates, tokens, icons,
/// fonts, artwork). Part of every on-demand card's version, so a design
/// change redraws those too.
pub fn recipe() -> String {
  manifest()
    .get("recipe")
    .filter(|recipe| !recipe.is_null())
    .map_or_else(String::new, php::value_to_string)
}

fn manifest() -> &'static Map<String, Value> {
  &MANIFEST
}

/// PORT NOTE: a manifest that is a JSON list gives an empty map. PHP kept the list, which has no `cards` and no
/// `recipe` key, so every caller reads the same.
fn read(file: &Path) -> Map<String, Value> {
  let decoded = if file.is_file() {
    serde_json::from_slice::<Value>(&std::fs::read(file).unwrap_or_default()).ok()
  } else {
    None
  };

  match decoded {
    Some(Value::Object(decoded)) => decoded,
    _ => Map::new(),
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Og/StaticCards.php (98 lines)
//   confidence: medium
//   todos:      0
//   notes:      for_path() and paths() return laravel::Result because pages::card and pages::card_paths do; versions() is &'static serde_json::Map<String, Value>, file() a String, relative under the default APP_BASE_PATH; the memo is a process-wide LazyLock that calls laravel::config(), so the first call must be inside an application context (not yet shown for every SEO caller, hence medium); CARD_WIDTH and CARD_HEIGHT are i64 and the SeoMeta port must agree or cast; rust/public is a link to ../public
//   review:     4 fixed, 0 rejected
