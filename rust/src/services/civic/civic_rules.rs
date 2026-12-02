//! Validation for the admin's civic datasets: border crossings, Syrian sites
//! and the People's Assembly members.
//!
//! PORT NOTE: each rule method is an input struct named `<Method>Input` (`validation.md` section 2), with the PHP
//! rules and the Arabic messages of `lang/ar/validation.php` on its fields. The public GET filters
//! (`publicCrossingIndex`, `publicSiteIndex`, `publicHouseIndex`) are `#[laravel::query]` structs for `strict_query`.
//! `$isUpdate` changes which fields are required, so `crossing`, `houseMember` and `site` have one struct for each
//! value a caller passes. The part that needs `$id`, a unique rule that skips the record's own row, is a
//! `*_rules(rules, id)` function: the `rules` hook of the update struct calls it with the route's `{id}`. An MCP tool
//! passes `crossing_changes_rules(CrossingChangesInput::declared_rules(), args.get("id"))` to `validated_with`, the
//! helper that `mcp.md` A.5 plans in `crate::mcp::tools::concerns::validates_tool_input`, which is not written yet.
//!
//! PORT NOTE: PHP finds the record (`crossingOrFail($id)`, a 404) before it validates `crossing($id, isUpdate: true)`,
//! and the member and site updates do the same. `Valid<T>` validates in the extractor, before the find, so the three
//! update handlers take `request: Request` and call `request.validate()` after the find (`validation.md` section 2).
//!
//! PORT NOTE: `tags` is a `Vec`. PHP `tags.*` also takes a keyed map, where a `Vec` answers 422. Every client sends a
//! list: the admin form (`Pages/Admin/Sites/Index.tsx`: `parseTags` returns `string[]`), the MCP schema
//! (`SyrianSitesTool.php`: `$schema->array()->items(..)`) and the Pest payloads (`SitesDirectoryTest.php`,
//! `Contract/AdminContractTest.php`).

use laravel::http::Request;
use laravel::validation::{DatabaseRules, Rule, Rules, Sometimes, ValidatesRequest};
use serde_json::Value;

use crate::models::house_member2026::HouseMember2026;
use crate::support::php;

pub const CROSSING_TYPES: &[&str] = &["crossing", "port"];

pub const CROSSING_STATUSES: &[&str] = &["open", "closed", "opening_soon", "unknown"];

pub const MEMBER_GENDERS: &[&str] = &["M", "F", "m", "f"];

pub const MEMBER_STATUSES: &[&str] = &["active", "resigned", "dead", "inactive"];

