//! What Eloquent did for a model and Laravel Rust does not: the JSON of dates and numbers, and the key of a
//! `HasUuids` model. The functions are `serialize_with` targets for the fields of a `#[model]`.
//!
//! A model prints a field as serde prints its type: a `Timestamp` as `2026-12-01T10:20:30Z`, a `Date` as
//! `2026-01-31`, a `Decimal` as the string `"36.2"`, an `f64` as `36.0`. Eloquent printed (PHP 8.4, Laravel 13,
//! `porting/golden/eloquent.php`):
//!
//! | PHP cast | PHP JSON | Rust field type | Attribute |
//! |---|---|---|---|
//! | `created_at`, `updated_at`, `datetime`, `immutable_datetime` | `"2026-12-01T10:20:30.000000Z"` | `Timestamp`, `Option<Timestamp>` | `eloquent::timestamp` |
//! | `date` | `"2026-01-31T00:00:00.000000Z"` | `Date`, `Option<Date>` | `eloquent::date` |
//! | `date:Y-m-d` | `"2026-01-31"` | `Date`, `Option<Date>` | none, serde prints it |
//! | `float` on a DECIMAL column | `36.2`, and `36` for 36.0 | `Decimal`, `Option<Decimal>` | `eloquent::float` |
//! | `float` on a FLOAT or DOUBLE column | `36.2`, and `36` for 36.0 | `f64`, `Option<f64>` | `eloquent::float` |
//! | `decimal:2` | `"12.50"` | `Decimal`, `Option<Decimal>` | `eloquent::decimal2` |
//! | `array` that can hold a float | `{"n":1}` for 1.0 | `serde_json::Value`, `db::Json<T>` | `eloquent::array` |
//! | `AsJsonMap::class` | `{}` for `[]`, `{"0":"a"}` for `["a"]` | `serde_json::Value`, `Option<serde_json::Value>` | `eloquent::json_map` |
//! | `hashed` | hidden | `laravel::hash::PasswordHash` with `#[serde(skip)]` | none: `create!` and `update!` hash a plain text |
//! | `boolean`, `integer`, `array` without floats | the same in both | `bool`, `i64`, `serde_json::Value` | none |
//!
//! No model of the app has a `decimal:N` cast. `decimal2` and `decimal_text` are here for a hand-built payload that
//! prints a DECIMAL as text.
//!
//! Each function takes the field with or without `Option`: a `None` prints `null`.
//!
//! ```ignore
//! use laravel::model::{Draft, Hooks, model};
//! use laravel::numeric::Decimal;
//! use laravel::time::Timestamp;
//! use laravel::time::civil::Date;
//!
//! use crate::support::eloquent;
//!
//! #[model(hooks, table = "places")]
//! pub struct Place {
//!   pub id: String,
//!   #[serde(serialize_with = "eloquent::float")]
//!   pub lat: Decimal,
//!   #[serde(serialize_with = "eloquent::date")]
//!   pub verified_on: Option<Date>,
//!   #[serde(serialize_with = "eloquent::timestamp")]
//!   pub created_at: Option<Timestamp>,
//!   #[serde(serialize_with = "eloquent::timestamp")]
//!   pub updated_at: Option<Timestamp>,
//! }
//!
//! impl Hooks for Place {
//!   async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
//!     eloquent::uuid_key(draft, Self::id);
//!     Ok(())
//!   }
//! }
//! ```
//!
//! `tests/support/eloquent.rs` compiles this form on a real model and runs it on SQLite and on MySQL.
//!
//! A hand-built payload does not use these: `$model->created_at?->toJSON()` is
//! `model.created_at.as_ref().map(php::to_json)`, and `->toIso8601String()` is `php::to_iso8601_string`.

use laravel::model::{Column, Draft};
use laravel::numeric::Decimal;
use laravel::time::Timestamp;
use laravel::time::civil::{Date, DateTime};
use serde::{Serialize, Serializer};

