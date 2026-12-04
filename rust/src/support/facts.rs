//! The one reader for the shared facts in `resources/data/*.json`.
//!
//! Every fact about the domain that both the server and TypeScript need (the governorate table, the Syria box, place
//! categories, promise states, …) lives in exactly one JSON file there. This module is the server side of that
//! contract; `resources/js/Domain/**` is the TypeScript side. Do not restate a value from these files anywhere else.
//!
//! Files are read once per process and memoised. A missing or malformed file is a deploy error, not a runtime
//! condition, so it is an `Err` instead of an empty list that would silently empty every table built from it.
//!
//! PORT NOTE: a PHP array from a facts file is a `&'static serde_json::Value` here, borrowed from the memo. The
//! readers that PHP computed (`array_column`, a keyed map) return Rust collections, with the element types of the
//! PHP docblock. Every reader returns `laravel::Result`, because `json` can fail where PHP threw.
//!
//! PORT NOTE: PHP raised an `ErrorException` for a key that a facts file does not have. Indexing a `Value` gives
//! `null` there, which the casts below turn into `""` or `0`. The files are checked in, so this path is a broken
//! deploy in both languages.
//!
//! PORT NOTE: a whole float in a facts file (`"lat_min": 32.0` in `syria.json`, `"priority": 1.0` in `seo.json`)
//! decodes as an `f64`, and serde prints it as `32.0` where PHP `json_encode` printed `32`. The readers return the
//! value as decoded. A caller that puts a value from them in a JSON body or an Inertia prop runs it through
//! `php::whole_floats_as_integers` first, or `php::num` for one float (DECISIONS, wire format).
//!
//! PORT NOTE: PHP decoded a file with `json_decode($json, true)`, so an empty object (`{}`) and an object keyed
//! `"0"`, `"1"`, .. in order became PHP lists and printed as `[]` and `[..]`. Here they stay JSON objects and print as
//! `{}` and `{"0":..}`. No file in `resources/data` has one today.
//!
//! PORT NOTE: `json` reads `laravel::config()`, so the first call of each reader must be inside the application.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex, OnceLock, PoisonError};

use indexmap::IndexMap;
use serde::Serialize;
use serde_json::Value;

use crate::support::arabic_search;
use crate::support::php;

// PORT NOTE: PHP rebuilt these four memos each request under FPM. Rust keeps them for the process and for every test
// of a binary, so a changed `resources/data` file is seen only after a restart.
static FILES: LazyLock<Mutex<HashMap<String, &'static Value>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

static GOVERNORATES_BY_ID: OnceLock<IndexMap<String, &'static Value>> = OnceLock::new();

static GOVERNORATE_ID_BY_ALIAS: OnceLock<IndexMap<String, String>> = OnceLock::new();

static PROMISE_STATUS_CLASSES: OnceLock<PromiseStatusClasses> = OnceLock::new();

/// PORT NOTE: the PHP `array{open: array<int, string>, closed: array<int, string>}` of `promise_status_classes`.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct PromiseStatusClasses {
  pub open: Vec<String>,
  pub closed: Vec<String>,
}

/// Rows with `id`, `name_ar`, `name_en`, `dataset_name_en`, `pcode`, `lat`, `lng`, `option_order`, `picker_order`,
/// `sort_order`, `f3alia_province`, `transit_svg` and `aliases`.
///
/// PORT NOTE: PHP returned the decoded file as it was. A file that decodes to a map gives its values here, without
/// the keys, which is what every `foreach` over the rows saw.
pub fn governorates() -> laravel::Result<Vec<&'static Value>> {
  let rows = rows(json("governorates")?);

  Ok(rows)
}

