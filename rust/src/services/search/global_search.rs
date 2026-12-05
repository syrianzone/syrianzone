//! The per-module lookups behind the site-wide search box: a few matches each
//! from transit routes, places, the phonebook, SyOfficial, government apps and
//! government CVs.
//!
//! Every method takes the LIKE patterns the caller already escaped: `like`
//! for English and numeric columns, `fold_like` for the folded Arabic
//! (`*_fold`) columns.
//!
//! PORT NOTE: the PHP class has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure). `GlobalSearchController` injected it: its handler calls `global_search::results(..)`.
//!
//! PORT NOTE: PHP read `Route`, `Place`, `PhonebookEntry`, `OfficialEntity` and `GovApp` with a column list and only
//! printed them, so those five reads are `db::table` reads into row structs with the same columns (DECISIONS.md,
//! Database), and they return the rows where PHP returned a model collection. `whereHas('category', ..)` is
//! `db::exists` over the category table, and the `gov_apps` read adds the `SoftDeletes` filter of `GovApp` by hand.
//! `govtCvs` reads the `tenures` relation, so it loads `GovtOfficial` models.

use laravel::db::{self, col};
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::govt_official::GovtOfficial;
use crate::models::govt_official_alias::GovtOfficialAlias;
use crate::models::govt_tenure::GovtTenure;
use crate::support::arabic_search;
use crate::support::php;

/// A query shorter than this answers nothing.
pub const MIN_LENGTH: usize = 2;

/// Only this much of a query is searched.
pub const MAX_LENGTH: usize = 80;

/// A `Route` read with `id`, `city_id`, `name_ar`, `name_en`.
#[derive(Debug, db::FromRow)]
pub struct RouteRow {
  pub id: String,
  pub city_id: String,
  pub name_ar: String,
  pub name_en: Option<String>,
}

/// A `Place` read with `id`, `name`, `category`.
#[derive(Debug, db::FromRow)]
pub struct PlaceRow {
  pub id: i64,
  pub name: String,
  pub category: String,
}

/// A `PhonebookEntry` read with `id`, `name_ar`, `name_en`, `number`.
#[derive(Debug, db::FromRow)]
pub struct PhonebookRow {
  pub id: String,
  pub name_ar: String,
  pub name_en: Option<String>,
  pub number: String,
}

/// An `OfficialEntity` read with `id`, `name_ar`, `name`, `category_id`.
#[derive(Debug, db::FromRow)]
pub struct OfficialRow {
  pub id: String,
  pub name_ar: String,
  pub name: String,
  pub category_id: String,
}

/// A `GovApp` read with `id`, `name_ar`, `name`.
#[derive(Debug, db::FromRow)]
pub struct GovAppRow {
  pub id: String,
  pub name_ar: Option<String>,
  pub name: String,
}

/// A few matches per module for one query, keyed by module. Every module
/// is always present, as an empty list when it has no match or the query
/// is too short to search.
///
/// The items: `routes` `{id, cityId, nameAr, nameEn}`, `places` `{id, name, category}`, `phonebook` `{id, nameAr,
/// nameEn, number}`, `officials` `{id, nameAr, nameEn, categoryId}`, `govapps` `{id, nameAr, nameEn}`, `govtcvs`
/// `{id, slug, nameAr, honorificAr, roleTitleAr, institutionNameAr, officeStatus}`. The `nameEn` of a route and of a
/// phonebook entry, `honorificAr`, `roleTitleAr` and `institutionNameAr` can be null. A place `id` is an integer.
pub async fn results(query: &str) -> laravel::Result<Value> {
  let q = php::trim(query);
  if q.chars().count() < MIN_LENGTH {
    return Ok(json!({ "routes": [], "places": [], "phonebook": [], "officials": [], "govapps": [], "govtcvs": [] }));
  }

  let q = php::mb_substr(q, 0, Some(MAX_LENGTH as i64));
  // Arabic text is compared folded to folded (`*_fold` columns); the
  // English and numeric columns keep the raw pattern. Both escape the
  // LIKE wildcards so a query containing % or _ stays a literal.
  let like = format!("%{}%", php::addcslashes(&q, "%_\\"));
  let folded = arabic_search::fold(&q);
  let fold_like = format!("%{}%", php::addcslashes(if folded.is_empty() { &q } else { &folded }, "%_\\"));

  let routes: Vec<Value> = routes(&like, &fold_like)
    .await?
    .into_iter()
    .map(|r| json!({ "id": r.id, "cityId": r.city_id, "nameAr": r.name_ar, "nameEn": r.name_en }))
    .collect();
  let places: Vec<Value> = places(&fold_like)
    .await?
    .into_iter()
    .map(|p| json!({ "id": p.id, "name": p.name, "category": p.category }))
    .collect();
  let phonebook: Vec<Value> = phonebook(&like, &fold_like)
    .await?
    .into_iter()
    .map(|e| json!({ "id": e.id, "nameAr": e.name_ar, "nameEn": e.name_en, "number": e.number }))
    .collect();
  let officials: Vec<Value> = officials(&like, &fold_like)
    .await?
    .into_iter()
    .map(|o| {
      let name_ar = if php::truthy_str(&o.name_ar) { &o.name_ar } else { &o.name };

      json!({ "id": o.id, "nameAr": name_ar, "nameEn": o.name, "categoryId": o.category_id })
    })
    .collect();
  let govapps: Vec<Value> = gov_apps(&like, &fold_like)
    .await?
    .into_iter()
    .map(|g| {
      let name_ar = g.name_ar.as_deref().filter(|name_ar| php::truthy_str(name_ar)).unwrap_or(g.name.as_str());

      json!({ "id": g.id, "nameAr": name_ar, "nameEn": g.name })
    })
    .collect();
  let govtcvs: Vec<Value> = govt_cvs(&like, &fold_like)
    .await?
    .iter()
    .map(|official| {
      let primary_tenure = official.tenures.first();
      let name_ar = if php::truthy_str(&official.display_name_ar) {
        &official.display_name_ar
      } else {
        &official.full_name_ar
      };

      json!({
        "id": official.id,
        "slug": official.slug,
        "nameAr": name_ar,
        "honorificAr": official.honorific_ar,
        "roleTitleAr": primary_tenure.map(|tenure| &tenure.role_title_ar),
        "institutionNameAr": primary_tenure.and_then(|tenure| tenure.institution_name_ar.as_ref()),
        "officeStatus": official.office_status,
      })
    })
    .collect();

  Ok(json!({
    "routes": routes,
    "places": places,
    "phonebook": phonebook,
    "officials": officials,
    "govapps": govapps,
    "govtcvs": govtcvs,
  }))
}

