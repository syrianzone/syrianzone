//! Validation rules for the government apps admin: creating, editing and
//! reordering apps.
//!
//! PORT NOTE: each PHP method returns a rule array. The port declares the same rules on an input struct named
//! `<Method>Input`, with the Arabic texts of `lang/ar/validation.php` as literals (validation.md sections 2 and 6).
//! `publicIndex` is validated on a GET (`GovAppsApiController::index`), so its struct is a `#[laravel::query]` for
//! `strict_query`. The MCP tools validate `ReorderInput`, `NewAppInput`, `ChangesInput`, `AppInput`,
//! `VisibilityInput` and `FiltersInput` with `T::declared_rules().validate(&args)` and then `serde_json::from_value`
//! (DECISIONS.md, Validation).
//!
//! PORT NOTE: a field that PHP leaves out of `$validated` when the request does not send it (`nullable` alone,
//! `boolean` alone, `sometimes`) is `Sometimes<T>`: the callers pass the validated array whole to `GovAppService`,
//! which asks `array_key_exists` for each guide field.
//!
//! PORT NOTE: the keys of `notice` are `Sometimes<Option<String>>` too. PHP `validated()` leaves the key `notice`
//! out when the value is an array and the request sent none of the four child keys (`Validator.php:661`), so
//! `notice: {}` keeps the stored notice in `GovAppService::update`. The service treats a notice whose four fields are
//! all `Missing` as an absent `notice` key. `notice: []` is that same empty array in PHP. It is a 422 here with the
//! `array` text: a struct field refuses a JSON list, and no test sends one.
//!
//! PORT NOTE: `features` and `requirements` are lists. PHP `x.*` rules take a list and a map. The dashboard sends
//! `features[0]`, `requirements[0]` and `faqs[0][q]` (`Pages/Admin/GovApps/_components/AppDialog.tsx`). A keyed
//! `features` answers 422 here.
//!
//! PORT NOTE: `links` is a `serde_json::Value`, not a typed map. A list must reach the service, which refuses it with
//! `links_not_keyed` and clears the links for `[]`: `tests/Feature/Agent/DirectoryToolsTest.php:243` asserts that
//! text from `create-gov-app`, and `tests/Feature/DirectoryRuleCapsTest.php:44` passes a list of 20 through the
//! `links` rule. A typed map would refuse the list in validation. The `links.*` rules are the custom rule
//! [`LinksItems`], as `socials` in sy_official_rules.rs.
//!
//! PORT NOTE: `faqs.*.q` and `faqs.*.a` have `required_with:faqs`. A row exists only when `faqs` does, so the rule
//! is `required` with the `required_with` text, `:values` written as `faqs` (the key has no Arabic name).
//!
//! PORT NOTE: the Rust `date` rule takes ISO dates only, where PHP took any `strtotime` text (DECISIONS.md). This is
//! `verified_at` and `notice.expires_at` of every struct below.
//!
//! PORT NOTE: `icon_file` is `image` without `mimes`. PHP also took AVIF, HEIC and HEIF there, and the `image` rule
//! of Laravel Rust refuses them (support/validation/dimensions.rs).
//!
//! PORT NOTE: `orders.*.id` has `exists` and no `string` rule in PHP, so PHP also took a JSON number there. The key
//! is a string column, so a JSON number is a 422 here with the `exists` text.
//!
//! PORT NOTE: no struct has `fills = Model`. The service takes the array, and its unit chooses how it writes.
//!
//! PORT NOTE: `NewAppInput` shares `StoreInputFaqsItem` and `StoreInputNotice`, and `ChangesInput` shares
//! `UpdateInputFaqsItem` and `UpdateInputNotice`. DECISIONS.md names a nested struct with the whole input name. PHP
//! builds `newApp()` from `store()` and `changes()` from `update()`, with the same nested rules, so there is no
//! `NewAppInputFaqsItem`, `NewAppInputNotice`, `ChangesInputFaqsItem` or `ChangesInputNotice`.
//!
//! TODO(port): not compiled on 0.1.3: `each(..).invalid(..)` on a `Vec<Option<String>>` (a null item must skip the
//! rules, as PHP `nullable` did), `Rule::max_items(..)` and a custom rule on a `Sometimes<Option<serde_json::Value>>`
//! field (validation.md section 3 names `max_items` as the array check of a `Value`), the match on `InputValue`
//! variants in [`LinksItems`], a nested struct inside `Sometimes<Option<..>>` with only `invalid`, and
//! `Sometimes<Option<String>>` fields inside that nested struct. transit_rules.rs has a nested struct in
//! `Sometimes<..>`, sy_official_rules.rs has the `Value` forms with the same flag, and abroad_rules.rs has
//! `Sometimes<bool>` with only `label` and `invalid`.

