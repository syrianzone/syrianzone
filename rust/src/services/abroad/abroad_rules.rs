//! Validation for the Syrians-abroad directory. The allowed kinds, topics and
//! languages are the keys of resources/data/abroad-vocabulary.json.
//!
//! PORT NOTE: each rule method is an input struct named `<Method>Input` (`validation.md` section 2), with the PHP
//! rules and the Arabic messages of `lang/ar/validation.php` on its fields. `publicResourceIndex` is validated on a
//! GET, so its struct is a `#[laravel::query]` for `strict_query`. The MCP tools validate the same structs with
//! `T::declared_rules().validate(&args)` and then `serde_json::from_value` (DECISIONS.md, Validation). `mcp.md` A.5
//! plans that as `validated::<T>(&args)` in `crate::mcp::tools::concerns::validates_tool_input`, which is not
//! written yet.
//!
//! PORT NOTE: `Rule::in(self::kinds())` is `Rule::one_of(or_report(kinds()))`: a rule expression is sync and
//! cannot use `?`. `or_report` says what changes when the vocabulary file does not load.
//!
//! PORT NOTE: `languages`, `topics` and `channels` are `Vec`s. PHP `x.*` rules also take a keyed map, which
//! `AbroadService` flattens (`array_values`, `normalizeChannels`), where a `Vec` answers 422. Every client sends a
//! list: the admin form (`Pages/Admin/Abroad/_components/ResourceDialog.tsx`: `string[]` and `channels.map(..)`), the
//! MCP schema (`AbroadTool.php`: `$schema->array()`) and the Pest payloads (`AbroadAdminTest.php`).

use laravel::validation::{Rule, Sometimes};
use serde_json::Value;

use crate::support::facts;
use crate::support::php;

pub fn kinds() -> laravel::Result<Vec<String>> {
  keys("kinds")
}

pub fn topics() -> laravel::Result<Vec<String>> {
  keys("topics")
}

pub fn languages() -> laravel::Result<Vec<String>> {
  keys("languages")
}

pub fn channels() -> laravel::Result<Vec<String>> {
  Ok(
    items(&facts::json("abroad-vocabulary")?["channels"])
      .into_iter()
      .map(php::value_to_string)
      .collect(),
  )
}

pub fn verified_via() -> laravel::Result<Vec<String>> {
  keys("verified_via")
}

/// Query of GET /api/v1/abroad/resources.
#[laravel::query]
pub struct PublicResourceIndexInput {
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub country: Option<String>,
  #[validate(
    Rule::one_of(or_report(kinds())).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub kind: Option<String>,
  #[validate(
    Rule::one_of(or_report(topics())).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub topic: Option<String>,
  #[validate(
    Rule::one_of(or_report(languages())).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub language: Option<String>,
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
}

/// Filters for the admin MCP listing tool.
#[laravel::input]
#[validate(anyone)]
pub struct AdminFiltersInput {
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub country: Option<String>,
  #[validate(
    Rule::one_of(or_report(kinds())).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub kind: Option<String>,
  #[validate(
    one_of("ok", "blocked", "broken", "unreachable", "unchecked").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub link_status: Option<String>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Option<bool>,
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
}

