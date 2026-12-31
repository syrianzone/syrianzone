//! Validation rules and messages for places, in one place.
//!
//! The public submission form, the owner management endpoints, the admin editor
//! and the agent tools all accept the same fields, and their Arabic refusals are
//! part of the product contract. One definition per field and one message map
//! mean a new limit or a reworded refusal cannot reach only one surface.
//!
//! Bounds and lengths are constants rather than inline numbers so the rule text
//! and the message that quotes it stay in step. The geography and the category
//! vocabulary are not owned here: they are shared facts
//! (resources/data/syria.json, places.json) that the browser reads too.
//!
//! PORT NOTE: `PlaceRules` has no state, so it is a module (DECISIONS.md). Each method that returns a rule array is an
//! input struct named `<Method>Input` (validation.md section 2). The GET routes (`listFilters`, `savesPage`,
//! `photoGridFilters`, `guideSort`, `adminFilters`, `reportFilters`, `geocode`, `nearby`) read `#[laravel::query]`
//! structs with `strict_query`. The MCP tools validate their structs with `declared_rules()`. A method that merges
//! others repeats their fields in the merged key order.
//!
//! PORT NOTE: `messages()`, `locationMessages()`, `reportMessages()` and `rejectionMessages()` have no function. Each
//! message is on the rule it names, as one literal (validation.md section 6). A text that PHP built with `sprintf`
//! from a constant is written out, and the assertions under the constants fail the build when a constant changes
//! without its text.
//!
//! TODO(port): the `uploaded` messages (`photos.*.uploaded`, `photo.uploaded`) are dropped, on `StoreInput::photos`,
//! `PhotosInput::photos` and `PhotoInput::photo`. PHP answered 422 with
//! "تعذر رفع الصورة، تأكد أن حجمها لا يتجاوز 12 ميغابايت" for an upload that PHP itself refused (over
//! `upload_max_filesize`, cut short, no temporary folder). The framework has no such rule: an upload over the 64 MB
//! limit (DECISIONS.md) is a 413 before the handler, with the body of the framework and not this text. No test has
//! shown that body.
//!
//! PORT NOTE: the helpers that return the rules of one field (`statusFilter`, `name`, `category`, `description`,
//! `lat`, `lng`, `photoFile`) have no item. Their rules are written on each field that uses them. `partial: true` is
//! `Sometimes<T>` with `required` ("not empty if sent").
//!
//! PORT NOTE: the `lat.between` and `lng.between` messages print the Syrian box as `32.0`, `37.5`, `35.5` and `42.5`,
//! the values of resources/data/syria.json today. PHP read them from the file for each request, and an attribute
//! takes a literal only. The rules themselves read the file.
//!
//! PORT NOTE: an MCP tool decodes its arguments with `serde_json::from_value` after the rules, so an integer field
//! refuses `"5"` and a `bool` field refuses `1` there, where PHP `integer` and `boolean` took them (mcp.md). Over
//! HTTP a `bool` also takes `on`, `yes`, `off` and `no` (DECISIONS.md).

use laravel::http::UploadedFile;
use laravel::validation::{Field, Rule, RuleError, Sometimes, ValidationRule};

use crate::models::place_report::PlaceReport;
use crate::services::places::guide_leaderboard::GuideLeaderboard;
use crate::services::places::place_audit_service::PlaceAuditService;
use crate::services::places::place_merge_service::PlaceMergeService;
use crate::services::places::place_moderation_service::PlaceModerationService;
use crate::support::facts;
use crate::support::php;
use crate::support::rejection_reason;
use crate::support::validation::dimensions::Dimensions;

pub const MAX_NAME: usize = 160;

pub const MIN_DESCRIPTION: usize = 20;

pub const MAX_DESCRIPTION: usize = 1000;

/// The upload cap, in kilobytes, before GD touches the bitmap.
pub const MAX_PHOTO_KILOBYTES: usize = 12288;

pub const MIN_PHOTO_EDGE: u32 = 200;

pub const MAX_PHOTO_EDGE: u32 = 6000;

// The messages below print these numbers as literals.
const _: () = assert!(MAX_NAME == 160 && MIN_DESCRIPTION == 20 && MAX_DESCRIPTION == 1000);
const _: () = assert!(MAX_PHOTO_KILOBYTES / 1024 == 12 && MIN_PHOTO_EDGE == 200 && MAX_PHOTO_EDGE == 6000);
const _: () = assert!(rejection_reason::MAX_LENGTH == 1000);
const _: () = assert!(PlaceModerationService::MAX_PHOTOS_PER_PLACE == 10);

/// The Syrian box every coordinate must fall inside, as the strings the
/// Arabic message prints (the forms show "32.0", not "32"). The bounds
/// themselves live in resources/data/syria.json, next to the box the client
/// and the POI search use.
pub fn lat_min() -> laravel::Result<String> {
  bound("lat_min")
}

