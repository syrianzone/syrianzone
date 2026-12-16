//! The sourcing rules of docs/modules/wildlife.md that a machine can check,
//! applied to one species record. The editor runs them on every draft and again
//! on publish, and WildlifeDataTest runs them on the seed file, so there is one
//! statement of the rules for every way a record can enter the guide.
//!
//! What a machine cannot check (that a source really says what is cited, that
//! a hedge was kept) is the reviewer's job; that is why publishing is a
//! separate capability.
//!
//! PORT NOTE: the PHP class is final, has no constructor and no state, so it is a module (DECISIONS.md, Structure).
//! `errors` and its private helpers are plain functions. A method that returns a rule array is an input struct with
//! the same rules (validation.md section 2): `species` is `SpeciesInput`, `versioned` is `VersionedInput`,
//! `newSpecies` is `NewSpeciesInput`, `draft` is `DraftInput`, `move` is `MoveInput`, `adminFilters` is
//! `AdminFiltersInput`, `publicIndex` is `PublicIndexInput` and `publicFilters` is `PublicFiltersInput`.
//!
//! PORT NOTE: a record is a `serde_json::Value`. PHP saw it as the array that `json_decode` made, where a JSON object
//! and a JSON list are both arrays. `is_array`, `list` and `values` at the end of the file keep that view.
//!
//! PORT NOTE: the MCP tools decode with `serde_json::from_value` after `declared_rules()` (mcp.md A.5), which takes
//! JSON types only. `AdminFiltersInput::has_draft` refuses `1` and `"1"`, and `expected_version` of `VersionedInput`,
//! `DraftInput` and `MoveInput` and `limit` of `PublicFiltersInput` refuse `"5"`, where PHP `boolean` and `integer`
//! took them (mcp.md section 11).

use std::sync::LazyLock;

use laravel::time::civil;
use laravel::validation::{Rule, Sometimes};
use regex::Regex;
use serde_json::{Value, json};

use crate::support::facts;
use crate::support::php;
use crate::support::seo::preview::resolvers::wild_species_preview;

pub const GROUPS: &[&str] = &["mammal", "bird", "reptile", "amphibian", "fish", "invertebrate"];

pub const HABITATS: &[&str] = &["steppe", "mountains", "farmland", "wetlands", "coast"];

pub const SLUG: &str = r"/^[a-z0-9]+(?:-[a-z0-9]+)*$/";

/// CC0, public domain, and CC BY / BY-SA in any version or national port ("CC BY-SA 3.0 de").
pub const LICENSE: &str = r"/^(CC0 1\.0|Public domain|CC BY(-SA)? \d\.\d( [a-z]{2})?)$/";

pub const IUCN_URL: &str = r"#^https://www\.iucnredlist\.org/species/\d+/\d+$#";

/// The Red List's "threatened" categories.
pub const THREATENED: &[&str] = &["CR", "EN", "VU"];

/// Statuses for which a species is gone from Syria.
pub const GONE: &[&str] = &["possibly-extinct", "extinct-in-syria"];

// PORT NOTE: PHP compiled the three patterns at each `preg_match`. `php::preg` takes the PHP literal
// (foundation.md section 2).
static SLUG_PATTERN: LazyLock<Regex> = LazyLock::new(|| php::preg(SLUG));

static LICENSE_PATTERN: LazyLock<Regex> = LazyLock::new(|| php::preg(LICENSE));

static IUCN_URL_PATTERN: LazyLock<Regex> = LazyLock::new(|| php::preg(IUCN_URL));