/// Creating a host country in the Syrians-abroad directory.
#[laravel::input]
#[validate(anyone)]
pub struct StoreCountryInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(2).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9]+(?:-[a-z0-9]+)*\n?\z").message("صيغة حقل :attribute غير صالحة."),
    not_one_of("global").message("حقل :attribute المختار غير صالح."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: String,
  // PORT NOTE: `size:2` is `min_length(2)` and `max_length(2)`, both with the `size.string` message.
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(2).message("حقل :attribute يجب أن يكون طوله 2 حرفاً."),
    max_length(2).message("حقل :attribute يجب أن يكون طوله 2 حرفاً."),
    regex(r"\A[A-Za-z]{2}\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub iso2: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(2).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(2).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: String,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(100000).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Option<i64>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// Creating a resource in the Syrians-abroad directory.
#[laravel::input]
#[validate(anyone)]
pub struct StoreResourceInput {
  #[validate(
    max_length(96).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9]+(?:-[a-z0-9]+)*\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Option<String>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub country: Option<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(or_report(kinds())).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub kind: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(2).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  #[validate(max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub name_original: Option<String>,
  #[validate(max_length(8).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub name_original_lang: Option<String>,
  #[validate(max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub publisher: Option<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الرابط",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub url: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    each(
      required.message("حقل :attribute مطلوب."),
      Rule::one_of(or_report(languages())).message("حقل :attribute المختار غير صالح.")
    )
    .invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub languages: Vec<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    each(
      required.message("حقل :attribute مطلوب."),
      Rule::one_of(or_report(topics())).message("حقل :attribute المختار غير صالح.")
    )
    .invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub topics: Vec<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(10).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(1000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description_ar: String,
  #[validate(
    max_items(10).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub channels: Option<Vec<StoreResourceInputChannelsItem>>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A/[a-zA-Z0-9/_-]*\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub internal_path: Option<String>,
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub sensitive: Sometimes<bool>,
  #[validate(
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "رابط المصدر",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub source_url: Option<String>,
  #[validate(
    date_format("%Y-%m-%d").message("حقل :attribute يجب أن يطابق الصيغة Y-m-d."),
    invalid = "حقل :attribute يجب أن يطابق الصيغة Y-m-d."
  )]
  pub verified_at: Option<String>,
  #[validate(
    Rule::one_of(or_report(verified_via())).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub verified_via: Option<String>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(100000).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Option<i64>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// `channels.*` of `storeResource`.
#[laravel::input]
pub struct StoreResourceInputChannelsItem {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(or_report(channels())).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub platform: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub url: String,
}

/// Updating an existing resource.
#[laravel::input]
#[validate(anyone)]
pub struct UpdateResourceInput {
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub country: Sometimes<Option<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(or_report(kinds())).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub kind: Sometimes<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(2).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  #[validate(max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub name_original: Sometimes<Option<String>>,
  #[validate(max_length(8).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub name_original_lang: Sometimes<Option<String>>,
  #[validate(max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub publisher: Sometimes<Option<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الرابط",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub url: Sometimes<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    each(
      required.message("حقل :attribute مطلوب."),
      Rule::one_of(or_report(languages())).message("حقل :attribute المختار غير صالح.")
    )
    .invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub languages: Sometimes<Vec<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    each(
      required.message("حقل :attribute مطلوب."),
      Rule::one_of(or_report(topics())).message("حقل :attribute المختار غير صالح.")
    )
    .invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub topics: Sometimes<Vec<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(10).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(1000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description_ar: Sometimes<String>,
  #[validate(
    max_items(10).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub channels: Sometimes<Option<Vec<UpdateResourceInputChannelsItem>>>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A/[a-zA-Z0-9/_-]*\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub internal_path: Sometimes<Option<String>>,
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub sensitive: Sometimes<bool>,
  #[validate(
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "رابط المصدر",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub source_url: Sometimes<Option<String>>,
  #[validate(
    date_format("%Y-%m-%d").message("حقل :attribute يجب أن يطابق الصيغة Y-m-d."),
    invalid = "حقل :attribute يجب أن يطابق الصيغة Y-m-d."
  )]
  pub verified_at: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(or_report(verified_via())).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub verified_via: Sometimes<Option<String>>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(100000).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Sometimes<i64>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// `channels.*` of `updateResource`.
#[laravel::input]
pub struct UpdateResourceInputChannelsItem {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(or_report(channels())).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub platform: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub url: String,
}

/// Toggling visibility of an existing resource.
#[laravel::input]
#[validate(anyone)]
pub struct ToggleResourceInput {
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// MCP toggle requires explicit slug and target visibility.
#[laravel::input]
#[validate(anyone)]
pub struct McpToggleResourceInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(96).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    label = "حالة التفعيل",
    invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً."
  )]
  pub is_active: bool,
}