use laravel::http::UploadedFile;
use laravel::validation::{Field, InputValue, Rule, RuleError, Sometimes, ValidationRule};
use serde_json::Value;

use crate::support::php;
use crate::support::validation::dimensions::Dimensions;

/// A description is a short blurb on a card; the long text is `overview_ar`.
const DESCRIPTION_MAX: usize = 5000;

const LINKS_MAX: usize = 20;

/// The most rows one reorder may name: each costs an `exists` lookup. Far
/// above any list the dashboard sorts in one go.
const ORDERS_MAX: usize = 1000;

// An agent's icon: a remote http(s) URL the service downloads and
// converts, in place of the dashboard's uploaded file.
// PORT NOTE: `ICON_URL` is the rule string of one field, 'sometimes|nullable|url|max:2048'. It has no item: its rules
// are on `icon_url` of `NewAppInput` and `ChangesInput`. PHP `url` takes every registered scheme (`ftp://`), Rust
// takes http and https only (verified.md 10.2).

/// PHP `'links.*' => 'nullable|string|max:2048|starts_with:http://,https://'`, on each value of a list or a map.
///
/// PORT NOTE: PHP keys each error by the item (`links.official`, `links.0`) and reports every failing rule of every
/// item. This rule reports the first failure of the first bad item, under `links`. The texts are the catalogue lines
/// with the label of `links.*` (`الرابط`) and the values written in. No test asserts an item error. A null item and a
/// blank text skip the rules, as PHP skipped them for a value that is not implicit.
struct LinksItems;

impl ValidationRule for LinksItems {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    let items: Vec<&InputValue> = match field.value {
      Some(InputValue::Array(items)) => items.iter().collect(),
      Some(InputValue::Object(items)) => items.values().collect(),
      _ => return Ok(()),
    };

    for item in items {
      match item {
        InputValue::Null => {}
        InputValue::String(url) if php::trim(url).is_empty() => {}
        InputValue::String(url) if url.chars().count() > 2048 => {
          return Err(RuleError::invalid("حقل الرابط يجب ألا يتجاوز 2048 حرفاً."));
        }
        InputValue::String(url) if !url.starts_with("http://") && !url.starts_with("https://") => {
          return Err(RuleError::invalid("حقل الرابط يجب أن يبدأ بأحد التالي: http://, https://."));
        }
        InputValue::String(_) => {}
        _ => return Err(RuleError::invalid("حقل الرابط يجب أن يكون نصاً.")),
      }
    }

    Ok(())
  }
}