pub fn lat_max() -> laravel::Result<String> {
  bound("lat_max")
}

pub fn lng_min() -> laravel::Result<String> {
  bound("lng_min")
}

pub fn lng_max() -> laravel::Result<String> {
  bound("lng_max")
}

pub fn statuses() -> laravel::Result<Vec<String>> {
  facts::place_statuses()
}

pub fn categories() -> laravel::Result<Vec<String>> {
  facts::place_categories()
}

/// The box as [minLng, minLat, maxLng, maxLat].
pub fn syria_box() -> laravel::Result<[f64; 4]> {
  facts::syria_box()
}

/// One box boundary, printed the way the forms show it ("32.0", not "32").
fn bound(edge: &str) -> laravel::Result<String> {
  Ok(php::number_format(php::value_to_float(&facts::syria()?["bbox"][edge]), 1, ".", ""))
}

/// A new submission: every field, with at least one photo.
// PORT NOTE: `store()` is `name()`, `category()`, `description()`, `lat()`, `lng()` and the two keys of `photos()`.
// `PlaceController::store` passes `messages()`. The handler reads the files from `photos`, where PHP read
// `$request->file('photos')`.
//
// TODO(port): not compiled, here and on every struct below that repeats these fields. verified.md 10.1, 10.6 and 10.8
// have `min_length`, `max_length`, `one_of`, `Rule::one_of(CONST)`, `each(..).label(..)` and
// `required, image, max_kilobytes(2048)` only. Not in it: a `Rule::between(..)`, `Rule::min_length(..)`,
// `Rule::max_length(..)`, `Rule::max_items(..)` or `Rule::one_of(Vec<String>)` expression in the attribute, and on
// `photos` `mimes(..)`, a `Rule::max_kilobytes(..)` expression and a custom rule inside `each(..)`,
// `each(..).label(..).invalid(..)`, and `invalid = ".."` on a field of `UploadedFile`.
#[laravel::input]
#[validate(anyone)]
pub struct StoreInput {
  #[validate(
    required.message("أدخل اسم المكان"),
    Rule::max_length(MAX_NAME).message("اسم المكان يجب ألا يتجاوز 160 حرفاً"),
    label = "الاسم",
    invalid = "اسم المكان يجب أن يكون نصاً"
  )]
  pub name: String,
  #[validate(
    required.message("اختر التصنيف"),
    Rule::one_of(or_report(categories())).message("التصنيف المختار غير صالح"),
    label = "التصنيف",
    invalid = "التصنيف المختار غير صالح"
  )]
  pub category: String,
  #[validate(
    required.message("أدخل وصف المكان"),
    Rule::min_length(MIN_DESCRIPTION).message("الوصف يجب ألا يقل عن 20 حرفاً"),
    Rule::max_length(MAX_DESCRIPTION).message("الوصف يجب ألا يتجاوز 1000 حرف"),
    label = "الوصف",
    invalid = "الوصف يجب أن يكون نصاً"
  )]
  pub description: String,
  #[validate(
    required.message("حدد موقع المكان على الخريطة"),
    Rule::between(edge(lat_min()), edge(lat_max())).message("خط العرض يجب أن يكون بين 32.0 و 37.5 (داخل سوريا)"),
    label = "خط العرض",
    invalid = "خط العرض يجب أن يكون رقماً"
  )]
  pub lat: f64,
  #[validate(
    required.message("حدد موقع المكان على الخريطة"),
    Rule::between(edge(lng_min()), edge(lng_max())).message("خط الطول يجب أن يكون بين 35.5 و 42.5 (داخل سوريا)"),
    label = "خط الطول",
    invalid = "خط الطول يجب أن يكون رقماً"
  )]
  pub lng: f64,
  #[validate(
    required.message("أضف صورة واحدة على الأقل"),
    min_items(1).message("أضف صورة واحدة على الأقل"),
    Rule::max_items(PlaceModerationService::MAX_PHOTOS_PER_PLACE as usize).message("الحد الأقصى 10 صور"),
    each(
      required.message("تعذر قراءة إحدى الصور، أعد اختيارها"),
      image.message("الملف يجب أن يكون صورة"),
      mimes("jpg", "jpeg", "png", "webp").message("الصورة يجب أن تكون بصيغة JPG أو PNG أو WebP"),
      Rule::max_kilobytes(MAX_PHOTO_KILOBYTES).message("حجم الصورة يجب ألا يتجاوز 12 ميغابايت"),
      Dimensions {
        min_width: Some(MIN_PHOTO_EDGE),
        min_height: Some(MIN_PHOTO_EDGE),
        max_width: Some(MAX_PHOTO_EDGE),
        max_height: Some(MAX_PHOTO_EDGE)
      }
      .message("أبعاد الصورة يجب أن تكون بين 200x200 و 6000x6000 بكسل")
    )
    .label("الصورة المرفقة")
    .invalid("الملف يجب أن يكون صورة"),
    label = "الصور",
    invalid = "صيغة الصور المرسلة غير صالحة"
  )]
  pub photos: Vec<UploadedFile>,
}