pub fn governorate(id: &str) -> laravel::Result<Option<&'static Value>> {
  // PORT NOTE: PHP set the memo to `[]` before the read, so later calls of the same request after a missing file
  // returned null. Rust returns the error each time. The same holds for `governorate_by_any_name`.
  if GOVERNORATES_BY_ID.get().is_none() {
    let mut governorates_by_id = IndexMap::new();
    for row in governorates()? {
      governorates_by_id.insert(php::value_to_string(&row["id"]), row);
    }
    let _ = GOVERNORATES_BY_ID.set(governorates_by_id);
  }

  Ok(
    GOVERNORATES_BY_ID
      .get()
      .and_then(|governorates_by_id| governorates_by_id.get(id).copied()),
  )
}

/// Resolve any spelling of a governorate (id, pcode, an English or Arabic variant) to its record. Comparison is
/// normalised, so hamza/ta-marbuta and Latin diacritic variants match the same entry.
pub fn governorate_by_any_name(name: &str) -> laravel::Result<Option<&'static Value>> {
  if GOVERNORATE_ID_BY_ALIAS.get().is_none() {
    let mut governorate_id_by_alias: IndexMap<String, String> = IndexMap::new();
    for row in governorates()? {
      let mut spellings = vec![&row["id"], &row["name_ar"], &row["name_en"], &row["dataset_name_en"], &row["pcode"]];
      spellings.extend(rows(&row["aliases"]));
      for spelling in spellings {
        governorate_id_by_alias
          .entry(normalize_name(&php::value_to_string(spelling)))
          .or_insert_with(|| php::value_to_string(&row["id"]));
      }
    }
    let _ = GOVERNORATE_ID_BY_ALIAS.set(governorate_id_by_alias);
  }

  let id = GOVERNORATE_ID_BY_ALIAS
    .get()
    .and_then(|governorate_id_by_alias| governorate_id_by_alias.get(&normalize_name(name)));

  match id {
    None => Ok(None),
    Some(id) => governorate(id),
  }
}

/// Fold a governorate spelling to its comparison key. The rules are `arabic_search::fold`'s, and
/// `normalizeGovernorateName()` in `Domain/geography/governorates.ts` mirrors them: both sides must agree or a name
/// matches on one side of the wire only.
pub fn normalize_name(name: &str) -> String {
  arabic_search::fold(name)
}

/// `bbox` (`lat_min`, `lat_max`, `lng_min`, `lng_max`), `country_code` and `timezone`.
///
/// PORT NOTE: `bbox.lat_min` is the float `32.0`. See the whole-float note at the top before serializing this value.
pub fn syria() -> laravel::Result<&'static Value> {
  let syria = json("syria")?;

  Ok(syria)
}

