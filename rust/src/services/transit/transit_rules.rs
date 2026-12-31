//! The transit rules that more than one entry point validates.
//!
//! Route and draft statuses, the `color_index` ceiling and the submitted GeoJSON
//! contract used to be restated in the HTTP controllers and again in the agent
//! tools, which is how two tools ended up accepting a colour index above the
//! ceiling the rest of the module enforces. Places, polls and promises each have
//! one rules object; this is transit's.
//!
//! PORT NOTE: `TransitRules` has no state, so it is a module (DECISIONS.md). Each method that returns a rule array is
//! an input struct named `<Method>Input` (validation.md section 2). The GET routes (`nearbyStops`, `search`,
//! `poiSearch`) read `#[laravel::query]` structs with `strict_query`. The MCP tools validate their structs with
//! `declared_rules()`. A helper that returns the rules of one field (`colorIndex`, `statusRule`, `draftStatusRule`)
//! has no item: its rules are written on each field that uses it. A method that merges others repeats their fields in
//! the merged key order.
//!
//! PORT NOTE: the controllers read the raw `geojson` input (`$request->input('geojson')`) and give it to
//! `geo_json_problem`, so the nested geojson structs only validate. A key without a rule is not in them.

use laravel::http::UploadedFile;
use laravel::validation::{Rule, Sometimes};
use serde_json::Value;

use crate::services::transit_kml_import_service;
use crate::support::facts;
use crate::support::php;
use crate::support::rejection_reason;

/// Route publication states, in the order the admin UI lists them.
pub const STATUSES: &[&str] = &["published", "disapproved", "hidden"];

/// Draft review states.
pub const DRAFT_STATUSES: &[&str] = &["pending", "approved", "rejected"];

/// The Arabic name of each route state, for the audit log and the admin UI.
pub const STATUS_LABELS: &[(&str, &str)] = &[("published", "منشور"), ("disapproved", "ملغى (مرفوض)"), ("hidden", "مخفي")];

/// Keys one feature's `properties` may carry; the studio and imports send one.
pub const MAX_FEATURE_PROPERTIES: usize = 20;

/// Encoded size of one feature's `properties`, in bytes.
pub const MAX_FEATURE_PROPERTIES_BYTES: usize = 2048;

/// Encoded size of a whole submitted route, in bytes: about twice what the
/// vertex and feature ceilings allow a real route to reach.
pub const MAX_GEOJSON_BYTES: usize = 512 * 1024;

/// PORT NOTE: a `transit.json` without `color_index_max` was a 500 in PHP (undefined array key). Here the key reads as
/// null, so the ceiling is 0 with `Ok`, the convention of every facts read (the module note of `facts.rs`). The MCP
/// schemas that print it would then say `max: 0`.
pub fn color_index_max() -> laravel::Result<i64> {
  Ok(php::value_to_int(&facts::transit()?["color_index_max"]))
}

// PORT NOTE: `colorIndex()` returns the rules of one field (`nullable|integer|min:0|max:<color_index_max>`). They are
// written on each `color_index` field below.

// PORT NOTE: `statusRule($withAll)` and `draftStatusRule($withAll)` return the `in:` rule of one field. They are
// `Rule::one_of(STATUSES..)` and `Rule::one_of(DRAFT_STATUSES..)` on each `status` field below, with `"all"` chained
// on where PHP passed `withAll: true`.

/// Approving a draft: an optional colour for the published route.
#[laravel::input]
#[validate(anyone)]
pub struct ApprovalInput {
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(or_report(color_index_max())).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "مؤشر اللون",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub color_index: Option<i64>,
}

/// Rejecting a draft: an optional reason, shown to the contributor.
///
/// PORT NOTE: `RejectionReason::rules()` is written on the field: the attribute takes one rule at a time, and its
/// `.message(..)` takes a string literal only (validation macros, entries.rs `peel_custom_message`), so
/// `rejection_reason::message()` cannot be passed. The literal is its text with `MAX_LENGTH` filled in, and the
/// assertion below fails the build when the cap changes without it.
#[laravel::input]
#[validate(anyone)]
pub struct RejectionInput {
  #[validate(
    Rule::max_length(rejection_reason::MAX_LENGTH).message("سبب الرفض يجب ألا يتجاوز 1000 حرفاً"),
    label = "السبب",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub reason: Option<String>,
}