pub async fn routes(like: &str, fold_like: &str) -> laravel::Result<Vec<RouteRow>> {
  db::table("routes")
    .filter(col("status").eq("published"))
    .filter(col("name_ar_fold").like(fold_like) | col("name_en").like(like))
    .limit(5)
    .select(["id", "city_id", "name_ar", "name_en"])
    .get::<RouteRow>()
    .await
}

pub async fn places(fold_like: &str) -> laravel::Result<Vec<PlaceRow>> {
  db::table("places")
    .filter(col("status").eq("approved"))
    .filter(col("name_fold").like(fold_like) | col("description_fold").like(fold_like))
    .limit(5)
    .select(["id", "name", "category"])
    .get::<PlaceRow>()
    .await
}

pub async fn phonebook(like: &str, fold_like: &str) -> laravel::Result<Vec<PhonebookRow>> {
  db::table("phonebook_entries")
    .filter(col("is_active").eq(true))
    .filter(db::exists(
      db::table("phonebook_categories")
        .filter(col("phonebook_categories.id").eq(col("phonebook_entries.category_id")))
        .filter(col("phonebook_categories.is_active").eq(true)),
    ))
    .filter(col("name_ar_fold").like(fold_like) | col("name_en").like(like) | col("number").like(like))
    .order_by("order_column")
    .limit(5)
    .select(["id", "name_ar", "name_en", "number"])
    .get::<PhonebookRow>()
    .await
}

pub async fn officials(like: &str, fold_like: &str) -> laravel::Result<Vec<OfficialRow>> {
  db::table("official_entities")
    .filter(col("is_active").eq(true))
    .filter(db::exists(
      db::table("official_categories")
        .filter(col("official_categories.id").eq(col("official_entities.category_id")))
        .filter(col("official_categories.is_active").eq(true)),
    ))
    .filter(col("name_ar_fold").like(fold_like) | col("name").like(like) | col("description_ar_fold").like(fold_like))
    .order_by("order_column")
    .limit(5)
    .select(["id", "name_ar", "name", "category_id"])
    .get::<OfficialRow>()
    .await
}

pub async fn gov_apps(like: &str, fold_like: &str) -> laravel::Result<Vec<GovAppRow>> {
  db::table("gov_apps")
    .filter(col("is_active").eq(true))
    .filter(col("name_ar_fold").like(fold_like) | col("name").like(like) | col("description_ar_fold").like(fold_like))
    // The `SoftDeletes` scope of `GovApp`.
    .filter(col("deleted_at").is_null())
    .order_by("order_column")
    .limit(4)
    .select(["id", "name_ar", "name"])
    .get::<GovAppRow>()
    .await
}

/// Published officials, those in office first, each with their tenures.
// PERF(port): `get([..])` and `with(['tenures:id,official_id,..'])`: column lists dropped, the code reads a relation, so
// whole models load (DECISIONS.md, Database).
pub async fn govt_cvs(like: &str, fold_like: &str) -> laravel::Result<Vec<GovtOfficial>> {
  GovtOfficial::query()
    .filter(GovtOfficial::scope_published())
    .with(GovtOfficial::tenures.query(GovtOfficial::tenures_order))
    .filter(
      GovtOfficial::display_name_ar_fold.like(fold_like)
        | GovtOfficial::full_name_ar_fold.like(fold_like)
        | GovtOfficial::full_name_en.like(like)
        | GovtOfficial::aliases.exists_where(GovtOfficialAlias::alias_ar_fold.like(fold_like))
        | GovtOfficial::tenures.exists_where(GovtTenure::role_title_ar_fold.like(fold_like)),
    )
    .order_by(db::raw!("CASE WHEN office_status = 'in_office' THEN 0 ELSE 1 END"))
    .order_by(GovtOfficial::display_name_ar)
    .limit(6)
    .get()
    .await
}

// PORT STATUS
//   source:     app/Services/Search/GlobalSearch.php (227 lines)
//   confidence: high
//   todos:      0
//   notes:      module of async free fns: results(&str) -> laravel::Result<Value> (the six keys, json! items in the PHP key order); routes, places, phonebook, officials, gov_apps are db::table reads into pub db::FromRow row structs (DECISIONS get([..])), gov_apps adds deleted_at is null by hand; govt_cvs loads GovtOfficial with tenures through tenures_order (PERF); MIN_LENGTH and MAX_LENGTH are usize; not from verified.md: db::table get::<FromRow struct> and db::exists over a correlated table (the doc example of db/builder/expr.rs:282), Relation::exists_where inside `|` (prelude Relation, model/relation.rs:175), order_by(db::raw!(..)) on a model query (From<Raw> for Order, expr.rs:1954), HasMany deref to a slice for first()
//   review:     0 fixed, 0 rejected