use crate::support::php;

// ***** the key of a HasUuids model *****

/// `HasUuids::newUniqueId()`: a version 7 UUID, lowercase with hyphens, as `(string) Str::uuid7()` gives.
pub fn new_unique_id() -> String {
  laravel::str::uuid7().to_string()
}

/// The `creating` hook of a `HasUuids` model: gives the key a new id when the create did not set one.
/// `eloquent::uuid_key(draft, Self::id);`
pub fn uuid_key<M>(draft: &mut Draft<M>, key: Column<M, String>) {
  // `HasUniqueIds::setUniqueIds` tests the key with `empty()`, so `""` and `"0"` get a new id too.
  if draft.get(key).is_none_or(|id| id.is_empty() || id == "0") {
    draft.set(key, new_unique_id());
  }
}

// ***** dates *****

/// A field that Eloquent prints as a `datetime`.
pub trait EloquentTimestamp {
  /// The text of `Carbon::toJSON()`, or `None` for a NULL column.
  fn eloquent_timestamp(&self) -> Option<String>;
}

impl EloquentTimestamp for Timestamp {
  fn eloquent_timestamp(&self) -> Option<String> {
    Some(php::to_json(self))
  }
}

impl EloquentTimestamp for DateTime {
  fn eloquent_timestamp(&self) -> Option<String> {
    Some(php::to_json(self))
  }
}

impl<T: EloquentTimestamp> EloquentTimestamp for Option<T> {
  fn eloquent_timestamp(&self) -> Option<String> {
    self.as_ref().and_then(EloquentTimestamp::eloquent_timestamp)
  }
}

/// The JSON of `created_at`, `updated_at` and a `datetime` cast: `"2026-12-01T10:20:30.000000Z"`, or `null`.
pub fn timestamp<T: EloquentTimestamp, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  value.eloquent_timestamp().serialize(serializer)
}

/// The same as `timestamp`, under the name of the PHP cast `datetime`.
pub fn datetime<T: EloquentTimestamp, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  timestamp(value, serializer)
}

/// The same as `timestamp`. The name says that the field is an `Option`, which `timestamp` takes too.
pub fn timestamp_opt<T: EloquentTimestamp, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  timestamp(value, serializer)
}

/// The same as `timestamp`. The name says that the field is an `Option`, which `timestamp` takes too.
pub fn datetime_opt<T: EloquentTimestamp, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  timestamp(value, serializer)
}

/// A field that Eloquent prints as a `date`.
pub trait EloquentDate {
  /// Midnight UTC of the date as `Carbon::toJSON()` prints it, or `None` for a NULL column.
  fn eloquent_date(&self) -> Option<String>;
}

impl EloquentDate for Date {
  fn eloquent_date(&self) -> Option<String> {
    Some(php::to_json(self))
  }
}

impl<T: EloquentDate> EloquentDate for Option<T> {
  fn eloquent_date(&self) -> Option<String> {
    self.as_ref().and_then(EloquentDate::eloquent_date)
  }
}

/// The JSON of a `date` cast: `"2026-01-31T00:00:00.000000Z"`, or `null`. A `date:Y-m-d` cast needs no attribute.
pub fn date<T: EloquentDate, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  value.eloquent_date().serialize(serializer)
}

/// The same as `date`. The name says that the field is an `Option`, which `date` takes too.
pub fn date_opt<T: EloquentDate, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  date(value, serializer)
}

// ***** numbers *****

/// A field that Eloquent prints as a `float`.
pub trait EloquentFloat {
  /// The number, or `None` for a NULL column.
  fn eloquent_float(&self) -> Option<f64>;
}

impl EloquentFloat for f64 {
  fn eloquent_float(&self) -> Option<f64> {
    Some(*self)
  }
}

impl EloquentFloat for Decimal {
  fn eloquent_float(&self) -> Option<f64> {
    Some(self.to_f64().unwrap_or_default())
  }
}