/// The Syrian box as [minLng, minLat, maxLng, maxLat], the order every bounding-box query and map call expects.
///
/// PORT NOTE: serde prints a whole `f64` as `35.0` where PHP `json_encode` printed `35`. A caller that puts the box
/// in a JSON body or an Inertia prop maps each value through `php::num` first (DECISIONS, wire format).
pub fn syria_box() -> laravel::Result<[f64; 4]> {
  let r#box = &syria()?["bbox"];

  Ok([
    php::value_to_float(&r#box["lng_min"]),
    php::value_to_float(&r#box["lat_min"]),
    php::value_to_float(&r#box["lng_max"]),
    php::value_to_float(&r#box["lat_max"]),
  ])
}

/// `categories` (rows with `key`, `label`, `glyph` and an optional `hub_title`), `statuses`, and `nearby`
/// (`radius_km_default`, `radius_km_min`, `radius_km_max`).
pub fn places() -> laravel::Result<&'static Value> {
  let places = json("places")?;

  Ok(places)
}

pub fn place_categories() -> laravel::Result<Vec<String>> {
  Ok(strings(array_column(&places()?["categories"], "key")))
}

/// Category key => [Arabic label, card glyph].
pub fn place_category_cards() -> laravel::Result<IndexMap<String, [String; 2]>> {
  let mut out = IndexMap::new();
  for category in rows(&places()?["categories"]) {
    out.insert(
      php::value_to_string(&category["key"]),
      [php::value_to_string(&category["label"]), php::value_to_string(&category["glyph"])],
    );
  }

  Ok(out)
}

/// Category key => plural Arabic heading for Mishwar category hubs (omits `other`, which never gets a hub).
pub fn place_category_hub_titles() -> laravel::Result<IndexMap<String, String>> {
  let mut out = IndexMap::new();
  for category in rows(&places()?["categories"]) {
    if php::truthy(&category["hub_title"]) {
      out.insert(php::value_to_string(&category["key"]), php::value_to_string(&category["hub_title"]));
    }
  }

  Ok(out)
}

pub fn place_statuses() -> laravel::Result<Vec<String>> {
  Ok(strings(rows(&places()?["statuses"])))
}

pub fn promise_statuses() -> laravel::Result<Vec<String>> {
  Ok(strings(rows(&json("promises")?["statuses"])))
}

/// The editorial statuses split by the `class` each one carries in `resources/data/promises.json`: `open` still
/// awaits a verdict (its countdown runs and it can become overdue), `closed` is a verdict (votes freeze and
/// `resolved_at` applies). `overdue` carries a class too, but it is derived from an open promise's deadline, not a
/// status, so it is not listed.
pub fn promise_status_classes() -> laravel::Result<&'static PromiseStatusClasses> {
  if let Some(promise_status_classes) = PROMISE_STATUS_CLASSES.get() {
    return Ok(promise_status_classes);
  }

  let mut states: IndexMap<String, &'static Value> = IndexMap::new();
  for state in rows(&json("promises")?["states"]) {
    states.insert(php::value_to_string(&state["key"]), state);
  }

  let mut classes = PromiseStatusClasses::default();

  for status in promise_statuses()? {
    let class = states.get(&status).copied().map(|state| &state["class"]);
    match class.and_then(Value::as_str) {
      Some("open") => classes.open.push(status),
      Some("closed") => classes.closed.push(status),
      _ => {
        return Err(laravel::Error::msg(format!(
          "resources/data/promises.json gives the status \"{status}\" the class \"{}\"; expected open or closed.",
          class.map(php::value_to_string).unwrap_or_default(),
        )));
      }
    }
  }

  Ok(PROMISE_STATUS_CLASSES.get_or_init(|| classes))
}

/// Every `{key, label}` vocabulary of the promise tracker, keyed by the list name: the places a statement was made
/// (`venues`), the kinds of source (`source_types`), the review verdicts and the origins. The Arabic labels are for
/// Surface rendering; callers that validate use the `*_keys` forms.
///
/// `list` is one of `venues`, `source_types`, `review_statuses`, `origins`.
pub fn promise_vocabulary(list: &str) -> laravel::Result<&'static Value> {
  Ok(&json("promises")?[list])
}

pub fn promise_venues() -> laravel::Result<Vec<String>> {
  Ok(strings(array_column(promise_vocabulary("venues")?, "key")))
}

pub fn promise_source_types() -> laravel::Result<Vec<String>> {
  Ok(strings(array_column(promise_vocabulary("source_types")?, "key")))
}

pub fn promise_review_statuses() -> laravel::Result<Vec<String>> {
  Ok(strings(array_column(promise_vocabulary("review_statuses")?, "key")))
}

pub fn promise_origins() -> laravel::Result<Vec<String>> {
  Ok(strings(array_column(promise_vocabulary("origins")?, "key")))
}

/// Display state => [label, card tone, glyph]. `overdue` is derived from an open promise's deadline rather than
/// stored, so it is a state, not a status.
pub fn promise_states() -> laravel::Result<IndexMap<String, [String; 3]>> {
  let mut out = IndexMap::new();
  for state in rows(&json("promises")?["states"]) {
    out.insert(
      php::value_to_string(&state["key"]),
      [
        php::value_to_string(&state["label"]),
        php::value_to_string(&state["card_tone"]),
        php::value_to_string(&state["glyph"]),
      ],
    );
  }

  Ok(out)
}

/// Search title and description for a promise whose official wording is not what people search for
/// (resources/data/promises.json `search_overrides`, keyed by promise number). The page keeps the official title as
/// its H1.
pub fn promise_search_override(number: i64) -> laravel::Result<Option<&'static Value>> {
  let r#override = json("promises")?["search_overrides"].get(number.to_string());

  Ok(r#override.filter(|r#override| is_array(r#override)))
}

/// `core_slug`, `default_timezone` and `min_selections`.
pub fn polls() -> laravel::Result<&'static Value> {
  let polls = json("polls")?;

  Ok(polls)
}