/// The owner's edit form: any subset of the text fields.
// PORT NOTE: `name(partial: true)`, `category(partial: true)` and `description(partial: true)`, with `messages()`.
// `PlaceController::updateDetails` answers "no changes" when `$validated === []`: that is every field `is_missing()`.
#[laravel::input]
#[validate(anyone)]
pub struct DetailsInput {
  #[validate(
    required.message("أدخل اسم المكان"),
    Rule::max_length(MAX_NAME).message("اسم المكان يجب ألا يتجاوز 160 حرفاً"),
    label = "الاسم",
    invalid = "اسم المكان يجب أن يكون نصاً"
  )]
  pub name: Sometimes<String>,
  #[validate(
    required.message("اختر التصنيف"),
    Rule::one_of(or_report(categories())).message("التصنيف المختار غير صالح"),
    label = "التصنيف",
    invalid = "التصنيف المختار غير صالح"
  )]
  pub category: Sometimes<String>,
  #[validate(
    required.message("أدخل وصف المكان"),
    Rule::min_length(MIN_DESCRIPTION).message("الوصف يجب ألا يقل عن 20 حرفاً"),
    Rule::max_length(MAX_DESCRIPTION).message("الوصف يجب ألا يتجاوز 1000 حرف"),
    label = "الوصف",
    invalid = "الوصف يجب أن يكون نصاً"
  )]
  pub description: Sometimes<String>,
}

/// The admin editor: the same text fields plus the pin.
// PORT NOTE: the fields of `details()`, then `lat(partial: true)` and `lng(partial: true)`, with `messages()`.
//
// TODO(port): not compiled: `required` on a `Sometimes<f64>` (`lat`, `lng`), here and in `PlaceChangesInput`.
// verified.md has `required` on a `Sometimes` text only.
#[laravel::input]
#[validate(anyone)]
pub struct EditInput {
  #[validate(
    required.message("أدخل اسم المكان"),
    Rule::max_length(MAX_NAME).message("اسم المكان يجب ألا يتجاوز 160 حرفاً"),
    label = "الاسم",
    invalid = "اسم المكان يجب أن يكون نصاً"
  )]
  pub name: Sometimes<String>,
  #[validate(
    required.message("اختر التصنيف"),
    Rule::one_of(or_report(categories())).message("التصنيف المختار غير صالح"),
    label = "التصنيف",
    invalid = "التصنيف المختار غير صالح"
  )]
  pub category: Sometimes<String>,
  #[validate(
    required.message("أدخل وصف المكان"),
    Rule::min_length(MIN_DESCRIPTION).message("الوصف يجب ألا يقل عن 20 حرفاً"),
    Rule::max_length(MAX_DESCRIPTION).message("الوصف يجب ألا يتجاوز 1000 حرف"),
    label = "الوصف",
    invalid = "الوصف يجب أن يكون نصاً"
  )]
  pub description: Sometimes<String>,
  #[validate(
    required.message("حدد موقع المكان على الخريطة"),
    Rule::between(edge(lat_min()), edge(lat_max())).message("خط العرض يجب أن يكون بين 32.0 و 37.5 (داخل سوريا)"),
    label = "خط العرض",
    invalid = "خط العرض يجب أن يكون رقماً"
  )]
  pub lat: Sometimes<f64>,
  #[validate(
    required.message("حدد موقع المكان على الخريطة"),
    Rule::between(edge(lng_min()), edge(lng_max())).message("خط الطول يجب أن يكون بين 35.5 و 42.5 (داخل سوريا)"),
    label = "خط الطول",
    invalid = "خط الطول يجب أن يكون رقماً"
  )]
  pub lng: Sometimes<f64>,
}

// PORT NOTE: `location()` with `locationMessages()`: the owner's move-pin form has always asked for the coordinates
// with the shorter wording, and every other place refusal is shared.
#[laravel::input]
#[validate(anyone)]
pub struct LocationInput {
  #[validate(
    required.message("أدخل الإحداثيات"),
    Rule::between(edge(lat_min()), edge(lat_max())).message("خط العرض يجب أن يكون بين 32.0 و 37.5 (داخل سوريا)"),
    label = "خط العرض",
    invalid = "خط العرض يجب أن يكون رقماً"
  )]
  pub lat: f64,
  #[validate(
    required.message("أدخل الإحداثيات"),
    Rule::between(edge(lng_min()), edge(lng_max())).message("خط الطول يجب أن يكون بين 35.5 و 42.5 (داخل سوريا)"),
    label = "خط الطول",
    invalid = "خط الطول يجب أن يكون رقماً"
  )]
  pub lng: f64,
}