// The `reason` messages of `RejectionInput` and `DraftRejectionInput` print this number as a literal.
const _: () = assert!(rejection_reason::MAX_LENGTH == 1000);

// PORT NOTE: `rejectionMessages()` has no function. Its one message, `reason.max`, is on the `max_length` rule of
// `RejectionInput::reason` and `DraftRejectionInput::reason` (validation.md section 2).

#[laravel::input]
#[validate(anyone)]
pub struct RouteStatusInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: String,
}

/// Moving a route to another governorate city.
#[laravel::input]
#[validate(anyone)]
pub struct RouteMoveInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("cities", "id").message("حقل :attribute المختار غير صالح."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city_id: String,
}

/// Editing a route's names, colour and fares.
///
/// PORT NOTE: the nullable fields are `Sometimes<Option<T>>`: `TransitAdminController::updateRoute` keeps a key only
/// when the request has it (`$request->has()`), and an explicit null clears the column.
#[laravel::input]
#[validate(anyone)]
pub struct RouteEditInput {
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Sometimes<Option<String>>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(or_report(color_index_max())).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "مؤشر اللون",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub color_index: Sometimes<Option<i64>>,
  #[validate(label = "السعر الجديد", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub price_new: Sometimes<Option<i64>>,
  #[validate(label = "السعر السابق", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub price_old: Sometimes<Option<i64>>,
}

/// Combining two routes into one new route.
#[laravel::input]
#[validate(anyone)]
pub struct CombineInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("routes", "id").message("حقل :attribute المختار غير صالح."),
    label = "المسار الأول",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub route_a_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    different(route_a_id).message("حقل :attribute يجب أن يختلف عن حقل :other."),
    exists("routes", "id").message("حقل :attribute المختار غير صالح."),
    label = "المسار الثاني",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub route_b_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Option<String>,
  #[validate(label = "السعر", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub price: Option<i64>,
}

/// Splitting a route in two at one of its stops.
#[laravel::input]
#[validate(anyone)]
pub struct SplitInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("routes", "id").message("حقل :attribute المختار غير صالح."),
    label = "المسار",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub route_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("stops", "id").message("حقل :attribute المختار غير صالح."),
    label = "نقطة التفرّع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub split_stop_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "اسم الطرف الأول بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_a_ar: String,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "اسم الطرف الأول بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_a_en: Option<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "اسم الطرف الثاني بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_b_ar: String,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "اسم الطرف الثاني بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_b_en: Option<String>,
}

/// Previewing an import: a My Maps link or id, or an uploaded file, and an
/// optional city to assign every candidate to.
#[laravel::input]
#[validate(anyone)]
pub struct ImportPreviewInput {
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الرابط",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub url: Option<String>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub mid: Option<String>,
  #[validate(
    exists("cities", "id").message("حقل :attribute المختار غير صالح."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city_id: Option<String>,
  #[validate(
    file.message("حقل :attribute يجب أن يكون ملفاً."),
    max_kilobytes(5120).message("حقل :attribute يجب ألا يزيد حجمه على :max كيلوبايت."),
    label = "الملف",
    invalid = "حقل :attribute يجب أن يكون ملفاً."
  )]
  pub file: Option<UploadedFile>,
}