impl<T: EloquentFloat> EloquentFloat for Option<T> {
  fn eloquent_float(&self) -> Option<f64> {
    self.as_ref().and_then(EloquentFloat::eloquent_float)
  }
}

/// The JSON of a `float` cast: a number, and an integer when it has no fraction (`36` for 36.0), or `null`.
pub fn float<T: EloquentFloat, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  value.eloquent_float().map(php::num).serialize(serializer)
}

/// A `float` cast in a hand-built payload: the JSON number of an `f64`, a `Decimal` or an `Option` of one, and
/// `null` for `None`. `json!({ "lat": eloquent::float_value(&place.lat) })`. It is `php::num` for the types that
/// `php::num` does not take.
pub fn float_value(value: &impl EloquentFloat) -> serde_json::Value {
  value.eloquent_float().map_or(serde_json::Value::Null, php::num)
}

/// The same as `float`. The name says that the field is an `Option`, which `float` takes too.
pub fn float_opt<T: EloquentFloat, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  float(value, serializer)
}

/// A field that Eloquent prints as a `decimal:N`.
pub trait EloquentDecimal {
  /// The decimal, or `None` for a NULL column.
  fn eloquent_decimal(&self) -> Option<&Decimal>;
}

impl EloquentDecimal for Decimal {
  fn eloquent_decimal(&self) -> Option<&Decimal> {
    Some(self)
  }
}

impl EloquentDecimal for Option<Decimal> {
  fn eloquent_decimal(&self) -> Option<&Decimal> {
    self.as_ref()
  }
}

/// The text of a `decimal:N` cast: `scale` fraction digits, rounded half away from zero as brick/math rounds it
/// (`RoundingMode::HALF_UP`). `decimal_text(&"1499.905".parse()?, 2)` is `1499.91`. `Decimal::round` is half-even.
pub fn decimal_text(value: &Decimal, scale: usize) -> String {
  let text = value.to_string();
  if text.contains(['e', 'E']) {
    return value.with_scale(i64::try_from(scale).unwrap_or(i64::MAX)).to_string();
  }
  let (sign, digits) = text.strip_prefix('-').map_or(("", text.as_str()), |digits| ("-", digits));
  let (integer, fraction) = digits.split_once('.').unwrap_or((digits, ""));
  let mut kept: Vec<u8> = format!("{integer}{fraction:0<scale$}").into_bytes();
  kept.truncate(integer.len() + scale);
  if fraction.as_bytes().get(scale).is_some_and(|digit| *digit >= b'5') {
    // Add one to the last kept digit, with the carry.
    let mut at = kept.len();
    loop {
      if at == 0 {
        kept.insert(0, b'1');
        break;
      }
      at -= 1;
      if kept[at] == b'9' {
        kept[at] = b'0';
      } else {
        kept[at] += 1;
        break;
      }
    }
  }
  let point = kept.len() - scale;
  let kept = String::from_utf8_lossy(&kept).into_owned();
  let zero = kept.bytes().all(|digit| digit == b'0');
  let sign = if zero { "" } else { sign };

  if scale == 0 {
    format!("{sign}{kept}")
  } else {
    format!("{sign}{}.{}", &kept[..point], &kept[point..])
  }
}

/// The JSON of a `decimal:2` cast: a string with two fraction digits, `"12.50"`, or `null`. For another scale write
/// a function like this one over `decimal_text`.
pub fn decimal2<T: EloquentDecimal, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  value.eloquent_decimal().map(|decimal| decimal_text(decimal, 2)).serialize(serializer)
}

/// The JSON of an `array` cast that can hold a float: PHP prints a float without a fraction as an integer, also
/// inside a list or a map. Without this attribute `{"n":1.0}` stays `{"n":1.0}`, where PHP prints `{"n":1}`.
pub fn array<T: Serialize, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  let value = serde_json::to_value(value).map_err(serde::ser::Error::custom)?;

  php::whole_floats_as_integers(value).serialize(serializer)
}