/// PHP `integer` on a query string: `filter_var($value, FILTER_VALIDATE_INT)`.
///
/// PORT NOTE: no PHP source. The framework has no integer rule for a query string: `strict_query` runs the rules over
/// the raw text, and `min_value` reads that text as a decimal, so `1.5`, `05` and `1e3` would pass. The same private
/// rule is in `contributor_rules.rs` and `prayer_rules.rs`.
///
/// PORT NOTE: the rules run twice. `strict_query` runs them over the query text, where a missing key skips every rule
/// as PHP `sometimes` did. Then `request.query` runs them again on the decoded struct, and there a `#[default]` that
/// the client did not send counts as present, with no text: `field.value` is `None`
/// (laravel-rust-http-0.1.3/src/validation/mod.rs:774). The client sent nothing, so there is no text to refuse. Without
/// this a query without `page` was a 400.
struct Integer;

impl ValidationRule for Integer {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    match field.value {
      None => Ok(()),
      Some(value) if value.as_str().is_some_and(|value| php::filter_int(value).is_some()) => Ok(()),
      Some(_) => Err(field.reject("حقل :attribute يجب أن يكون عدداً صحيحاً.")),
    }
  }
}

/// The public list filters (/places).
///
/// PORT NOTE: a GET route validates it, so it is a query struct for `strict_query`. Every key is `sometimes` without
/// `nullable`, so a field is not an `Option` (foundation.md section 7): `?q=` is a 422 as in PHP. A missing text
/// decodes to the `#[default]` `""`. `PlaceDirectory::search` tests these keys with `! empty(..)` and `sort` with
/// `?? 'newest'`, so the default reads as the missing key. The paginator reads `page` itself.
///
/// PORT NOTE: `user_id` is a `Sometimes<i64>`, not a `#[default]` 0. The decode pass of `request.query` runs the
/// rules on a default as on a sent value (laravel-rust-http-0.1.3/src/validation/mod.rs:774), and 0 fails
/// `min_value(1)`, so every query without `user_id` was a 400. A blank text skips the rules, which is why the `""` of
/// the texts passes. `Sometimes::Missing` skips them too.
///
/// TODO(port): not compiled on a `#[laravel::query]` field: `invalid = ".."`, a `Rule::one_of(..)` or
/// `Rule::between(..)` expression and a custom rule, here and in the seven query structs below. verified.md 10.6 and
/// 10.9 have them on an input struct, and the query macro expands to the same `Validate` derive. `?page=` answers one
/// message where PHP had two (integer, then min), as in `contributor_rules.rs`.
#[laravel::query]
pub struct ListFiltersInput {
  #[default]
  #[validate(
    Rule::one_of(or_report(categories())).message("حقل :attribute المختار غير صالح."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: String,
  #[default]
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: String,
  #[default]
  #[validate(
    one_of("newest", "popular").message("حقل :attribute المختار غير صالح."),
    label = "الترتيب",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub sort: String,
  // TODO(port): not from verified.md, first run here: a `Sometimes<i64>` field with rules on a `#[laravel::query]`
  // struct. The framework's own tests have `Sometimes<String>` on one (laravel-rust-0.1.3/tests/validation.rs:1139).
  #[validate(
    Integer,
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المستخدم",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub user_id: Sometimes<i64>,
  // A governorate id (`damascus`, `rural-damascus`, …), as the hubs use.
  #[default]
  #[validate(
    Rule::one_of(or_report(governorate_ids())).message("حقل :attribute المختار غير صالح."),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: String,
  #[default = 1]
  #[validate(
    Integer,
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: i64,
}

/// The page of the account's saved places.
// PORT NOTE: a query struct for `strict_query` (GET /my/saves). The handler does not read the value.
#[laravel::query]
pub struct SavesPageInput {
  #[default = 1]
  #[validate(
    Integer,
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: i64,
}

/// The photo grid's filter: one author's photos.
// PORT NOTE: a query struct for `strict_query` (GET /places/photos). A missing `user_id` is `Sometimes::Missing`, which
// the handler's `! empty($validated['user_id'])` reads as no filter. Not a `#[default]` 0: the decode pass would run
// `min_value(1)` on it and answer 400 (the PORT NOTE of `ListFiltersInput`).
#[laravel::query]
pub struct PhotoGridFiltersInput {
  #[validate(
    Integer,
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المستخدم",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub user_id: Sometimes<i64>,
  #[default = 1]
  #[validate(
    Integer,
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: i64,
}

/// The guides leaderboard's sort.
// PORT NOTE: a query struct for `strict_query` (GET /guides). A missing `sort` is `""`, which the handler reads as
// the missing key of `$validated['sort'] ?? 'points'`.
#[laravel::query]
pub struct GuideSortInput {
  #[default]
  #[validate(
    Rule::one_of(GuideLeaderboard::SORTS).message("حقل :attribute المختار غير صالح."),
    label = "الترتيب",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub sort: String,
}

/// The admin list's moderation status filter.
// PORT NOTE: `statusFilter()` on `status`. A query struct for `strict_query` (GET /admin/places). A missing `status`
// is `""`, which the handler reads as the missing key of `$validated['status'] ?? 'pending'`.
#[laravel::query]
pub struct AdminFiltersInput {
  #[default]
  #[validate(
    Rule::one_of(statuses_or_all()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub status: String,
}

/// A rejection's optional reason, shown to the author.
///
/// PORT NOTE: `RejectionReason::rules()` is written on the field: the attribute takes one rule at a time, and its
/// `.message(..)` takes a string literal only, so `rejection_reason::message()` cannot be passed. The literal is its
/// text with `MAX_LENGTH` filled in. `rejectionMessages()` has one message, `reason.max`, and it is on the rule.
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

/// A visitor's report on a published place.
// PORT NOTE: `report()` with `reportMessages()`.
#[laravel::input]
#[validate(anyone)]
pub struct ReportInput {
  #[validate(
    required.message("اختر سبب البلاغ"),
    Rule::one_of(PlaceReport::REASONS.iter().copied()).message("سبب البلاغ غير صالح"),
    label = "السبب",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub reason: String,
  #[validate(
    max_length(1000).message("التفاصيل يجب ألا تتجاوز 1000 حرف"),
    label = "التفاصيل",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub details: Option<String>,
}

/// The report queue's status filter: a stored status, or `all`.
// PORT NOTE: a query struct for `strict_query` (GET /admin/place-reports). A missing `status` is `""`, which the
// handler reads as the missing key of `$validated['status'] ?? 'open'`.
#[laravel::query]
pub struct ReportFiltersInput {
  #[default]
  #[validate(
    Rule::one_of(PlaceReport::STATUSES.iter().copied().chain(["all"])).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub status: String,
}

/// Deciding a report: dismiss it, or uphold it and unpublish the place.
#[laravel::input]
#[validate(anyone)]
pub struct ReportDecisionInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    one_of("dismiss", "unpublish").message("حقل :attribute المختار غير صالح."),
    label = "الإجراء",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub action: String,
}

/// An agent naming one place.
#[laravel::input]
#[validate(anyone)]
pub struct PlaceRefInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المكان",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub place_id: i64,
}