/// Publishing one reviewed import candidate, as a draft or directly.
///
/// PORT NOTE: PHP adds `routeGeoJson()` to `importPublish()` with `+`. `geojson` is the field of `RouteGeoJsonInput`.
#[laravel::input]
#[validate(anyone)]
pub struct ImportPublishInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("cities", "id").message("حقل :attribute المختار غير صالح."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Option<String>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(1000000).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "السعر",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub price: Option<i64>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(or_report(color_index_max())).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "مؤشر اللون",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub color_index: Option<i64>,
  #[validate(
    max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الملاحظات",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub notes: Option<String>,
  #[validate(
    one_of("draft", "direct").message("حقل :attribute المختار غير صالح."),
    label = "الوضع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub mode: Option<String>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub source_mid: Option<String>,
  #[validate(required.message("حقل :attribute مطلوب."), invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub geojson: RouteGeoJsonInputGeojson,
}

/// A new studio draft: a city, a name, optional details, an optional live
/// route it edits, and the GeoJSON.
///
/// PORT NOTE: PHP adds `routeGeoJson()` to `studioDraft()` with `+`. `geojson` is the field of `RouteGeoJsonInput`.
///
/// PORT NOTE: PHP has no `string` rule on `city_id` and `route_id`, so a JSON number went to `exists`. Both keys are
/// UUID text, and here a number fails the type check of `String` with the `invalid` text, which is the `exists`
/// text: the same 422 body, except for a number that MySQL matched to a UUID by its leading digits.
#[laravel::input]
#[validate(anyone)]
pub struct StudioDraftInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("cities", "id").message("حقل :attribute المختار غير صالح."),
    label = "المدينة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub city_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Option<String>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(1000000).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "السعر",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub price: Option<i64>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(or_report(color_index_max())).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "مؤشر اللون",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub color_index: Option<i64>,
  #[validate(
    max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الملاحظات",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub notes: Option<String>,
  #[validate(
    exists("routes", "id").message("حقل :attribute المختار غير صالح."),
    label = "المسار",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub route_id: Option<String>,
  #[validate(required.message("حقل :attribute مطلوب."), invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub geojson: RouteGeoJsonInputGeojson,
}

/// An edit to a studio draft: any of the draft's fields.
///
/// PORT NOTE: PHP adds `routeGeoJson(sometimes: true)` to `studioDraftUpdate()` with `+`. `geojson` is the field of
/// `RouteGeoJsonSometimesInput`. The nullable fields are `Sometimes<Option<T>>`: `TransitStudioController::update`
/// reads a key only when the request has it (`$request->has()`), and an explicit null clears the column.
#[laravel::input]
#[validate(anyone)]
pub struct StudioDraftUpdateInput {
  #[validate(
    exists("cities", "id").message("حقل :attribute المختار غير صالح."),
    label = "المدينة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub city_id: Sometimes<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Sometimes<Option<String>>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(1000000).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "السعر",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub price: Sometimes<Option<i64>>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(or_report(color_index_max())).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "مؤشر اللون",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub color_index: Sometimes<Option<i64>>,
  #[validate(
    max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الملاحظات",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub notes: Sometimes<Option<String>>,
  #[validate(invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub geojson: Sometimes<RouteGeoJsonSometimesInputGeojson>,
}

/// The nearby-stops query: a point, and an optional radius in metres up to
/// the configured ceiling.
#[laravel::query]
pub struct NearbyStopsInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    between(-90, 90).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط العرض",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub lat: f64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    between(-180, 180).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط الطول",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub lng: f64,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(or_report(nearby_stops_radius_max_m())).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "نصف القطر",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub radius: Option<f64>,
}

/// The route and stop search: an optional query (the search box sends from
/// the first character), optionally within one city.
#[laravel::query]
pub struct SearchInput {
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city_id: Option<String>,
}

/// The POI search on the transit map: a query of at least three characters,
/// optionally within one city.
///
/// PORT NOTE: `city_id` is `sometimes|string` without `nullable`, so it is a `#[default]` `String` (foundation.md
/// section 7): `?city_id=` is a 422 as in PHP, and the handler reads `""` as the missing key of `?? null`.
#[laravel::query]
pub struct PoiSearchInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(3).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: String,
  #[default]
  #[validate(
    exists("cities", "id").message("حقل :attribute المختار غير صالح."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city_id: String,
}