/// A new app, with its caller-chosen id.
#[laravel::input]
#[validate(anyone)]
pub struct StoreInput {
  // 'required|string|max:128|unique:gov_apps,id|alpha_dash'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    unique("gov_apps", "id").message("حقل :attribute مستخدم من قبل."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  // 'nullable|string|max:'.self::DESCRIPTION_MAX
  #[validate(
    Rule::max_length(DESCRIPTION_MAX).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description: Sometimes<Option<String>>,
  // 'nullable|string|max:'.self::DESCRIPTION_MAX
  #[validate(
    Rule::max_length(DESCRIPTION_MAX).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description_ar: Sometimes<Option<String>>,
  // 'nullable|string|max:128|exists:official_entities,id'
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    exists("official_entities", "id").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub official_entity_id: Sometimes<Option<String>>,
  // 'nullable|string|max:10000'
  #[validate(
    max_length(10000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub overview_ar: Sometimes<Option<String>>,
  // 'nullable|array|max:20', 'features.*' => 'nullable|string|max:500'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub features: Sometimes<Option<Vec<Option<String>>>>,
  // 'nullable|array|max:20', 'requirements.*' => 'nullable|string|max:500'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub requirements: Sometimes<Option<Vec<Option<String>>>>,
  // 'nullable|array|max:20'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub faqs: Sometimes<Option<Vec<StoreInputFaqsItem>>>,
  // 'sometimes|nullable|array'
  #[validate(invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub notice: Sometimes<Option<StoreInputNotice>>,
  // 'nullable|date'
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub verified_at: Sometimes<Option<String>>,
  // 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800'
  #[validate(
    image.message("حقل :attribute يجب أن يكون صورة."),
    max_kilobytes(5120).message("حقل :attribute يجب ألا يزيد حجمه على :max كيلوبايت."),
    Dimensions::max(4800, 4800),
    label = "ملف الأيقونة",
    invalid = "حقل :attribute يجب أن يكون صورة."
  )]
  pub icon_file: Option<UploadedFile>,
  // 'nullable|array|max:'.self::LINKS_MAX, 'links.*' => 'nullable|string|max:2048|starts_with:http://,https://'
  #[validate(
    Rule::max_items(LINKS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    LinksItems,
    label = "الروابط",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub links: Sometimes<Option<Value>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// One row of `faqs` in [`StoreInput`].
#[laravel::input]
pub struct StoreInputFaqsItem {
  // 'faqs.*.q' => 'required_with:faqs|string|max:500'
  #[validate(
    required.message("حقل :attribute مطلوب عند وجود faqs."),
    max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: String,
  // 'faqs.*.a' => 'required_with:faqs|string|max:2000'
  #[validate(
    required.message("حقل :attribute مطلوب عند وجود faqs."),
    max_length(2000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub a: String,
}

/// `notice` of [`StoreInput`].
#[laravel::input]
pub struct StoreInputNotice {
  // 'notice.tone' => 'nullable|string|in:destructive,warning,info'
  #[validate(
    one_of("destructive", "warning", "info").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub tone: Sometimes<Option<String>>,
  // 'notice.title' => 'nullable|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Sometimes<Option<String>>,
  // 'notice.body' => 'nullable|string|max:2000'
  #[validate(
    max_length(2000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub body: Sometimes<Option<String>>,
  // 'notice.expires_at' => 'nullable|date'
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub expires_at: Sometimes<Option<String>>,
}

/// Editing an app. The guide fields are `sometimes`, so a caller that
/// leaves them out keeps what is stored.
#[laravel::input]
#[validate(anyone)]
pub struct UpdateInput {
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  // 'nullable|string|max:'.self::DESCRIPTION_MAX
  #[validate(
    Rule::max_length(DESCRIPTION_MAX).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description: Sometimes<Option<String>>,
  // 'nullable|string|max:'.self::DESCRIPTION_MAX
  #[validate(
    Rule::max_length(DESCRIPTION_MAX).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description_ar: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:128|exists:official_entities,id'
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    exists("official_entities", "id").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub official_entity_id: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:10000'
  #[validate(
    max_length(10000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub overview_ar: Sometimes<Option<String>>,
  // 'sometimes|nullable|array|max:20', 'features.*' => 'nullable|string|max:500'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub features: Sometimes<Option<Vec<Option<String>>>>,
  // 'sometimes|nullable|array|max:20', 'requirements.*' => 'nullable|string|max:500'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub requirements: Sometimes<Option<Vec<Option<String>>>>,
  // 'sometimes|nullable|array|max:20'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub faqs: Sometimes<Option<Vec<UpdateInputFaqsItem>>>,
  // 'sometimes|nullable|array'
  #[validate(invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub notice: Sometimes<Option<UpdateInputNotice>>,
  // 'sometimes|nullable|date'
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub verified_at: Sometimes<Option<String>>,
  // 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800'
  #[validate(
    image.message("حقل :attribute يجب أن يكون صورة."),
    max_kilobytes(5120).message("حقل :attribute يجب ألا يزيد حجمه على :max كيلوبايت."),
    Dimensions::max(4800, 4800),
    label = "ملف الأيقونة",
    invalid = "حقل :attribute يجب أن يكون صورة."
  )]
  pub icon_file: Option<UploadedFile>,
  // 'nullable|array|max:'.self::LINKS_MAX, 'links.*' => 'nullable|string|max:2048|starts_with:http://,https://'
  #[validate(
    Rule::max_items(LINKS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    LinksItems,
    label = "الروابط",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub links: Sometimes<Option<Value>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// One row of `faqs` in [`UpdateInput`].
#[laravel::input]
pub struct UpdateInputFaqsItem {
  // 'faqs.*.q' => 'required_with:faqs|string|max:500'
  #[validate(
    required.message("حقل :attribute مطلوب عند وجود faqs."),
    max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: String,
  // 'faqs.*.a' => 'required_with:faqs|string|max:2000'
  #[validate(
    required.message("حقل :attribute مطلوب عند وجود faqs."),
    max_length(2000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub a: String,
}

/// `notice` of [`UpdateInput`].
#[laravel::input]
pub struct UpdateInputNotice {
  // 'notice.tone' => 'nullable|string|in:destructive,warning,info'
  #[validate(
    one_of("destructive", "warning", "info").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub tone: Sometimes<Option<String>>,
  // 'notice.title' => 'nullable|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Sometimes<Option<String>>,
  // 'notice.body' => 'nullable|string|max:2000'
  #[validate(
    max_length(2000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub body: Sometimes<Option<String>>,
  // 'notice.expires_at' => 'nullable|date'
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub expires_at: Sometimes<Option<String>>,
}

/// A new order for the apps: each id with its order column.
#[laravel::input]
#[validate(anyone)]
pub struct ReorderInput {
  // 'required|array|max:'.self::ORDERS_MAX
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::max_items(ORDERS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub orders: Vec<ReorderInputOrdersItem>,
}

/// One row of `orders` in [`ReorderInput`].
#[laravel::input]
pub struct ReorderInputOrdersItem {
  // 'orders.*.id' => 'required|exists:gov_apps,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("gov_apps", "id").message("حقل :attribute المختار غير صالح."),
    label = "العنصر",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub id: String,
  // 'orders.*.order_column' => 'required|integer'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub order_column: i64,
}

/// An agent's new app: the dashboard's fields with an icon URL in place of
/// the upload. The id's uniqueness is left to the service, which knows a
/// soft-deleted app still holds its id and says so.
// PORT NOTE: `newApp()` reshapes `store()` at run time: it drops each `unique:` rule and the key `icon_file`, and
// appends `icon_url`. This struct repeats the fields of [`StoreInput`] in that order, and shares its nested structs
// (see the module note: a deliberate difference from the `<Input><Field>Item` name of DECISIONS.md).
#[laravel::input]
#[validate(anyone)]
pub struct NewAppInput {
  // 'required|string|max:128|alpha_dash' (the `unique:` rule is filtered out)
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  // 'nullable|string|max:'.self::DESCRIPTION_MAX
  #[validate(
    Rule::max_length(DESCRIPTION_MAX).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description: Sometimes<Option<String>>,
  // 'nullable|string|max:'.self::DESCRIPTION_MAX
  #[validate(
    Rule::max_length(DESCRIPTION_MAX).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description_ar: Sometimes<Option<String>>,
  // 'nullable|string|max:128|exists:official_entities,id'
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    exists("official_entities", "id").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub official_entity_id: Sometimes<Option<String>>,
  // 'nullable|string|max:10000'
  #[validate(
    max_length(10000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub overview_ar: Sometimes<Option<String>>,
  // 'nullable|array|max:20', 'features.*' => 'nullable|string|max:500'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub features: Sometimes<Option<Vec<Option<String>>>>,
  // 'nullable|array|max:20', 'requirements.*' => 'nullable|string|max:500'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub requirements: Sometimes<Option<Vec<Option<String>>>>,
  // 'nullable|array|max:20'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub faqs: Sometimes<Option<Vec<StoreInputFaqsItem>>>,
  // 'sometimes|nullable|array'
  #[validate(invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub notice: Sometimes<Option<StoreInputNotice>>,
  // 'nullable|date'
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub verified_at: Sometimes<Option<String>>,
  // 'nullable|array|max:'.self::LINKS_MAX, 'links.*' => 'nullable|string|max:2048|starts_with:http://,https://'
  #[validate(
    Rule::max_items(LINKS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    LinksItems,
    label = "الروابط",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub links: Sometimes<Option<Value>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  // ICON_URL: 'sometimes|nullable|url|max:2048'
  #[validate(
    url.message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub icon_url: Sometimes<Option<String>>,
}

/// An agent's edit of an app: its id, and only the fields to change.
/// Visibility is toggle-gov-app's, not this edit's.
// PORT NOTE: `changes()` is `id`, then `PartialRules::of(update() without icon_file and is_active)`, then `icon_url`.
// Each top-level field of [`UpdateInput`] is `Sometimes` and loses `required` (support/validation/partial_rules.rs).
// The nested rules stay, so this struct shares the nested structs of `UpdateInput`.
#[laravel::input]
#[validate(anyone)]
pub struct ChangesInput {
  // 'required|string|max:128'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // PartialRules: 'sometimes|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: Sometimes<String>,
  // PartialRules: 'sometimes|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  // PartialRules: 'sometimes|nullable|string|max:'.self::DESCRIPTION_MAX
  #[validate(
    Rule::max_length(DESCRIPTION_MAX).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description: Sometimes<Option<String>>,
  // PartialRules: 'sometimes|nullable|string|max:'.self::DESCRIPTION_MAX
  #[validate(
    Rule::max_length(DESCRIPTION_MAX).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description_ar: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:128|exists:official_entities,id'
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    exists("official_entities", "id").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub official_entity_id: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:10000'
  #[validate(
    max_length(10000).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub overview_ar: Sometimes<Option<String>>,
  // 'sometimes|nullable|array|max:20', 'features.*' => 'nullable|string|max:500'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub features: Sometimes<Option<Vec<Option<String>>>>,
  // 'sometimes|nullable|array|max:20', 'requirements.*' => 'nullable|string|max:500'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).invalid("حقل :attribute يجب أن يكون نصاً."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub requirements: Sometimes<Option<Vec<Option<String>>>>,
  // 'sometimes|nullable|array|max:20'
  #[validate(
    max_items(20).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub faqs: Sometimes<Option<Vec<UpdateInputFaqsItem>>>,
  // 'sometimes|nullable|array'
  #[validate(invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub notice: Sometimes<Option<UpdateInputNotice>>,
  // 'sometimes|nullable|date'
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub verified_at: Sometimes<Option<String>>,
  // PartialRules: 'sometimes|nullable|array|max:'.self::LINKS_MAX, 'links.*' => 'nullable|string|max:2048|starts_with:http://,https://'
  #[validate(
    Rule::max_items(LINKS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    LinksItems,
    label = "الروابط",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub links: Sometimes<Option<Value>>,
  // ICON_URL: 'sometimes|nullable|url|max:2048'
  #[validate(
    url.message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub icon_url: Sometimes<Option<String>>,
}

/// Naming one app.
#[laravel::input]
#[validate(anyone)]
pub struct AppInput {
  // 'required|string|max:128'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
}

/// Showing or hiding one app.
#[laravel::input]
#[validate(anyone)]
pub struct VisibilityInput {
  // 'required|string|max:128'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // 'required|boolean'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    label = "حالة التفعيل",
    invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً."
  )]
  pub is_active: bool,
}

/// Searching the public HTTP app list.
// PORT NOTE: a GET route validates this one, so it is a query struct, read with `strict_query`. In a query string
// missing, blank and `nullable` are one case: `Option<T>`.
#[laravel::query]
pub struct PublicIndexInput {
  // 'sometimes|nullable|string|max:120'
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
}

/// Filtering the app list.
#[laravel::input]
#[validate(anyone)]
pub struct FiltersInput {
  // 'sometimes|boolean'
  #[validate(label = "العناصر المفعّلة فقط", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub only_active: Sometimes<bool>,
}

// PORT STATUS
//   source:     app/Services/GovApps/GovAppRules.php (187 lines)
//   confidence: medium
//   todos:      1
//   notes:      9 input structs, one for each PHP method, plus StoreInput/UpdateInput FaqsItem and Notice (NewAppInput shares Store's, ChangesInput shares Update's) and ReorderInputOrdersItem; only PublicIndexInput is #[laravel::query] (strict_query); optional keys are Sometimes<T>, so GovAppService and the MCP tools read .present(); links is Sometimes<Option<serde_json::Value>> with Rule::max_items and the private custom rule LinksItems (first failure only, under the key links), so a list reaches filter_link_map, which raises links_not_keyed for a non-empty list and clears the links for []; the four keys of a Notice are Sometimes<Option<String>>, and the service must treat a notice with all four Missing as an absent notice key (PHP validated() drops it); features and requirements are Sometimes<Option<Vec<Option<String>>>>, icon_file is Option<UploadedFile>; the one TODO lists the forms no file compiled yet; the other forms are those of phonebook_rules.rs, civic_rules.rs, abroad_rules.rs and dimensions.rs
//   review:     5 fixed, 0 rejected