/// An agent naming one photo.
#[laravel::input]
#[validate(anyone)]
pub struct PhotoRefInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصورة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub photo_id: i64,
}

/// An agent's permanent delete: the place, and an explicit confirmation.
// PORT NOTE: the key of `placeRef()`, then `confirm`.
//
// TODO(port): not compiled: `required` with a message on a `bool` (`confirm`). verified.md has a `bool` field with
// no rule only.
#[laravel::input]
#[validate(anyone)]
pub struct DeletionInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المكان",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub place_id: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    label = "التأكيد",
    invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً."
  )]
  pub confirm: bool,
}

/// An agent's rejection: the place, and the optional reason.
// PORT NOTE: the key of `placeRef()`, then the key of `rejection()`. `RejectPlaceTool` passes `rejectionMessages()`.
#[laravel::input]
#[validate(anyone)]
pub struct PlaceRejectionInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المكان",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub place_id: i64,
  #[validate(
    Rule::max_length(rejection_reason::MAX_LENGTH).message("سبب الرفض يجب ألا يتجاوز 1000 حرفاً"),
    label = "السبب",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub reason: Option<String>,
}

/// An agent's edit: the place, and only the admin-editor fields to change.
// PORT NOTE: the key of `placeRef()`, then the keys of `edit()`. `UpdatePlaceTool` passes `messages()`.
#[laravel::input]
#[validate(anyone)]
pub struct PlaceChangesInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المكان",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub place_id: i64,
  #[validate(
    required.message("أدخل اسم المكان"),
    Rule::max_length(MAX_NAME).message("اسم المكان يجب ألا يتجاوز 160 حرفاً"),
    label = "الاسم",
    invalid = "اسم المكان يجب أن يكون نصاً"
  )]
  pub name: Sometimes<String>,
  #[validate(
    required.message("اختر التصنيف"),
    Rule::one_of(or_report(categories())).message("التصنيف المختار غير صالح"),
    label = "التصنيف",
    invalid = "التصنيف المختار غير صالح"
  )]
  pub category: Sometimes<String>,
  #[validate(
    required.message("أدخل وصف المكان"),
    Rule::min_length(MIN_DESCRIPTION).message("الوصف يجب ألا يقل عن 20 حرفاً"),
    Rule::max_length(MAX_DESCRIPTION).message("الوصف يجب ألا يتجاوز 1000 حرف"),
    label = "الوصف",
    invalid = "الوصف يجب أن يكون نصاً"
  )]
  pub description: Sometimes<String>,
  #[validate(
    required.message("حدد موقع المكان على الخريطة"),
    Rule::between(edge(lat_min()), edge(lat_max())).message("خط العرض يجب أن يكون بين 32.0 و 37.5 (داخل سوريا)"),
    label = "خط العرض",
    invalid = "خط العرض يجب أن يكون رقماً"
  )]
  pub lat: Sometimes<f64>,
  #[validate(
    required.message("حدد موقع المكان على الخريطة"),
    Rule::between(edge(lng_min()), edge(lng_max())).message("خط الطول يجب أن يكون بين 35.5 و 42.5 (داخل سوريا)"),
    label = "خط الطول",
    invalid = "خط الطول يجب أن يكون رقماً"
  )]
  pub lng: Sometimes<f64>,
}