/// An agent naming one draft.
#[laravel::input]
#[validate(anyone)]
pub struct DraftRefInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "مسودة المسار",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub draft_id: i64,
}

/// An agent naming one route.
#[laravel::input]
#[validate(anyone)]
pub struct RouteRefInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(191).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المسار",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub route_id: String,
}

/// An agent approving a draft: the draft, and the optional colour.
///
/// PORT NOTE: PHP merges `draftRef()` and `approval()`. Their fields repeat here in that order.
#[laravel::input]
#[validate(anyone)]
pub struct DraftApprovalInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "مسودة المسار",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub draft_id: i64,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(or_report(color_index_max())).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "مؤشر اللون",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub color_index: Option<i64>,
}

/// An agent rejecting a draft: the draft, and the optional reason.
///
/// PORT NOTE: PHP merges `draftRef()` and `rejection()`. Their fields repeat here in that order. The `reason` message
/// is a literal, as in `RejectionInput`.
#[laravel::input]
#[validate(anyone)]
pub struct DraftRejectionInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "مسودة المسار",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub draft_id: i64,
  #[validate(
    Rule::max_length(rejection_reason::MAX_LENGTH).message("سبب الرفض يجب ألا يتجاوز 1000 حرفاً"),
    label = "السبب",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub reason: Option<String>,
}

/// An agent changing a route's status.
///
/// PORT NOTE: PHP merges `routeRef()` and `routeStatus()`. Their fields repeat here in that order.
#[laravel::input]
#[validate(anyone)]
pub struct RouteStatusChangeInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(191).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المسار",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub route_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: String,
}

/// An agent moving a route to another governorate.
///
/// PORT NOTE: PHP merges `routeRef()` and `routeMove()`. Their fields repeat here in that order.
#[laravel::input]
#[validate(anyone)]
pub struct RouteRelocationInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(191).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المسار",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub route_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("cities", "id").message("حقل :attribute المختار غير صالح."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city_id: String,
}

/// An agent editing a route: the route, and only the fields to change.
///
/// PORT NOTE: PHP merges `routeRef()` and `routeEdit()`. Their fields repeat here in that order. The nullable fields
/// are `Sometimes<Option<T>>` as in `RouteEditInput`: `UpdateTransitRouteTool` keeps only the keys that were passed.
#[laravel::input]
#[validate(anyone)]
pub struct RouteChangesInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(191).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المسار",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub route_id: String,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Sometimes<Option<String>>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(or_report(color_index_max())).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "مؤشر اللون",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub color_index: Sometimes<Option<i64>>,
  #[validate(label = "السعر الجديد", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub price_new: Sometimes<Option<i64>>,
  #[validate(label = "السعر السابق", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub price_old: Sometimes<Option<i64>>,
}

/// The agents' draft queue: a review status (or `all`), one governorate,
/// and how many to return.
#[laravel::input]
#[validate(anyone)]
pub struct DraftFiltersInput {
  #[validate(
    Rule::one_of(DRAFT_STATUSES.iter().copied().chain(["all"])).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub status: Sometimes<String>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city_id: Sometimes<String>,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(500).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الحد",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub limit: Sometimes<i64>,
}

/// The agents' route listing: a publication status (or `all`), and one
/// governorate.
#[laravel::input]
#[validate(anyone)]
pub struct RouteFiltersInput {
  #[validate(
    Rule::one_of(STATUSES.iter().copied().chain(["all"])).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub status: Sometimes<String>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city_id: Sometimes<String>,
}

/// The agents' route history: one route, and how many entries.
#[laravel::input]
#[validate(anyone)]
pub struct HistoryFiltersInput {
  #[validate(
    max_length(191).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المسار",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub route_id: Sometimes<String>,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(200).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الحد",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub limit: Sometimes<i64>,
}