/// `color_index_max`, `nearby_stops_radius_m`, `nearby_stops_radius_max_m` and `route_palette`.
pub fn transit() -> laravel::Result<&'static Value> {
  let transit = json("transit")?;

  Ok(transit)
}

/// The prayer-calculation method table: the default method, the methods the picker offers in display order, and the
/// extra method ids the prayer proxy accepts although the UI does not offer them (a stored account setting must
/// survive a round trip even when its method is not on the list).
///
/// `default_method`, `methods` (rows with `id`, `name_ar`, `name_en`, `detail`) and `unlisted_method_ids`.
pub fn prayer() -> laravel::Result<&'static Value> {
  let prayer = json("prayer")?;

  Ok(prayer)
}

/// Every calculation method id the prayer endpoints accept: the methods the pickers offer plus
/// `unlisted_method_ids` (a client that stored one of those keeps it instead of being reset).
///
/// `PrayerController::methods()` and the account-settings validator both read this one list, so a method added to
/// the table cannot be offered by the picker and refused on save.
pub fn prayer_method_ids() -> laravel::Result<Vec<i64>> {
  let prayer = prayer()?;

  let mut ids: Vec<i64> = Vec::new();
  for id in array_column(&prayer["methods"], "id")
    .into_iter()
    .chain(rows(&prayer["unlisted_method_ids"]))
  {
    let id = php::value_to_int(id);
    if !ids.contains(&id) {
      ids.push(id);
    }
  }

  Ok(ids)
}

/// The governorate outline drawings, keyed by the SVG basename that `governorates.json` carries as `transit_svg`:
/// the `viewBox` plus the path `d` the transit API, the landing grid and the mobile client draw.
///
/// The SVG files under `resources/js/Pages/Transit/_data/governorates/` stay the authoring source because the
/// browser loads them directly with `import.meta.glob`; this file is the server-readable copy, and
/// tests/Feature/GovernorateIconFactsTest.php fails when the two drift.
pub fn governorate_icons() -> laravel::Result<&'static Value> {
  let icons = json("governorate-icons")?;

  Ok(icons)
}

/// One governorate outline by SVG basename, or `None` when none is drawn.
pub fn governorate_icon(file: &str) -> laravel::Result<Option<&'static Value>> {
  Ok(governorate_icons()?.get(file).filter(|icon| !icon.is_null()))
}

/// `base_url`.
pub fn site() -> laravel::Result<&'static Value> {
  let site = json("site")?;

  Ok(site)
}

/// The site-module catalogue: every navigation entry the site ships with, the search copy for each one, and the
/// admin cards the dashboard offers. The stored `site_navigation` row overrides the navigation half; the rest is
/// read from here directly on both sides of the wire.
///
/// `navbar` (`topCount`), `modules` and `adminSections`.
pub fn site_modules() -> laravel::Result<&'static Value> {
  let modules = json("site-modules")?;

  Ok(modules)
}

/// The one drawing per icon key, rendered by `Components/Icons/ProjectIcons` in React and by `<x-project-icon>` in
/// Blade. A key is either an `alias` of another key or a `viewBox` + `body` of SVG markup.
pub fn project_icons() -> laravel::Result<&'static Value> {
  let icons = json("project-icons")?;

  Ok(icons)
}

/// The public base URL of the media store (Cloudflare R2). A stored file name is served from here; `R2_PUBLIC_URL` /
/// `R2_URL` still override it in a deployment, but the default lives in one file for both languages.
///
/// `public_base`.
pub fn media() -> laravel::Result<&'static Value> {
  let media = json("media")?;

  Ok(media)
}