/// A page of a moderation listing.
#[laravel::input]
#[validate(anyone)]
pub struct PagingInput {
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: Sometimes<i64>,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(100).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "عدد العناصر في الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub per_page: Sometimes<i64>,
}

/// An agent's moderation queue: the admin list's status filter, paged.
// PORT NOTE: the key of `adminFilters()`, then the keys of `paging()`. An MCP tool validates it, so it is an input
// struct and `status` is a `Sometimes<String>`.
#[laravel::input]
#[validate(anyone)]
pub struct ModerationQueueInput {
  #[validate(
    Rule::one_of(statuses_or_all()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub status: Sometimes<String>,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: Sometimes<i64>,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(100).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "عدد العناصر في الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub per_page: Sometimes<i64>,
}

/// An agent's report queue: the report status filter, paged.
// PORT NOTE: the key of `reportFilters()`, then the keys of `paging()`, as an input struct for the MCP tool.
#[laravel::input]
#[validate(anyone)]
pub struct ReportQueueInput {
  #[validate(
    Rule::one_of(PlaceReport::STATUSES.iter().copied().chain(["all"])).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub status: Sometimes<String>,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: Sometimes<i64>,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(100).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "عدد العناصر في الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub per_page: Sometimes<i64>,
}

/// The data-quality audit: which kinds to run, and how many findings each.
#[laravel::input]
#[validate(anyone)]
pub struct AuditFiltersInput {
  #[validate(
    each(Rule::one_of(PlaceAuditService::KINDS).message("حقل :attribute المختار غير صالح.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub kinds: Sometimes<Vec<String>>,
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(200).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الحد",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub limit: Sometimes<i64>,
}

/// Merging a duplicate place into the one kept.
#[laravel::input]
#[validate(anyone)]
pub struct MergeInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub source_id: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub target_id: i64,
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub dry_run: Sometimes<bool>,
  #[validate(
    Rule::one_of(PlaceMergeService::KEEP_DESCRIPTION_OPTIONS.iter().copied()).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub keep_description: Sometimes<String>,
}

/// The geocoder proxy's query.
// PORT NOTE: a query struct for `strict_query` (GET /places/geocode).
#[laravel::query]
pub struct GeocodeInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(2).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: String,
}

/// The nearby drawer's query. The bounds here are the geographic ones, not
/// the Syria box: a visitor near the border may legitimately ask about a
/// point outside it.
///
/// PORT NOTE: a query struct for `strict_query` (GET /places/nearby). `radius_km` is `sometimes` without `nullable`,
/// so it is not an `Option`: `?radius_km=` is a 422 as in PHP. A missing `radius_km` is `Sometimes::Missing`, the
/// missing key of `$validated['radius_km'] ?? Facts::places()['nearby']['radius_km_default']`. Not a `#[default]`
/// 0.0: the decode pass would run `between` on it and answer 400 (the PORT NOTE of `ListFiltersInput`).
/// `include_pending` stays the text that passed `in:0,1,true,false`, and `""` when the key is missing. The handler
/// reads it as `$request->boolean('include_pending')` did: `1` and `true` are true.
#[laravel::query]
pub struct NearbyInput {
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
    Rule::between(or_report(nearby_radius("radius_km_min")), or_report(nearby_radius("radius_km_max")))
      .message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "نصف القطر",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub radius_km: Sometimes<f64>,
  // Strict boolean rule rejects the "true"/"false" strings axios puts in query params.
  #[default]
  #[validate(
    one_of("0", "1", "true", "false").message("حقل :attribute المختار غير صالح."),
    label = "تضمين الطلبات المعلّقة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub include_pending: String,
}

/// One or more photos, as the submission form sends them.
// PORT NOTE: `photoFile()` is inside `each(..)`. The texts are those of `messages()`, which every caller passes.
#[laravel::input]
#[validate(anyone)]
pub struct PhotosInput {
  #[validate(
    required.message("أضف صورة واحدة على الأقل"),
    min_items(1).message("أضف صورة واحدة على الأقل"),
    Rule::max_items(PlaceModerationService::MAX_PHOTOS_PER_PLACE as usize).message("الحد الأقصى 10 صور"),
    each(
      required.message("تعذر قراءة إحدى الصور، أعد اختيارها"),
      image.message("الملف يجب أن يكون صورة"),
      mimes("jpg", "jpeg", "png", "webp").message("الصورة يجب أن تكون بصيغة JPG أو PNG أو WebP"),
      Rule::max_kilobytes(MAX_PHOTO_KILOBYTES).message("حجم الصورة يجب ألا يتجاوز 12 ميغابايت"),
      Dimensions {
        min_width: Some(MIN_PHOTO_EDGE),
        min_height: Some(MIN_PHOTO_EDGE),
        max_width: Some(MAX_PHOTO_EDGE),
        max_height: Some(MAX_PHOTO_EDGE)
      }
      .message("أبعاد الصورة يجب أن تكون بين 200x200 و 6000x6000 بكسل")
    )
    .label("الصورة المرفقة")
    .invalid("الملف يجب أن يكون صورة"),
    label = "الصور",
    invalid = "صيغة الصور المرسلة غير صالحة"
  )]
  pub photos: Vec<UploadedFile>,
}