/// The GeoJSON contract a contributed or imported route is submitted in: one
/// line plus its stops, each geometry typed and coordinate-bearing.
///
/// PORT NOTE: `routeGeoJson($sometimes)` changes which keys are required, so it is two structs: this one for
/// `routeGeoJson()` and `RouteGeoJsonSometimesInput` for `routeGeoJson(sometimes: true)` (validation.md section 2).
/// No caller validates either alone: `ImportPublishInput`, `StudioDraftInput` and `StudioDraftUpdateInput` repeat
/// their `geojson` field.
///
/// PORT NOTE: `features` is a `Vec`. PHP `features.*` also takes a keyed map, where a `Vec` answers 422. GeoJSON makes
/// `features` a list, and the studio, the import and the Pest payloads send one.
///
/// PORT NOTE: a missing or empty `geojson` (`[]`, `{}`) fails `required` with the PHP text. PHP also reported
/// `geojson.features` as required. Laravel Rust does not validate the children of a field that failed (http
/// validation/mod.rs:1574), so the 422 has the `geojson` key only. No Pest test asserts the keys.
#[laravel::input]
#[validate(anyone)]
pub struct RouteGeoJsonInput {
  #[validate(required.message("حقل :attribute مطلوب."), invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub geojson: RouteGeoJsonInputGeojson,
}

#[laravel::input]
pub struct RouteGeoJsonInputGeojson {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    max_items(500).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub features: Vec<RouteGeoJsonInputGeojsonFeaturesItem>,
}

#[laravel::input]
pub struct RouteGeoJsonInputGeojsonFeaturesItem {
  #[validate(required.message("حقل :attribute مطلوب."), invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub geometry: RouteGeoJsonInputGeojsonFeaturesItemGeometry,
  // GeoJSON: an object of the author's own keys, or null.
  // PORT NOTE: the PHP `array` rule of `properties` and `coordinates` is the item count of `max_items` and
  // `min_items`: a value that is not a list or a map has no count and fails with the `invalid` text
  // (http validation/collections.rs:9 to 21 and 165 to 184).
  #[validate(
    Rule::max_items(MAX_FEATURE_PROPERTIES).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub properties: Sometimes<Option<Value>>,
}

#[laravel::input]
pub struct RouteGeoJsonInputGeojsonFeaturesItemGeometry {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    one_of("LineString", "MultiLineString", "Point").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub coordinates: Value,
}

/// `routeGeoJson(sometimes: true)`: the GeoJSON of an edit, which may leave it out.
///
/// PORT NOTE: PHP makes each child `required_with:geojson`. A rule can name only a field of its own struct, so the
/// children are `required` and carry the `required_with` text, with `:values` as PHP printed it (validation.md
/// section 4).
///
/// TODO(port): an empty `geojson` (`[]` or `{}`) on an edit is a 422 here, and PHP stored it: `required_with:geojson`
/// does not fire for an empty parent, and `TransitStudioController::update` stored `checkedGeoJson([])`. Here
/// `features` is required, and `[]` does not decode into the struct. A faithful form needs the raw value, and
/// DECISIONS.md does not list the difference as accepted.
#[laravel::input]
#[validate(anyone)]
pub struct RouteGeoJsonSometimesInput {
  #[validate(invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub geojson: Sometimes<RouteGeoJsonSometimesInputGeojson>,
}