/// The theme record: storage keys, the system-preference id, the font defaults and every theme's identity. Read by
/// the pre-paint script in `resources/views/app.blade.php` and by `Lib/theme.ts`; both sides render from this one
/// file.
pub fn themes() -> laravel::Result<&'static Value> {
  json("themes")
}

/// `enabled`, `title`, `description`, `buttonText`, `dismissText`, `link` and `version`.
pub fn site_popup() -> laravel::Result<&'static Value> {
  let popup = json("site-popup")?;

  Ok(popup)
}

/// The social-link vocabulary of an official entity: the platform keys a `socials` map may carry, in the order the
/// admin form and the public tiles show them, with the copy each surface renders.
///
/// The map itself is `official_entities.socials`, an object keyed by these keys; `Domain/syofficial/social.ts` reads
/// the same file for the picker, the icons and the labels.
///
/// Rows with `key`, `label_ar`, `label_en`, `form_label_ar`, `input_aria_label` and `placeholder`.
pub fn social_platforms() -> laravel::Result<&'static Value> {
  let platforms = json("social-platforms")?;

  Ok(platforms)
}

/// The WMO weather codes (`resources/data/weather.json`): the English wording the population logs store, keyed by
/// code. The same file carries the Arabic labels `Domain/weather` prints, so a condition is worded once.
///
/// PORT NOTE: `array_column($rows, 'en', 'code')` gives a row without `code` the next free index. Every row of the
/// file has a `code`, and such a row gets the key 0 here. PHP also kept a null `en` as null, and it is `""` here. No
/// row of the file has a null `en`.
pub fn weather_codes() -> laravel::Result<IndexMap<i64, String>> {
  let mut codes = IndexMap::new();
  for row in rows(&json("weather")?["codes"]) {
    if let Some(en) = row.get("en") {
      codes.insert(php::value_to_int(&row["code"]), php::value_to_string(en));
    }
  }

  Ok(codes)
}

/// Pre-generated Ramadan imsakiya timetable for a Hijri year.
///
/// `meta` (`hijri_year`, `method`, `source`, `timezone`, `generated_at`, `expected_start_date`, `expected_end_date`,
/// `days_count`, `day_offset`, `minute_offset`, `official_source_url`) and `governorates`, a map of lists of days
/// (`hijri_day`, `date`, `weekday_ar`, `imsak`, `fajr`, `sunrise`, `dhuhr`, `asr`, `maghrib`, `isha`).
///
/// PORT NOTE: PHP has the default `$hijriYear = 1448`. Every caller passes 1448, and so does every Rust caller.
pub fn imsakiya(hijri_year: i64) -> laravel::Result<&'static Value> {
  let data = json(&format!("imsakiya/{hijri_year}"))?;

  Ok(data)
}

/// SANA-sourced Ramadan governorate photos and attribution metadata, keyed by `id`.
///
/// Rows with `id`, `file`, `width`, `height`, `alt_ar`, `caption_ar`, `source_article_url`, `source_image_url` and
/// `credit_ar`.
pub fn ramadan_images() -> laravel::Result<IndexMap<String, &'static Value>> {
  let rows = rows(json("ramadan-images")?);
  let mut by_id = IndexMap::new();
  for row in rows {
    if !row["id"].is_null() {
      by_id.insert(php::value_to_string(&row["id"]), row);
    }
  }

  Ok(by_id)
}

/// Currency redenomination facts (2026 Syrian pound reform): conversion ratio, issued new and withdrawn old
/// denominations, verified key dates, exchange rules and FAQ entries.
pub fn currency() -> laravel::Result<&'static Value> {
  json("currency")
}