/// MCP update requires the target slug plus any editable fields.
///
/// PORT NOTE: PHP spreads `updateResource()` after `slug`. A struct cannot flatten another under the derive, so the
/// fields of `UpdateResourceInput` repeat here, in the same order.
#[laravel::input]
#[validate(anyone)]
pub struct McpUpdateResourceInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(96).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: String,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A[a-z0-9-]+\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub country: Sometimes<Option<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(or_report(kinds())).message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub kind: Sometimes<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(2).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  #[validate(max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub name_original: Sometimes<Option<String>>,
  #[validate(max_length(8).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub name_original_lang: Sometimes<Option<String>>,
  #[validate(max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub publisher: Sometimes<Option<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الرابط",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub url: Sometimes<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    each(
      required.message("حقل :attribute مطلوب."),
      Rule::one_of(or_report(languages())).message("حقل :attribute المختار غير صالح.")
    )
    .invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub languages: Sometimes<Vec<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    each(
      required.message("حقل :attribute مطلوب."),
      Rule::one_of(or_report(topics())).message("حقل :attribute المختار غير صالح.")
    )
    .invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub topics: Sometimes<Vec<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(10).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(1000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description_ar: Sometimes<String>,
  #[validate(
    max_items(10).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub channels: Sometimes<Option<Vec<McpUpdateResourceInputChannelsItem>>>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A/[a-zA-Z0-9/_-]*\n?\z").message("صيغة حقل :attribute غير صالحة."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub internal_path: Sometimes<Option<String>>,
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub sensitive: Sometimes<bool>,
  #[validate(
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "رابط المصدر",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub source_url: Sometimes<Option<String>>,
  #[validate(
    date_format("%Y-%m-%d").message("حقل :attribute يجب أن يطابق الصيغة Y-m-d."),
    invalid = "حقل :attribute يجب أن يطابق الصيغة Y-m-d."
  )]
  pub verified_at: Sometimes<Option<String>>,
  #[validate(
    Rule::one_of(or_report(verified_via())).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub verified_via: Sometimes<Option<String>>,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(100000).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub sort_order: Sometimes<i64>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// `channels.*` of `mcpUpdateResource`.
#[laravel::input]
pub struct McpUpdateResourceInputChannelsItem {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(or_report(channels())).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub platform: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    url("http", "https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub url: String,
}

fn keys(list: &str) -> laravel::Result<Vec<String>> {
  Ok(
    items(&facts::json("abroad-vocabulary")?[list])
      .into_iter()
      .map(|item| php::value_to_string(&item["key"]))
      .collect(),
  )
}

// ***** PHP array idioms over a decoded file (no PHP source) *****

/// What `array_map` visits in `$file[$list] ?? []`: the items of a list, or the values of a map. A missing key or a
/// `null` is no item.
///
/// PORT NOTE: a scalar there, and an item that is not an array (`fn (array $item)`), were a `TypeError` in PHP. Here
/// they give no item and an empty key. The file is checked in, so neither happens.
fn items(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(list) => list.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

// ***** a vocabulary list inside a rule expression (no PHP source) *****

/// The list for `Rule::one_of(..)`, or an empty list when the vocabulary file does not load.
///
/// TODO(port): PHP built every `Rule::in(self::kinds())` while it built the rule array, so a missing or malformed
/// `abroad-vocabulary.json` was a 500 on every request that used the rules, also one that sends none of these fields
/// (`GET /api/v1/abroad/resources` with no query). A rule expression cannot return the error, so it is reported here
/// and the list is empty: a request without the field passes, and one with it fails `one_of` with a 422. Only
/// validation calls `declared_rules()` (http/validation/request.rs:88, http/validation/mod.rs:355), so this runs inside
/// the application, as `facts::json` needs. Moving the checks to a `rules` hook would restore the 500, except for
/// `PublicResourceIndexInput`: `strict_query` runs no hook.
fn or_report(list: laravel::Result<Vec<String>>) -> Vec<String> {
  list.unwrap_or_else(|error| {
    laravel::report(error);
    Vec::new()
  })
}

// PORT STATUS
//   source:     app/Services/Abroad/AbroadRules.php (206 lines)
//   confidence: medium
//   todos:      1
//   notes:      each rule method is a <Method>Input struct (PublicResourceIndexInput is #[laravel::query] for strict_query); the vocabulary lists are Rule::one_of(or_report(kinds())), which reports a facts error and validates against an empty list (TODO on or_report); kinds/topics/languages/channels/verified_via return laravel::Result<Vec<String>> and need the application (facts::json reads config); forms taken from the 0.1.3 source and not from verified.md: Rule::one_of(Vec<String>) from a runtime reader (http/validation/rules.rs:308), not_one_of("global") (rules.rs:313), url("http", "https"), each(required, Rule::one_of(..)).invalid(..), Option<Vec<Item>> and Sometimes<Option<Vec<Item>>> lists of nested structs, a Rule:: expression and invalid = ".." on a #[laravel::query] field, laravel::report (core/error.rs:926)
//   review:     4 fixed, 1 rejected