#[laravel::input]
pub struct RouteGeoJsonSometimesInputGeojson {
  #[validate(
    required.message("حقل :attribute مطلوب عند وجود geojson."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    max_items(500).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub features: Vec<RouteGeoJsonSometimesInputGeojsonFeaturesItem>,
}

#[laravel::input]
pub struct RouteGeoJsonSometimesInputGeojsonFeaturesItem {
  #[validate(required.message("حقل :attribute مطلوب عند وجود geojson."), invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub geometry: RouteGeoJsonSometimesInputGeojsonFeaturesItemGeometry,
  // GeoJSON: an object of the author's own keys, or null.
  #[validate(
    Rule::max_items(MAX_FEATURE_PROPERTIES).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub properties: Sometimes<Option<Value>>,
}

#[laravel::input]
pub struct RouteGeoJsonSometimesInputGeojsonFeaturesItemGeometry {
  #[validate(
    required.message("حقل :attribute مطلوب عند وجود geojson."),
    one_of("LineString", "MultiLineString", "Point").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: String,
  #[validate(
    required.message("حقل :attribute مطلوب عند وجود geojson."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub coordinates: Value,
}

/// What is wrong with a submitted route's geometry, in Arabic, or null.
///
/// The rules above only check structure. This walks the coordinates: every
/// one a finite `[lng, lat]` pair in range, every line at least two
/// vertices and the whole route within the vertex ceiling, so nothing that
/// the spatial insert would refuse at approval is stored, and no draft is
/// larger than a real route can be.
///
/// PORT NOTE: `geojson` is the raw input as the request map holds it (`request.parse()`), a list or an object as PHP's
/// `array` was. The sizes are the bytes of `php::json_encode` without flags. They equal PHP's `json_encode($geojson)`
/// except for three inputs, which no Pest test sends: an object with the keys `"0"` to `"n-1"` in order (PHP decoded a
/// list and prints `[..]`, fewer bytes), an integer that PHP decoded to another number (`-0` is `0`, one outside i64 is
/// the float `1.2345678901234567e+19`), and a number that overflows f64, such as `1e999` (PHP `json_encode` fails, the
/// length is 0 and both checks pass; here the number counts as sent).
pub fn geo_json_problem(geojson: &Value) -> Option<&'static str> {
  // Checked first: it also bounds every key the walk below does not read.
  if php::json_encode(geojson, php::JsonFlags::NONE).len() > MAX_GEOJSON_BYTES {
    return Some("بيانات المسار أكبر من الحجم المسموح");
  }

  let mut vertex_total = 0;

  for feature in items(&geojson["features"]) {
    let geom = &feature["geometry"];
    let r#type = geom["type"].as_str();
    let coords = &geom["coordinates"];

    if !is_array(coords) {
      return Some("إحداثيات غير صالحة في أحد المعالم");
    }

    let properties = &feature["properties"];
    if !properties.is_null() && php::json_encode(properties, php::JsonFlags::NONE).len() > MAX_FEATURE_PROPERTIES_BYTES {
      return Some("خصائص أحد المعالم أكبر من المسموح");
    }

    if r#type == Some("Point") {
      if !is_coordinate_pair(coords) {
        return Some("إحداثيات محطة غير صالحة \u{2014} يجب أن تكون [خط طول, خط عرض] ضمن النطاقات");
      }

      continue;
    }

    let rings = if r#type == Some("MultiLineString") {
      items(coords)
    } else {
      vec![coords]
    };
    for ring in rings {
      let pairs = items(ring);
      if !is_array(ring) || pairs.len() < 2 {
        return Some("خط المسار يجب أن يحتوي نقطتين على الأقل");
      }
      for pair in pairs {
        if !is_coordinate_pair(pair) {
          return Some("إحداثيات خط غير صالحة \u{2014} يجب أن تكون [خط طول, خط عرض] ضمن النطاقات");
        }
        vertex_total += 1;
        if vertex_total > transit_kml_import_service::MAX_VERTICES_PER_ROUTE {
          return Some("عدد نقاط الخط كبير جداً (الحد 5000 نقطة)");
        }
      }
    }
  }

  None
}

fn is_coordinate_pair(pair: &Value) -> bool {
  if !is_array(pair)
    || items(pair).len() < 2
    || !offset(pair, 0).is_some_and(php::value_is_numeric)
    || !offset(pair, 1).is_some_and(php::value_is_numeric)
  {
    return false;
  }
  let lng = offset(pair, 0).map_or(0.0, php::value_to_float);
  let lat = offset(pair, 1).map_or(0.0, php::value_to_float);

  // The last test is PHP's `! ($lng === 0.0 && $lat === 0.0)` in the form clippy accepts (nonminimal_bool).
  lng.is_finite() && lat.is_finite() && (-180.0..=180.0).contains(&lng) && (-90.0..=90.0).contains(&lat) && (lng != 0.0 || lat != 0.0)
}