/// Sourced governor and deputy entries for the 14 Syrian governorates (supplementing `govt_officials` with the
/// public timeline at jard.chat/government).
///
/// `meta` (`source_name_ar`, `source_short_ar`, `source_url`, `as_of`) and `governorates`, a map of `governor` and
/// `deputies`.
pub fn governors() -> laravel::Result<&'static Value> {
  let data = json("governorates/governors")?;

  Ok(data)
}

/// Syrian ministries, historical merged/split portfolios, sovereign bodies, government eras and restructuring
/// history (sourced from jard.chat and official decrees).
///
/// `meta` (`updated_at`, `source_name_ar`, `source_url`, `source_json_url`), `eras`, `restructurings` and
/// `ministries`.
pub fn ministries() -> laravel::Result<&'static Value> {
  let data = json("government/ministries")?;

  Ok(data)
}

/// Syrian visual identity facts: official colour palettes, eagle emblem downloads/symbolism/usage rules, flag
/// downloads/specs/wallpapers/FAQ, and verified source URLs.
pub fn syid() -> laravel::Result<&'static Value> {
  json("syid")
}

/// One shared facts file, decoded and memoised for the process (PORT NOTE: for the request in PHP, see `FILES`).
///
/// Public because every reader of `resources/data` must share this one cache and this one failure mode: a missing
/// or malformed file is a deploy error, so it is an `Err` instead of a partial value.
///
/// PORT NOTE: the decoded file is leaked to get a `'static` borrow. Only a file that exists and decodes is kept, so
/// the memo is bounded by the files of `resources/data`.
///
/// PERF(port): a blocking `std::fs::read` on the first call for each file. The readers stay plain functions, as in
/// PHP.
pub fn json(name: &str) -> laravel::Result<&'static Value> {
  let mut files = FILES.lock().unwrap_or_else(PoisonError::into_inner);
  if let Some(file) = files.get(name).copied() {
    return Ok(file);
  }

  let path = laravel::config().app.resource_path(format!("data/{name}.json"));
  let Ok(json) = std::fs::read(&path) else {
    return Err(laravel::Error::msg(format!("Missing shared facts file: {}", path.display())));
  };

  let decoded = serde_json::from_slice::<Value>(&json).ok().filter(is_array);
  let Some(decoded) = decoded else {
    return Err(laravel::Error::msg(format!("Malformed shared facts file: {}", path.display())));
  };

  let decoded: &'static Value = Box::leak(Box::new(decoded));
  files.insert(name.to_owned(), decoded);

  Ok(decoded)
}

// ***** PHP array idioms over a decoded file (no PHP source) *****

/// PHP `is_array` for a decoded JSON value: a list or a map.
fn is_array(value: &Value) -> bool {
  value.is_array() || value.is_object()
}

/// What a PHP `foreach` visits: the items of a list, or the values of a map.
fn rows(value: &'static Value) -> Vec<&'static Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

/// PHP `array_column($rows, $key)`: a row without the key is left out.
fn array_column(value: &'static Value, key: &str) -> Vec<&'static Value> {
  rows(value)
    .into_iter()
    .filter_map(|row| row.as_object().and_then(|row| row.get(key)))
    .collect()
}

/// A list that the PHP docblock types `array<int, string>`.
fn strings(values: Vec<&'static Value>) -> Vec<String> {
  values.into_iter().map(php::value_to_string).collect()
}

// PORT STATUS
//   source:     app/Support/Facts.php (673 lines)
//   confidence: medium
//   todos:      0
//   notes:      every reader is sync and returns laravel::Result; a file is a &'static serde_json::Value (leaked memo), computed lists are Vec/IndexMap, promise_status_classes is a struct; governorates returns Vec<&'static Value>; syria_box returns [f64; 4], so a caller that serializes it maps each value through php::num, and a caller that serializes a raw Value (syria, json("seo")) runs php::whole_floats_as_integers; the memos live for the process, not for the request; imsakiya takes the year (no default); json needs the application context; config().app.resource_path compiled in CI with the pilot (this file, unchanged since)
//   review:     1 fixed, 0 rejected (earlier run: 1 fixed, 2 rejected)