/// A single photo, as the add-photo endpoint sends it.
// PORT NOTE: `photoFile()` on `photo`, with `messages()`. The handler reads the file from `photo`, where PHP read
// `$request->file('photo')`.
#[laravel::input]
#[validate(anyone)]
pub struct PhotoInput {
  #[validate(
    required.message("أضف صورة"),
    image.message("الملف يجب أن يكون صورة"),
    mimes("jpg", "jpeg", "png", "webp").message("الصورة يجب أن تكون بصيغة JPG أو PNG أو WebP"),
    Rule::max_kilobytes(MAX_PHOTO_KILOBYTES).message("حجم الصورة يجب ألا يتجاوز 12 ميغابايت"),
    Dimensions {
      min_width: Some(MIN_PHOTO_EDGE),
      min_height: Some(MIN_PHOTO_EDGE),
      max_width: Some(MAX_PHOTO_EDGE),
      max_height: Some(MAX_PHOTO_EDGE)
    }
    .message("أبعاد الصورة يجب أن تكون بين 200x200 و 6000x6000 بكسل"),
    label = "الصورة المرفقة",
    invalid = "الملف يجب أن يكون صورة"
  )]
  pub photo: UploadedFile,
}

/// Visitor-proposed structured edit to a published place.
// PORT NOTE: `editSuggestion()` with `messages()`. `PlaceEditSuggestionService::submit` reads a null and a missing
// key the same way, so each field is an `Option`.
//
// TODO(port): not compiled: `required_with(lng)` and `required_with(lat)`, a rule that names another field of the
// struct, with `:values` in its message. Not in verified.md.
#[laravel::input]
#[validate(anyone)]
pub struct EditSuggestionInput {
  #[validate(
    min_length(2).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    Rule::max_length(MAX_NAME).message("اسم المكان يجب ألا يتجاوز 160 حرفاً"),
    label = "الاسم",
    invalid = "اسم المكان يجب أن يكون نصاً"
  )]
  pub name: Option<String>,
  #[validate(
    Rule::one_of(or_report(categories())).message("التصنيف المختار غير صالح"),
    label = "التصنيف",
    invalid = "التصنيف المختار غير صالح"
  )]
  pub category: Option<String>,
  #[validate(
    Rule::min_length(MIN_DESCRIPTION).message("الوصف يجب ألا يقل عن 20 حرفاً"),
    Rule::max_length(MAX_DESCRIPTION).message("الوصف يجب ألا يتجاوز 1000 حرف"),
    label = "الوصف",
    invalid = "الوصف يجب أن يكون نصاً"
  )]
  pub description: Option<String>,
  #[validate(
    required_with(lng).message("حقل :attribute مطلوب عند وجود :values."),
    Rule::between(edge(lat_min()), edge(lat_max())).message("خط العرض يجب أن يكون بين 32.0 و 37.5 (داخل سوريا)"),
    label = "خط العرض",
    invalid = "خط العرض يجب أن يكون رقماً"
  )]
  pub lat: Option<f64>,
  #[validate(
    required_with(lat).message("حقل :attribute مطلوب عند وجود :values."),
    Rule::between(edge(lng_min()), edge(lng_max())).message("خط الطول يجب أن يكون بين 35.5 و 42.5 (داخل سوريا)"),
    label = "خط الطول",
    invalid = "خط الطول يجب أن يكون رقماً"
  )]
  pub lng: Option<f64>,
  #[validate(
    max_length(1000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الملاحظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub note: Option<String>,
}