/// The JSON of an `AsJsonMap` cast: `JsonMap::of` on the stored array, so an empty array or a list prints as an
/// object (`{}`, `{"0":"a"}`). A NULL column prints `null`.
pub fn json_map<T: Serialize, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error> {
  let value = serde_json::to_value(value).map_err(serde::ser::Error::custom)?;

  crate::support::json_map::of(value).serialize(serializer)
}

#[cfg(test)]
mod tests {
  use serde_json::Value;

  use super::*;

  const GOLDEN: &str = include_str!("../../tests/fixtures/golden/eloquent.json");

  /// The columns of `golden_casts` in `porting/golden/eloquent.php`, with the attribute of each cast.
  #[derive(Serialize)]
  struct Casts {
    #[serde(serialize_with = "date")]
    plain_date: Option<Date>,
    ymd_date: Option<Date>,
    #[serde(serialize_with = "timestamp")]
    starts_at: Option<Timestamp>,
    #[serde(serialize_with = "datetime")]
    frozen_at: Option<DateTime>,
    #[serde(serialize_with = "timestamp_opt")]
    reviewed_at: Option<Timestamp>,
    #[serde(serialize_with = "decimal2")]
    price: Option<Decimal>,
    #[serde(serialize_with = "float")]
    lat: Option<Decimal>,
    #[serde(serialize_with = "float_opt")]
    score: Option<f64>,
    is_active: bool,
    #[serde(serialize_with = "array")]
    meta: Option<Value>,
    labels: Option<Value>,
    votes: i64,
    #[serde(serialize_with = "timestamp")]
    created_at: Timestamp,
    #[serde(serialize_with = "datetime_opt")]
    updated_at: Option<Timestamp>,
  }

  fn text(value: &Value) -> Option<&str> {
    value.as_str()
  }

  /// A MySQL DATETIME text of the golden file, as the instant it is in UTC.
  fn instant(value: &Value) -> Option<Timestamp> {
    text(value).map(|text| php::parse_date(text).expect("a date and time"))
  }