/// Creating a crossing: `CivicRules::crossing()`.
///
/// PORT NOTE: `Rule::unique('crossings', 'slug')->ignore($id)` with the default `$id` null ignores no row, so this
/// struct declares `unique` in the attribute and has no hook. Its rules never go through `crossing_rules`.
#[laravel::input]
#[validate(anyone)]
pub struct CrossingInput {
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    unique("crossings", "slug").message("حقل :attribute مستخدم من قبل."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Option<String>,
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
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub country: Option<String>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: Option<String>,
  #[validate(
    Rule::one_of(CROSSING_TYPES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: Sometimes<String>,
  #[validate(
    Rule::one_of(CROSSING_STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<String>,
  #[validate(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub hours_ar: Option<String>,
  #[validate(max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub notes_ar: Option<String>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub phone: Option<String>,
  #[validate(
    between(-90, 90).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط العرض",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub lat: Option<f64>,
  #[validate(
    between(-180, 180).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط الطول",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub lng: Option<f64>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Sometimes<i64>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  // PORT NOTE: PHP `array` with no child rule is a `Value`, and its array check is `min_items(0)` (`validation.md` 3).
  // A value that is not an array or an object fails it with the `invalid` text (http/validation/collections.rs:9).
  #[validate(min_items(0).message("حقل :attribute يجب أن يكون مصفوفة."), invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub meta: Option<Value>,
}

/// Editing crossing `$id` (every field optional, its own slug allowed): `CivicRules::crossing($id, isUpdate: true)`.
///
/// TODO(port): `CivicEditor::updateCrossing` passes this whole array to `$crossing->fill()`. Add `fills = Crossing`
/// when `src/models/crossing.rs` exists and its column types match (`lat` and `lng` are DECIMAL columns).
#[laravel::input]
pub struct CrossingIsUpdateInput {
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Sometimes<String>,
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
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub country: Sometimes<Option<String>>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(CROSSING_TYPES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: Sometimes<String>,
  #[validate(
    Rule::one_of(CROSSING_STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<String>,
  #[validate(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub hours_ar: Sometimes<Option<String>>,
  #[validate(max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub notes_ar: Sometimes<Option<String>>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub phone: Sometimes<Option<String>>,
  #[validate(
    between(-90, 90).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط العرض",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub lat: Sometimes<Option<f64>>,
  #[validate(
    between(-180, 180).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط الطول",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub lng: Sometimes<Option<f64>>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Sometimes<i64>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  #[validate(min_items(0).message("حقل :attribute يجب أن يكون مصفوفة."), invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub meta: Sometimes<Option<Value>>,
}

impl ValidatesRequest for CrossingIsUpdateInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    Ok(crossing_rules(rules, request.route_as::<Option<i64>>("id")?))
  }
}

/// The rule of `CivicRules::crossing($id, ..)` that needs `$id`: the slug is unique among the crossings, the row of
/// `$id` excepted. `None` ignores no row. Only for `CrossingIsUpdateInput` and `CrossingChangesInput`: `CrossingInput`
/// declares the rule in its attribute, so this call would run it twice.
pub fn crossing_rules(rules: Rules, id: Option<i64>) -> Rules {
  rules.field(
    "slug",
    [Rule::unique_in::<String>("crossings", "slug")
      .ignore(id)
      .message("حقل :attribute مستخدم من قبل.")],
  )
}

/// Creating an assembly member: `CivicRules::houseMember()`.
///
/// PORT NOTE: `->ignore($id)` with the default `$id` null ignores no row, so this struct declares `unique` in the
/// attribute and has no hook. Its rules never go through `house_member_rules`.
#[laravel::input]
#[validate(anyone)]
pub struct HouseMemberInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub governorate_ar: Option<String>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub district: Option<String>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub town: Option<String>,
  #[validate(
    Rule::one_of(MEMBER_GENDERS.iter().copied()).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub gender: Option<String>,
  #[validate(
    between(1900, 2025).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub birth_year: Option<i64>,
  #[validate(
    between(18, 120).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub age: Option<i64>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub selection_method: Option<String>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Option<String>,
  #[validate(
    Rule::one_of(MEMBER_STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<String>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    unique("house_members_2026", "member_number").message("حقل :attribute مستخدم من قبل."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub member_number: Option<String>,
  #[validate(max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub management_position: Option<String>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub facebook_url: Option<String>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub twitter_url: Option<String>,
}

/// Editing member `$id` (every field optional, its own member number allowed):
/// `CivicRules::houseMember($id, isUpdate: true)`.
///
/// PORT NOTE: `fills = HouseMember2026`, because `CivicEditor::updateMember` fills the model with this array. Every
/// field is in the model's `$fillable`. PHP upper-cases a present, non-null `gender` before the fill (`MEMBER_GENDERS`
/// allows `m` and `f`), so the caller does the same before `update!(member { ..validated })`:
/// `if let Sometimes::Present(Some(gender)) = &mut validated.gender { *gender = gender.to_ascii_uppercase(); }`
/// (PHP 8 `strtoupper` changes ASCII letters only).
#[laravel::input(fills = HouseMember2026)]
pub struct HouseMemberIsUpdateInput {
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub governorate_ar: Sometimes<Option<String>>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub district: Sometimes<Option<String>>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub town: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(MEMBER_GENDERS.iter().copied()).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub gender: Sometimes<Option<String>>,
  #[validate(
    between(1900, 2025).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub birth_year: Sometimes<Option<i64>>,
  #[validate(
    between(18, 120).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub age: Sometimes<Option<i64>>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub selection_method: Sometimes<Option<String>>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(MEMBER_STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<String>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub member_number: Sometimes<Option<String>>,
  #[validate(max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub management_position: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub facebook_url: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub twitter_url: Sometimes<Option<String>>,
}

impl ValidatesRequest for HouseMemberIsUpdateInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    Ok(house_member_rules(rules, request.route_as::<Option<i64>>("id")?))
  }
}

/// The rule of `CivicRules::houseMember($id, ..)` that needs `$id`: the member number is unique, the row of `$id`
/// excepted. `None` ignores no row. Only for `HouseMemberIsUpdateInput` and `HouseMemberChangesInput`:
/// `HouseMemberInput` declares the rule in its attribute, so this call would run it twice.
pub fn house_member_rules(rules: Rules, id: Option<i64>) -> Rules {
  rules.field(
    "member_number",
    [Rule::unique_in::<String>("house_members_2026", "member_number")
      .ignore(id)
      .message("حقل :attribute مستخدم من قبل.")],
  )
}

/// Creating a site: `CivicRules::site()`.
///
/// PORT NOTE: `->ignore($id)` with the default `$id` null ignores no row, so this struct declares `unique` in the
/// attribute and has no hook. Its rules never go through `site_rules`.
#[laravel::input]
#[validate(anyone)]
pub struct SiteInput {
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    unique("syrian_sites", "slug").message("حقل :attribute مستخدم من قبل."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Option<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: String,
  #[validate(
    max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description: Option<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    label = "الرابط",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub url: String,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Option<String>,
  #[validate(
    max_items(30).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."))
      .label("الوسم")
      .invalid("حقل :attribute يجب أن يكون نصاً."),
    label = "الوسوم",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub tags: Option<Vec<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon_url: Option<String>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Sometimes<i64>,
}

/// Editing site `$id` (every field optional, its own slug allowed): `CivicRules::site($id, isUpdate: true)`.
///
/// TODO(port): `CivicEditor::updateSite` passes this whole array to `$site->fill()`. Add `fills = SyrianSite` when
/// `src/models/syrian_site.rs` exists and its column types match (`tags` is a JSON column).
#[laravel::input]
pub struct SiteIsUpdateInput {
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Sometimes<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: Sometimes<String>,
  #[validate(
    max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    label = "الرابط",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub url: Sometimes<String>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Sometimes<Option<String>>,
  #[validate(
    max_items(30).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."))
      .label("الوسم")
      .invalid("حقل :attribute يجب أن يكون نصاً."),
    label = "الوسوم",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub tags: Sometimes<Option<Vec<String>>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon_url: Sometimes<Option<String>>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Sometimes<i64>,
}

impl ValidatesRequest for SiteIsUpdateInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    Ok(site_rules(rules, request.route_as::<Option<i64>>("id")?))
  }
}

/// The rule of `CivicRules::site($id, ..)` that needs `$id`: the slug is unique among the sites, the row of `$id`
/// excepted. `None` ignores no row. Only for `SiteIsUpdateInput` and `SiteChangesInput`: `SiteInput` declares the rule
/// in its attribute, so this call would run it twice.
pub fn site_rules(rules: Rules, id: Option<i64>) -> Rules {
  rules.field(
    "slug",
    [Rule::unique_in::<String>("syrian_sites", "slug")
      .ignore(id)
      .message("حقل :attribute مستخدم من قبل.")],
  )
}

/// Naming one crossing, site or member by its numeric id.
#[laravel::input]
#[validate(anyone)]
pub struct RecordIdInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub id: i64,
}

/// An agent's edit of crossing `$id`: the id, and only the fields to change.
///
/// PORT NOTE: PHP merges `recordId()` and `crossing(numericId($id), isUpdate: true)`. The fields of `RecordIdInput` and
/// `CrossingIsUpdateInput` repeat here in that order. The rule that needs `$id` is `crossing_changes_rules`.
#[laravel::input]
#[validate(anyone)]
pub struct CrossingChangesInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub id: i64,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Sometimes<String>,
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
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub country: Sometimes<Option<String>>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(CROSSING_TYPES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: Sometimes<String>,
  #[validate(
    Rule::one_of(CROSSING_STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<String>,
  #[validate(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub hours_ar: Sometimes<Option<String>>,
  #[validate(max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub notes_ar: Sometimes<Option<String>>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub phone: Sometimes<Option<String>>,
  #[validate(
    between(-90, 90).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط العرض",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub lat: Sometimes<Option<f64>>,
  #[validate(
    between(-180, 180).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط الطول",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub lng: Sometimes<Option<f64>>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Sometimes<i64>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  #[validate(min_items(0).message("حقل :attribute يجب أن يكون مصفوفة."), invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub meta: Sometimes<Option<Value>>,
}

/// The rule of `CivicRules::crossingChanges($id)` that needs `$id`, the raw `id` argument of the tool call.
pub fn crossing_changes_rules(rules: Rules, id: Option<&Value>) -> Rules {
  crossing_rules(rules, numeric_id(id))
}

/// Filtering the admin crossing list.
#[laravel::input]
#[validate(anyone)]
pub struct CrossingFiltersInput {
  #[validate(
    Rule::one_of(CROSSING_TYPES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(CROSSING_STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<Option<String>>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Sometimes<Option<String>>,
}

/// Searching the public crossing dataset.
#[laravel::input]
#[validate(anyone)]
pub struct PublicCrossingFiltersInput {
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Sometimes<Option<String>>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub country: Sometimes<Option<String>>,
  #[validate(max_length(32).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub direction: Sometimes<Option<String>>,
}

/// Filtering the public crossings API. Every filter is a plain text: an
/// unknown value matches nothing, an array or an oversized one is refused.
#[laravel::query]
pub struct PublicCrossingIndexInput {
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: Option<String>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub country: Option<String>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: Option<String>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Option<String>,
  #[validate(max_length(32).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub direction: Option<String>,
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
}

/// Filtering the public sites API.
#[laravel::query]
pub struct PublicSiteIndexInput {
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Option<String>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub tag: Option<String>,
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
}

/// Filtering the public House members API.
#[laravel::query]
pub struct PublicHouseIndexInput {
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: Option<String>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Option<String>,
  #[validate(max_length(16).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub gender: Option<String>,
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
}

/// An agent's edit of member `$id`: the id, and only the fields to change.
///
/// PORT NOTE: PHP merges `recordId()` and `houseMember(numericId($id), isUpdate: true)`. The fields of `RecordIdInput`
/// and `HouseMemberIsUpdateInput` repeat here in that order. The rule that needs `$id` is
/// `house_member_changes_rules`.
#[laravel::input]
#[validate(anyone)]
pub struct HouseMemberChangesInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub id: i64,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub governorate_ar: Sometimes<Option<String>>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub district: Sometimes<Option<String>>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub town: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(MEMBER_GENDERS.iter().copied()).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub gender: Sometimes<Option<String>>,
  #[validate(
    between(1900, 2025).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub birth_year: Sometimes<Option<i64>>,
  #[validate(
    between(18, 120).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub age: Sometimes<Option<i64>>,
  #[validate(max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub selection_method: Sometimes<Option<String>>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(MEMBER_STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<String>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub member_number: Sometimes<Option<String>>,
  #[validate(max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub management_position: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub facebook_url: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub twitter_url: Sometimes<Option<String>>,
}

/// The rule of `CivicRules::houseMemberChanges($id)` that needs `$id`, the raw `id` argument of the tool call.
pub fn house_member_changes_rules(rules: Rules, id: Option<&Value>) -> Rules {
  house_member_rules(rules, numeric_id(id))
}

/// Filtering the admin member list.
#[laravel::input]
#[validate(anyone)]
pub struct HouseMemberFiltersInput {
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(MEMBER_STATUSES.iter().copied()).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(MEMBER_GENDERS.iter().copied()).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub gender: Sometimes<Option<String>>,
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Sometimes<Option<String>>,
}

/// An agent's edit of site `$id`: the id, and only the fields to change.
///
/// PORT NOTE: PHP merges `recordId()` and `site(numericId($id), isUpdate: true)`. The fields of `RecordIdInput` and
/// `SiteIsUpdateInput` repeat here in that order. The rule that needs `$id` is `site_changes_rules`.
#[laravel::input]
#[validate(anyone)]
pub struct SiteChangesInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub id: i64,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Sometimes<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: Sometimes<String>,
  #[validate(
    max_length(5000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    label = "الرابط",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub url: Sometimes<String>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Sometimes<Option<String>>,
  #[validate(
    max_items(30).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."))
      .label("الوسم")
      .invalid("حقل :attribute يجب أن يكون نصاً."),
    label = "الوسوم",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub tags: Sometimes<Option<Vec<String>>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon_url: Sometimes<Option<String>>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Sometimes<i64>,
}

/// The rule of `CivicRules::siteChanges($id)` that needs `$id`, the raw `id` argument of the tool call.
pub fn site_changes_rules(rules: Rules, id: Option<&Value>) -> Rules {
  site_rules(rules, numeric_id(id))
}

/// Filtering the admin site list.
#[laravel::input]
#[validate(anyone)]
pub struct SiteFiltersInput {
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Sometimes<Option<String>>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Sometimes<Option<String>>,
}

/// The id a uniqueness rule may ignore: only a real integer id, so a
/// malformed one fails its own rule instead of reaching the query.
///
/// PORT NOTE: `filter_var($id, FILTER_VALIDATE_INT)` reads a scalar as its PHP text and an array as no integer, which
/// is `php::value_to_string` and then `php::filter_int`. A missing argument is PHP `null`.
fn numeric_id(id: Option<&Value>) -> Option<i64> {
  id.and_then(|id| php::filter_int(&php::value_to_string(id)))
}

// PORT STATUS
//   source:     app/Services/Civic/CivicRules.php (274 lines)
//   confidence: medium
//   todos:      2
//   notes:      each rule method is a <Method>Input struct; $isUpdate splits crossing/houseMember/site into <M>Input (unique in the attribute, no hook) and <M>IsUpdateInput (unique via crossing_rules/house_member_rules/site_rules in a ValidatesRequest hook on route {id}); the *_rules functions serve the IsUpdate and Changes structs only, never the create structs, which carry the rule already; the *Changes structs repeat recordId plus the update fields, and an MCP tool passes *_changes_rules(T::declared_rules(), args.get("id")) to validated_with of mcp.md A.5 (not written yet); the 3 update handlers call request.validate() after the find; the member update caller upper-cases gender before update!(member { ..validated }); the 3 public GET filters are #[laravel::query] for strict_query; f64 lat/lng take numeric text as PHP numeric does (http/validation/typed.rs:556); forms taken from the 0.1.3 source and not from verified.md: Rule::unique_in::<String>(..).ignore(Option<i64>).message(..) in a hook (laravel/validation/database.rs:142, 217), request.route_as::<Option<i64>>("id") (http/routing/request.rs:89), min_items(0) on Option<Value> and Sometimes<Option<Value>> (http/validation/collections.rs:9), starts_with(..) and between(..) as rules (http/validation/rules.rs:378, 458), Rule::one_of(CONST.iter().copied()) (DECISIONS.md), each(..).label(..).invalid(..), Option<Vec<String>> and Sometimes<Option<Vec<String>>>, Option<f64> and Sometimes<Option<f64>> fields, invalid = ".." on a #[laravel::query] field, fills = HouseMember2026 next to a hand-written impl ValidatesRequest (fills only adds a Fill derive: laravel-rust-http-macros-0.1.3/src/input.rs:51)
//   review:     6 fixed, 5 rejected
