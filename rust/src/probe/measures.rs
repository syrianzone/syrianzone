//! A model with every helper of `crate::support::eloquent` on its fields, and the handlers that the tests of the
//! shared support files call. The table has the column types that SQLite and MySQL treat differently.

use laravel::db;
use laravel::http::UploadedFile;
use laravel::model::{Draft, Hooks, model};
use laravel::numeric::Decimal;
use laravel::pagination::{Paginator, SimplePaginator};
use laravel::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::{Date, DateTime};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::support::eloquent;
use crate::support::pagination::LengthAwarePaginator;
use crate::support::php;
use crate::support::validation::dimensions::Dimensions;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
  Bus,
  Micro,
}

/// PHP: a model with `HasUuids` and the casts `float`, `decimal:2`, `array`, `date` and `datetime`.
#[model(table = "probe_measures", hooks)]
pub struct Measure {
  pub id: String,
  pub code: String,
  pub name: String,
  #[default]
  pub votes: i32,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: Option<Decimal>,
  #[serde(serialize_with = "eloquent::decimal2")]
  pub price: Option<Decimal>,
  #[serde(serialize_with = "eloquent::float")]
  pub score: Option<f64>,
  #[default]
  pub big: i64,
  #[serde(serialize_with = "eloquent::array")]
  pub meta: Option<Value>,
  pub tags: Option<db::Json<Vec<String>>>,
  #[default]
  pub kind: Kind,
  #[serde(serialize_with = "eloquent::date")]
  pub seen_on: Option<Date>,
  #[serde(serialize_with = "eloquent::datetime")]
  pub starts_at: Option<DateTime>,
  #[serde(serialize_with = "eloquent::timestamp")]
  pub checked_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp")]
  pub updated_at: Option<Timestamp>,
}

impl Hooks for Measure {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

pub async fn show_measure(measure: Measure) -> Json<Measure> {
  Json(measure)
}

/// A computed float in a `json!` map goes through `php::num`.
pub async fn numbers() -> Json<Value> {
  Json(json!({ "whole": php::num(36.0), "part": php::num(36.25), "plain": 36.0, "rounded": php::num(php::round(0.285, 2)) }))
}

// ***** pagination *****

#[model(table = "probe_people")]
pub struct Person {
  pub id: i64,
  pub name: String,
}

/// PHP: `$query->paginate($perPage)`, then nothing, `->withQueryString()` or `->appends([..])`. The test names the
/// page size and the mode in headers, so the query string holds only what the PHP request had.
pub async fn people(request: Request) -> laravel::Result<Json<LengthAwarePaginator<Person>>> {
  let page: Paginator<Person> = Person::query().order_by(Person::id).paginate(per_page(&request)).await?;
  let page = match request.header("x-mode") {
    Some("query") => page.with_query_string(),
    Some("appends") => page.appends([("sort", "votes"), ("view", "grid")]),
    _ => page,
  };

  Ok(Json(LengthAwarePaginator(page)))
}

fn per_page(request: &Request) -> u64 {
  request.header("x-per-page").and_then(|value| value.parse().ok()).unwrap_or(15)
}

/// PHP: `$query->simplePaginate($perPage)`. The app has no caller: the test shows that the framework's own JSON is
/// the PHP JSON.
pub async fn people_simple(request: Request) -> laravel::Result<Json<SimplePaginator<Person>>> {
  let page = Person::query().order_by(Person::id).simple_paginate(per_page(&request)).await?;

  Ok(Json(match request.header("x-mode") {
    Some("query") => page.with_query_string(),
    Some("appends") => page.appends([("sort", "votes"), ("view", "grid")]),
    _ => page,
  }))
}

// ***** the dimensions rule *****

/// PHP: `'photo' => 'required|image|dimensions:min_width=8,min_height=8,max_width=16,max_height=16'` with its own
/// message, `'icon' => 'nullable|image|dimensions:max_width=16,max_height=16'` with the message of the language
/// file, and `'photos.*' => 'image|dimensions:max_width=16,max_height=16'` with the message `photos.*.dimensions`.
#[laravel::input]
#[validate(anyone)]
pub struct PhotoInput {
  #[validate(
    required,
    image,
    Dimensions { min_width: Some(8), min_height: Some(8), max_width: Some(16), max_height: Some(16) }
      .message("أبعاد الصورة يجب أن تكون بين 8x8 و 16x16 بكسل")
  )]
  pub photo: UploadedFile,
  #[validate(image, Dimensions::max(16, 16), label = "الأيقونة")]
  pub icon: Option<UploadedFile>,
  #[serde(default)]
  #[validate(each(image, Dimensions::max(16, 16).message("أبعاد كل صورة يجب ألا تتجاوز 16 بكسل")))]
  pub photos: Vec<UploadedFile>,
}

pub async fn photo(Valid(input): Valid<PhotoInput>) -> Json<Value> {
  Json(json!({ "photo": input.photo.size(), "icon": input.icon.map(|icon| icon.size()) }))
}

// ***** the whole body as a map *****

/// PHP `$request->all()` for the body: every key, also one that no rule names.
pub async fn raw_body(request: Request) -> laravel::Result<Json<Map<String, Value>>> {
  let all: Map<String, Value> = request.parse()?;

  Ok(Json(all))
}