/// Optional resolution note when approving or rejecting a place edit suggestion.
#[laravel::input]
#[validate(anyone)]
pub struct ReviewEditSuggestionInput {
  #[validate(
    max_length(1000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub resolution_note: Option<String>,
}

// ***** a fact inside a rule expression (no PHP source) *****

/// `[...self::statuses(), 'all']`: the moderation status filter takes the three stored values plus "all".
fn statuses_or_all() -> Vec<String> {
  let mut statuses = or_report(statuses());
  statuses.push("all".to_owned());

  statuses
}

/// `array_column(Facts::governorates(), 'id')`.
fn governorate_ids() -> laravel::Result<Vec<String>> {
  Ok(facts::governorates()?.into_iter().map(|row| php::value_to_string(&row["id"])).collect())
}

/// `Facts::places()['nearby'][..]`, which PHP wrote into `'between:'..`.
///
/// PORT NOTE: a missing key is 0 with `Ok`, where PHP gave a 500 (undefined array key), the convention of every facts
/// read.
fn nearby_radius(edge: &str) -> laravel::Result<f64> {
  Ok(php::value_to_float(&facts::places()?["nearby"][edge]))
}

/// One box boundary as the number that `'between:'.self::latMin().','.self::latMax()` compared with.
fn edge(bound: laravel::Result<String>) -> f64 {
  or_report(bound.map(|text| php::to_float(&text)))
}

/// The fact for a rule expression, or its empty value when the facts file does not load.
///
/// TODO(port): PHP read `Facts::placeCategories()`, the Syrian box and the other facts while it built the rule array,
/// so a missing or malformed `places.json`, `syria.json` or `governorates.json` was a 500 on every request that used
/// the rules. A rule expression is sync and cannot return the error, so it is reported here and the value is empty.
/// An empty `one_of` list refuses every value with a 422, but the rest is not a refusal: `between` includes its
/// ends, so a box or a radius of 0 and 0 accepts the value 0 (`lat=0`, `lng=0`, `radius_km=0`), and
/// `statuses_or_all()` still accepts `all`. A request that leaves an optional field out passes too. PHP answered 500
/// in each of these cases. A handler that must keep the 500 reads the fact with `?` before it validates.
fn or_report<T: Default>(value: laravel::Result<T>) -> T {
  value.unwrap_or_else(|error| {
    laravel::report(error);
    T::default()
  })
}

// PORT STATUS
//   source:     app/Services/Places/PlaceRules.php (629 lines)
//   confidence: medium
//   todos:      8
//   notes:      every rule method is a <Method>Input struct: 8 #[laravel::query] structs for strict_query (ListFiltersInput, SavesPageInput, PhotoGridFiltersInput, GuideSortInput, AdminFiltersInput, ReportFiltersInput, GeocodeInput, NearbyInput), the rest #[laravel::input] with anyone; a sometimes query text is a #[default] field, so an empty text means missing; a sometimes query number (user_id of ListFiltersInput and PhotoGridFiltersInput, NearbyInput::radius_km) is Sometimes<T>, because the decode pass of request.query runs the rules on a #[default] and 0 and 0.0 failed min_value and between there (400 for every query without the key), and the private Integer rule passes a missing text for the same reason; ?radius_km= and ?user_id= stay a 422 as in PHP; partial fields are Sometimes<T> with required; lat_min/lat_max/lng_min/lng_max/statuses/categories/syria_box return laravel::Result and need the application; facts inside rule expressions go through or_report (a facts error is reported and the value is empty: one_of refuses, but between(0, 0) accepts 0 and statuses_or_all accepts all, where PHP gave a 500, TODO); PlaceMergeService::KEEP_DESCRIPTION_OPTIONS (&'static [&'static str], place_merge_service.rs) and PlaceModerationService::MAX_PHOTOS_PER_PLACE (i64, place_moderation_service.rs, cast to usize for Rule::max_items) are associated constants, as GuideLeaderboard::SORTS and PlaceAuditService::KINDS are; all Arabic texts are literals, pinned to the constants by const asserts; the uploaded messages are dropped (PHP 422, framework 413 with another body, TODO); not from verified.md, each under a TODO(port): Rule::between/min_length/max_length/max_items/max_kilobytes/one_of(Vec<String>) expressions in an attribute, mimes and a Rule:: expression inside each(..), each(..).label(..).invalid(..), required_with(field), required on a bool and on Sometimes<f64>, invalid on an UploadedFile field, and invalid, Rule:: expressions and the private Integer rule on #[laravel::query] fields
//   review:     8 fixed, 1 rejected