// ***** PHP array idioms over a decoded value (no PHP source) *****

/// PHP `is_array` for a decoded JSON value: a list or a map.
fn is_array(value: &Value) -> bool {
  value.is_array() || value.is_object()
}

/// What a PHP `foreach` visits: the items of a list, or the values of a map. Anything else is no item, as `foreach`
/// over a scalar only warns.
fn items(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(list) => list.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

/// PHP `$array[$index]` for an integer offset: a list by position, a map by its key (`{"0": ..}` is key 0 in PHP).
fn offset(value: &Value, index: usize) -> Option<&Value> {
  match value {
    Value::Array(list) => list.get(index),
    Value::Object(map) => map.get(&index.to_string()),
    _ => None,
  }
}

// ***** a fact inside a rule expression (no PHP source) *****

/// `Facts::transit()['nearby_stops_radius_max_m']`, which PHP wrote into `'max:'..`.
///
/// PORT NOTE: a missing key is 0 with `Ok`, where PHP gave a 500, as in `color_index_max`.
fn nearby_stops_radius_max_m() -> laravel::Result<f64> {
  Ok(php::value_to_float(&facts::transit()?["nearby_stops_radius_max_m"]))
}

/// The ceiling for `Rule::max_value(..)`, or 0 when the facts file does not load.
///
/// TODO(port): PHP built `'max:'.self::colorIndexMax()` and `'max:'.Facts::transit()[..]` while it built the rule
/// array, so a missing or malformed `transit.json` was a 500 on every request that used the rules. A rule expression
/// is sync and cannot return the error, so it is reported here and the ceiling is 0: in the seven structs with a
/// `color_index` field a value above 0 fails `max_value` with a 422, and in `NearbyStopsInput` every `radius` does. A
/// handler that must keep the 500 calls `facts::transit()?` before it validates.
fn or_report<T: Default>(value: laravel::Result<T>) -> T {
  value.unwrap_or_else(|error| {
    laravel::report(error);
    T::default()
  })
}

// PORT STATUS
//   source:     app/Services/Transit/TransitRules.php (490 lines)
//   confidence: medium
//   todos:      2
//   notes:      two review rounds (7 fixed and 2 rejected, then 3 fixed and 0 rejected); every rule method is a <Method>Input struct (NearbyStopsInput, SearchInput, PoiSearchInput are #[laravel::query] for strict_query; the rest #[laravel::input] with anyone); routeGeoJson($sometimes) is RouteGeoJsonInput and RouteGeoJsonSometimesInput with nested *Geojson, *GeojsonFeaturesItem, *GeojsonFeaturesItemGeometry structs that the merged structs reuse; the color_index and radius ceilings are Rule::max_value(or_report(..)) from facts::transit(), so a handler that validates one of those structs calls facts::transit()? first to keep PHP's 500 on a broken transit.json (TODO on or_report); an empty geojson on a studio edit is a 422 where PHP stored it (TODO on RouteGeoJsonSometimesInput); the reason message is a literal pinned to rejection_reason::MAX_LENGTH by a const assert; geo_json_problem takes the raw &Value and returns Option<&'static str>, its size checks differ from PHP for three inputs named in its PORT NOTE; STATUS_LABELS is a &[(&str, &str)]; not compiled: Sometimes<nested struct>, required on a struct field and on a Value field, min_items and max_items on a Value field (a scalar must answer 422 with the array text, read in http validation/collections.rs:9, no test yet), a JSON number for the String ids city_id and route_id (must answer 422 with the exists text), Rule::max_items(CONST) and Rule::max_value(expr) in an attribute, required, between and exists on #[laravel::query] fields, file and invalid on Option<UploadedFile>
//   review:     10 fixed, 2 rejected