/// Every rule the record breaks, as sentences an editor or an agent can act
/// on. Empty when the record is valid.
// PORT NOTE: the function returns a `laravel::Result`: `facts::governorates()` fails on a missing data file, and
// `tomorrow()` is fallible.
pub fn errors(record: &Value) -> laravel::Result<Vec<String>> {
  let mut errors: Vec<String> = Vec::new();
  let string = |key: &str| -> bool { record.get(key).and_then(Value::as_str).is_some_and(|text| !php::trim(text).is_empty()) };

  for key in [
    "slug",
    "nameAr",
    "nameEn",
    "scientific",
    "group",
    "syriaStatus",
    "summaryAr",
    "lastReviewed",
  ] {
    if !string(key) {
      errors.push(format!("{key} is required and must be a non-empty string."));
    }
  }
  for key in ["subspecies", "statusNoteAr", "iucnNoteAr"] {
    if record.get(key).is_some() && !string(key) {
      errors.push(format!(
        "{key}, when present, must be a non-empty string (omit it instead of sending an empty one)."
      ));
    }
  }

  if string("slug") && !SLUG_PATTERN.is_match(record["slug"].as_str().unwrap_or_default()) {
    errors.push(r#"slug must be lowercase English words joined by single dashes, e.g. "arabian-oryx"."#.to_owned());
  }
  if string("group") && !record["group"].as_str().is_some_and(|group| GROUPS.contains(&group)) {
    errors.push(format!("group must be one of: {}.", GROUPS.join(", ")));
  }
  let statuses: Vec<&str> = wild_species_preview::status_labels().iter().map(|(key, _)| *key).collect();
  if string("syriaStatus") && !record["syriaStatus"].as_str().is_some_and(|status| statuses.contains(&status)) {
    errors.push(format!("syriaStatus must be one of: {}.", statuses.join(", ")));
  }
  if string("lastReviewed") {
    let tomorrow = laravel::time::today().tomorrow()?;
    let date = create_from_format_y_m_d(record["lastReviewed"].as_str().unwrap_or_default());
    // PHP compared midnight of the date with midnight of tomorrow, both in UTC.
    if date.is_none() {
      errors.push("lastReviewed must be a date written YYYY-MM-DD.".to_owned());
    } else if date.is_some_and(|date| date > tomorrow) {
      errors.push("lastReviewed cannot be in the future.".to_owned());
    }
  }

  errors.extend(list_errors(record)?);
  errors.extend(iucn_errors(record));
  errors.extend(image_errors(record));

  let sources = record.get("sources").filter(|sources| is_array(sources));
  let sources: Vec<&Value> = match sources.map(list) {
    None => Vec::new(),
    Some(Some(sources)) => sources,
    Some(None) => {
      errors.push("sources must be a list (a JSON array), not an object.".to_owned());

      Vec::new()
    }
  };
  if sources.len() < 2 {
    errors.push("sources must list at least two sources (the Red List assessment and at least one other).".to_owned());
  }
  for (i, source) in sources.iter().enumerate() {
    if !is_array(source) || php::trim(&text(source, "title")).is_empty() || !text(source, "url").starts_with("https://") {
      errors.push(format!("sources[{i}] needs a non-empty title and an https:// url."));
    } else if is_wikipedia(&text(source, "url")) {
      errors.push(format!(
        "sources[{i}] is Wikipedia, which is never cited: cite the primary source it points to."
      ));
    }
  }

  errors.extend(citation_errors(record, sources.len()));

  Ok(errors)
}

fn list_errors(record: &Value) -> laravel::Result<Vec<String>> {
  let mut errors: Vec<String> = Vec::new();

  for key in ["altNamesAr", "habitats", "governorates"] {
    let Some(items) = record.get(key).filter(|items| is_array(items)).and_then(list) else {
      errors.push(format!("{key} must be a list (it may be empty, except habitats)."));

      continue;
    };
    for value in items {
      if !value.as_str().is_some_and(|value| !php::trim(value).is_empty()) {
        errors.push(format!("{key} may only hold non-empty strings."));

        break;
      }
    }
  }

  let habitats = record.get("habitats").map(values).unwrap_or_default();
  if habitats.is_empty() {
    errors.push("habitats must name at least one habitat.".to_owned());
  }
  for habitat in habitats {
    if !habitat.as_str().is_some_and(|habitat| HABITATS.contains(&habitat)) {
      errors.push(format!("habitats may only hold: {}.", HABITATS.join(", ")));

      break;
    }
  }

  // `array_column` leaves out a row that has no `id`.
  let known: Vec<&Value> = facts::governorates()?.into_iter().filter_map(|row| row.get("id")).collect();
  for id in record.get("governorates").map(values).unwrap_or_default() {
    if !known.contains(&id) {
      errors.push(format!(
        "governorates: \"{}\" is not a governorate id. Valid ids: {}.",
        php::value_to_string(id),
        known.iter().map(|id| php::value_to_string(id)).collect::<Vec<String>>().join(", "),
      ));
    }
  }

  Ok(errors)
}

fn iucn_errors(record: &Value) -> Vec<String> {
  let Some(iucn) = record.get("iucn").filter(|iucn| is_array(iucn)) else {
    return vec!["iucn must be an object with category and url.".to_owned()];
  };

  let mut errors: Vec<String> = Vec::new();
  let categories: Vec<&str> = wild_species_preview::iucn_labels().iter().map(|(key, _)| *key).collect();
  if !iucn
    .get("category")
    .and_then(Value::as_str)
    .is_some_and(|category| categories.contains(&category))
  {
    errors.push(format!("iucn.category must be one of: {}.", categories.join(", ")));
  }
  if !IUCN_URL_PATTERN.is_match(&text(iucn, "url")) {
    errors.push("iucn.url must link the exact assessment: https://www.iucnredlist.org/species/{taxonId}/{assessmentId}.".to_owned());
  }

  errors
}

fn image_errors(record: &Value) -> Vec<String> {
  let Some(image) = record.get("image").filter(|image| is_array(image)) else {
    return vec!["image must be an object with commonsFile, author, license, licenseUrl, captionAr and r2Key.".to_owned()];
  };

  let mut errors: Vec<String> = Vec::new();
  let file = text(image, "commonsFile");
  if php::trim(&file).is_empty() || file.starts_with("File:") {
    errors.push(r#"image.commonsFile must be the Commons file name without the "File:" prefix."#.to_owned());
  }
  if php::trim(&text(image, "author")).is_empty() {
    errors.push("image.author is required, copied exactly from the Commons file page.".to_owned());
  }
  if php::trim(&text(image, "captionAr")).is_empty() {
    errors.push("image.captionAr is required, and says where the photo was taken when that was not Syria.".to_owned());
  }
  let license = text(image, "license");
  if !LICENSE_PATTERN.is_match(&license) {
    errors.push("image.license must be CC0 1.0, Public domain, or a CC BY / CC BY-SA version, exactly as Commons writes it.".to_owned());
  } else if license == "Public domain" && image.get("licenseUrl").is_some_and(|url| !url.is_null()) {
    errors.push("image.licenseUrl must be null for a public-domain photo.".to_owned());
  } else if license != "Public domain" && !text(image, "licenseUrl").starts_with("https://") {
    errors.push("image.licenseUrl must be the https:// link of the license.".to_owned());
  }
  if !image.get("r2Key").is_some_and(|key| key.is_null() || key.is_string()) {
    errors.push("image.r2Key must be present: null until wildlife:mirror-images copies the photo.".to_owned());
  }

  errors
}

/// Any Wikipedia language edition, including its mobile site.
fn is_wikipedia(url: &str) -> bool {
  let host = php::parse_url(url).and_then(|parts| parts.host).unwrap_or_default().to_ascii_lowercase();

  host == "wikipedia.org" || host.ends_with(".wikipedia.org")
}

/// Every statement cites at least one of the species' own sources.
fn citation_errors(record: &Value, count: usize) -> Vec<String> {
  let mut errors: Vec<String> = Vec::new();
  let mut statements: Vec<(&str, Vec<Value>)> = vec![(
    "summaryAr",
    vec![json!({
      "text": record.get("summaryAr").filter(|text| !text.is_null()).cloned().unwrap_or_else(|| json!("")),
      "sources": record.get("summarySources").cloned().unwrap_or(Value::Null),
    })],
  )];
  for key in ["factsAr", "threatsAr"] {
    let Some(items) = record.get(key).filter(|items| is_array(items)).and_then(list) else {
      errors.push(format!("{key} must be a list of {{text, sources}} items."));

      continue;
    };
    statements.push((key, items.into_iter().cloned().collect()));
  }
  if !statements.iter().any(|(key, items)| *key == "factsAr" && !items.is_empty()) {
    errors.push("factsAr must hold at least one fact.".to_owned());
  }

  for (key, items) in &statements {
    for (i, item) in items.iter().enumerate() {
      let r#where = if *key == "summaryAr" {
        "summarySources".to_owned()
      } else {
        format!("{key}[{i}]")
      };
      if !is_array(item) || !item.get("text").and_then(Value::as_str).is_some_and(|text| !php::trim(text).is_empty()) {
        errors.push(format!("{}: the statement text is empty.", r#where));

        continue;
      }
      let cited = item.get("sources").filter(|cited| is_array(cited));
      if cited.is_some_and(|cited| list(cited).is_none()) {
        errors.push(format!(
          "{}: the cited sources must be a list of indexes (a JSON array), not an object.",
          r#where
        ));

        continue;
      }
      let Some(cited) = cited.and_then(list).filter(|cited| !cited.is_empty()) else {
        errors.push(format!("{}: every statement must cite at least one source by its index.", r#where));

        continue;
      };
      for index in cited {
        // `is_int`: `as_i64` is `None` for `1.0`, for a text and for a number outside the integer range.
        if !index
          .as_i64()
          .is_some_and(|index| usize::try_from(index).is_ok_and(|index| index < count))
        {
          errors.push(format!(
            "{}: source index {} does not exist (the species lists {count} sources, indexed from 0).",
            r#where,
            php::json_encode(index, php::JsonFlags::NONE),
          ));
        }
      }
    }
  }

  errors
}

/// Naming one species.
// PORT NOTE: `WildlifeRules::species()` returns a rule array. The port declares the same rules on the input struct.
// Every struct below but `PublicIndexInput` is the input of an MCP tool (validation.md section 11).
#[laravel::input]
#[validate(anyone)]
pub struct SpeciesInput {
  // 'required|string|max:80'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: String,
}

/// Naming one species and the version the writer read, for a write that is
/// refused when someone else wrote in between.
// PORT NOTE: `[...$this->species(), 'expected_version' => ..]`. `#[serde(flatten)]` does not compile under the
// derive (validation.md section 2), so the struct repeats the field of `SpeciesInput`.
#[laravel::input]
#[validate(anyone)]
pub struct VersionedInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: String,
  // 'required|integer|min:1'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub expected_version: i64,
}

/// A new species: the whole record (checked by errors() in the editor) and
/// optionally the species to place it after.
#[laravel::input]
#[validate(anyone)]
pub struct NewSpeciesInput {
  // 'required|array'
  // PORT NOTE: PHP `array` with no child rule is a `Value`, and its array check is `min_items(0)` (validation.md
  // section 3).
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(0).message("حقل :attribute يجب أن يكون مصفوفة."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub record: Value,
  // 'sometimes|nullable|string|max:80'
  #[validate(max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub after_slug: Sometimes<Option<String>>,
}

/// A new draft for a species: the whole record, at the version read.
// PORT NOTE: `[...$this->versioned(), 'record' => 'required|array']`: the fields of `VersionedInput`, then `record`.
#[laravel::input]
#[validate(anyone)]
pub struct DraftInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub expected_version: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(0).message("حقل :attribute يجب أن يكون مصفوفة."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub record: Value,
}

/// Moving a species right after another one, or first when none is named.
// PORT NOTE: `[...$this->versioned(), 'after_slug' => ..]`: the fields of `VersionedInput`, then `after_slug`.
#[laravel::input]
#[validate(anyone)]
pub struct MoveInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub expected_version: i64,
  // 'sometimes|nullable|string|max:80|different:slug'
  #[validate(
    max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    different(slug).message("حقل :attribute يجب أن يختلف عن حقل :other."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub after_slug: Sometimes<Option<String>>,
}

/// Filtering the editors' species list.
#[laravel::input]
#[validate(anyone)]
pub struct AdminFiltersInput {
  // 'sometimes|in:draft,published,hidden'
  #[validate(
    one_of("draft", "published", "hidden").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub state: Sometimes<String>,
  // 'sometimes|boolean'
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub has_draft: Sometimes<bool>,
  // 'sometimes|string|in:'.implode(',', self::GROUPS)
  #[validate(
    Rule::one_of(GROUPS.iter().copied()).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub group: Sometimes<String>,
  // 'sometimes|string|max:100'
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاستعلام",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub query: Sometimes<String>,
}

/// Filtering the public HTTP list: only what that endpoint reads.
// PORT NOTE: the one caller, `WildlifeApiController::index`, is a GET route, so the struct is `#[laravel::query]` and
// the handler reads it with `strict_query` (DECISIONS.md, Validation). `sometimes|nullable` in a query string is an
// `Option<T>` (validation.md section 3).
#[laravel::query]
pub struct PublicIndexInput {
  // 'sometimes|nullable|string|max:120'
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
  // 'sometimes|nullable|string|max:64'
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub group: Option<String>,
  // 'sometimes|nullable|string|max:32'
  #[validate(
    max_length(32).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Option<String>,
}

/// Searching the published guide, or naming one species to read in full.
#[laravel::input]
#[validate(anyone)]
pub struct PublicFiltersInput {
  // 'sometimes|nullable|string|max:120'
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Sometimes<Option<String>>,
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:64'
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub group: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:32'
  #[validate(
    max_length(32).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<Option<String>>,
  // 'sometimes|integer|min:1|max:200'
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(200).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الحد",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub limit: Sometimes<i64>,
}

// ***** helpers without a PHP source *****

/// PORT NOTE: `DateTimeImmutable::createFromFormat('!Y-m-d', $text)` together with the check that the date prints
/// back as the same text. Only four digits, a dash, two digits, a dash and two digits of a real calendar day pass
/// both: PHP rolls `2026-02-30` over to March, which then prints another text.
fn create_from_format_y_m_d(text: &str) -> Option<civil::Date> {
  let bytes = text.as_bytes();
  if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
    return None;
  }
  if !bytes.iter().enumerate().all(|(at, byte)| at == 4 || at == 7 || byte.is_ascii_digit()) {
    return None;
  }

  civil::Date::new(text[0..4].parse().ok()?, text[5..7].parse().ok()?, text[8..10].parse().ok()?).ok()
}

/// PHP `is_array` of a decoded JSON value: a list or a map.
fn is_array(value: &Value) -> bool {
  matches!(value, Value::Array(_) | Value::Object(_))
}

/// PHP `array_is_list`: the items when the value is a list, `None` when not. `json_decode` gives `[]` for `{}` and
/// the keys 0, 1, 2 for `{"0": .., "1": .., "2": ..}`, so those two maps are lists too.
fn list(value: &Value) -> Option<Vec<&Value>> {
  match value {
    Value::Array(items) => Some(items.iter().collect()),
    Value::Object(map) if map.keys().enumerate().all(|(at, key)| *key == at.to_string()) => Some(map.values().collect()),
    _ => None,
  }
}

/// The items of `is_array($value) ? $value : []` in a `foreach`: the items of a list, the values of a map.
fn values(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

/// PHP `(string) ($value[$key] ?? '')`.
fn text(value: &Value, key: &str) -> String {
  value.get(key).map(php::value_to_string).unwrap_or_default()
}

// PORT STATUS
//   source:     app/Services/Wildlife/WildlifeRules.php (364 lines)
//   confidence: medium
//   todos:      0
//   notes:      errors(&Value) -> laravel::Result<Vec<String>> is sync and fallible (facts::governorates, tomorrow()); status_labels() and iucn_labels() of the WildSpeciesPreview resolver module return &'static [(&'static str, &'static str)] in the PHP order, and the code reads the keys from them; the MCP inputs refuse "5" for expected_version and limit and 1 or "1" for has_draft (module PORT NOTE); GROUPS, HABITATS, THREATENED, GONE are &[&str], SLUG, LICENSE, IUCN_URL keep the PHP pattern text; the eight rule methods are input structs, PublicIndexInput is #[laravel::query] for strict_query and the other seven are MCP inputs; not from verified.md: different(slug) on a Sometimes<Option<String>> (as poll_rules.rs), min_items(0) on a required Value (as civic_rules.rs), invalid on a #[laravel::query] field (as poll_rules.rs), Rule::one_of(GROUPS.iter().copied()) in an attribute (validation.md section 4), civil::Date::new(i16, i8, i8) and today().tomorrow()? (php-to-rust.md line 222), php::preg on a const text
//   review:     4 fixed, 0 rejected