  #[test]
  fn a_struct_with_the_attributes_prints_what_eloquent_prints() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in cases.iter().filter(|case| case["fn"] == "model") {
      let (now, input) = (&case["args"][1], &case["args"][2]);
      let casts = Casts {
        plain_date: text(&input["plain_date"]).map(|date| date.parse().expect("a date")),
        ymd_date: text(&input["ymd_date"]).map(|date| date.parse().expect("a date")),
        starts_at: instant(&input["starts_at"]),
        frozen_at: text(&input["frozen_at"]).map(|clock| clock.replace(' ', "T").parse().expect("a date and time")),
        reviewed_at: instant(&input["reviewed_at"]),
        price: text(&input["price"]).map(|price| price.parse().expect("a decimal")),
        lat: text(&input["lat"]).map(|lat| lat.parse().expect("a decimal")),
        // The golden score went through PDO, which binds a float as its text of 14 significant digits.
        score: input["score"].as_f64().map(php::db_float),
        is_active: input["is_active"] == true,
        meta: Some(input["meta"].clone()).filter(|meta| !meta.is_null()),
        labels: Some(input["labels"].clone()).filter(|labels| !labels.is_null()),
        votes: input["votes"].as_i64().expect("votes"),
        created_at: instant(now).expect("the clock of the case"),
        updated_at: instant(now),
      };
      let json = serde_json::to_string(&casts).expect("the struct serializes");
      assert_eq!(Value::from(json), case["out"], "the row {}", case["args"][0]);
      checked += 1;
    }
    assert_eq!(checked, 5);
  }

  #[test]
  fn a_float_is_stored_with_14_significant_digits() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in cases.iter().filter(|case| case["fn"] == "db_float") {
      let x = case["args"][0].as_f64().expect("a float");
      assert_eq!(Some(php::db_float(x)), case["out"].as_f64(), "db_float({x:?})");
      checked += 1;
    }
    assert!(checked > 12, "the golden file lost cases: {checked}");
    assert_eq!(php::db_float(33.51380712345678), 33.513807123457);
  }

  #[test]
  fn a_json_map_prints_an_object_and_a_float_value_prints_a_number() {
    #[derive(Serialize)]
    struct Links {
      #[serde(serialize_with = "json_map")]
      empty: Value,
      #[serde(serialize_with = "json_map")]
      list: Option<Value>,
      #[serde(serialize_with = "json_map")]
      keyed: Option<Value>,
      #[serde(serialize_with = "json_map")]
      missing: Option<Value>,
    }

    let links = Links {
      empty: serde_json::json!([]),
      list: Some(serde_json::json!(["a"])),
      keyed: Some(serde_json::json!({ "x": "https://x.com/a" })),
      missing: None,
    };
    assert_eq!(
      serde_json::to_string(&links).expect("the struct serializes"),
      r#"{"empty":{},"list":{"0":"a"},"keyed":{"x":"https://x.com/a"},"missing":null}"#
    );

    let lat: Option<Decimal> = Some("36.0000000".parse().expect("a decimal"));
    assert_eq!(float_value(&lat).to_string(), "36");
    assert_eq!(float_value(&36.25_f64).to_string(), "36.25");
    assert_eq!(float_value(&None::<f64>), Value::Null);
  }

  #[test]
  fn a_field_without_option_prints_the_same() {
    #[derive(Serialize)]
    struct Plain {
      #[serde(serialize_with = "date")]
      day: Date,
      #[serde(serialize_with = "datetime")]
      clock: DateTime,
      #[serde(serialize_with = "float")]
      whole: f64,
      #[serde(serialize_with = "float")]
      part: f64,
      #[serde(serialize_with = "float")]
      decimal: Decimal,
      #[serde(serialize_with = "decimal2")]
      price: Decimal,
    }

    let plain = Plain {
      day: "2026-01-31".parse().expect("a date"),
      clock: "2026-02-01T09:30:00".parse().expect("a date and time"),
      whole: 36.0,
      part: 36.2,
      decimal: "33.5138070".parse().expect("a decimal"),
      price: "12.5".parse().expect("a decimal"),
    };
    assert_eq!(
      serde_json::to_string(&plain).expect("the struct serializes"),
      concat!(
        r#"{"day":"2026-01-31T00:00:00.000000Z","clock":"2026-02-01T09:30:00.000000Z","#,
        r#""whole":36,"part":36.2,"decimal":33.513807,"price":"12.50"}"#
      )
    );
  }

  #[test]
  fn a_decimal_rounds_half_away_from_zero() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in cases.iter().filter(|case| case["fn"] == "decimal_text") {
      let decimal: Decimal = text(&case["args"][0]).expect("a decimal").parse().expect("a decimal");
      let scale = usize::try_from(case["args"][1].as_u64().expect("a scale")).expect("a scale");
      assert_eq!(
        Value::from(decimal_text(&decimal, scale)),
        case["out"],
        "decimal:{scale} of {}",
        case["args"][0]
      );
      checked += 1;
    }
    assert!(checked > 20, "the golden file lost cases: {checked}");
  }

  #[test]
  fn a_new_key_is_a_version_7_uuid() {
    let golden: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let php = &golden.iter().find(|case| case["fn"] == "uuid_key").expect("the uuid case")["out"];
    let id = new_unique_id();
    assert_eq!(Value::from(id.len()), php["length"]);
    assert_eq!(Value::from(&id[14..15]), php["version"]);
    assert_eq!(id, id.to_lowercase());
    assert_eq!(id.matches('-').count(), 4);
    assert_ne!(id, new_unique_id());
  }
}
