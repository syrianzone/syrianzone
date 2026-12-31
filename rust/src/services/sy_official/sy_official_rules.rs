//! Validation rules for the SyOfficial admin: categories, entities and their
//! order.
//!
//! PORT NOTE: each PHP method returns a rule array. The port declares the same rules on an input struct named
//! `<Method>Input`, with the Arabic texts of `lang/ar/validation.php` as literals (validation.md sections 2 and 6).
//! `publicIndex` is validated on a GET (`Api\SyOfficialApiController::index`), so its struct is a `#[laravel::query]`
//! for `strict_query`. The MCP tools validate `ReorderCategoriesInput`, `NewCategoryInput`, `NewEntityInput`,
//! `CategoryEditInput`, `EntityChangesInput`, `CategoryInput`, `EntityInput`, `CategoryVisibilityInput`,
//! `EntityVisibilityInput`, `EntityFiltersInput`, `EntityOrderInput` and `PublicSearchInput` with
//! `T::declared_rules().validate(&args)` and then `serde_json::from_value` (DECISIONS.md, Validation).
//!
//! PORT NOTE: a field that PHP leaves out of `$validated` when the request does not send it (`nullable` alone,
//! `boolean` alone, `sometimes`) is `Sometimes<T>`: the callers pass the validated array whole to
//! `SyOfficialDirectoryService`, which asks `array_key_exists` for `is_active`, `category_id`, `description` and
//! `description_ar`, and `sy_official_policy::authorize_changes` reads the keys of the change. The service takes a
//! `&Map<String, Value>`, so a caller builds the map from the fields that are not `Missing`.
//!
//! PORT NOTE: `socials` is a `serde_json::Value`, not a typed map. PHP `socials.*` rules take a list and a map, and a
//! list must reach the service, which refuses it with `socials_not_keyed`: `tests/Feature/Agent/DirectoryToolsTest.php:120`
//! asserts that text from `create-syofficial-entity`. A typed map would refuse the list in validation, and a typed
//! list would refuse the map. The `socials.*` rules are the custom rule [`SocialsItems`].
//!
//! PORT NOTE: `image_file` is `image` without `mimes`. PHP also took AVIF, HEIC and HEIF there, and the `image` rule
//! of Laravel Rust refuses them (foundation.md section 8). The service stores JPEG, PNG, WebP and GIF only.
//!
//! PORT NOTE: `category_id` and `orders.*.id` have `exists` and no `string` rule in PHP, so PHP also took a JSON
//! number there. The keys are string columns, so a JSON number is a 422 here with the `exists` text.
//!
//! PORT NOTE: `orders` is a `Vec` in `ReorderCategoriesInput`, `ReorderEntitiesInput` and `EntityOrderInput`. PHP
//! `orders.*` also took a keyed object, which the `Vec` refuses with a 422 and the `array` text. Every caller sends a
//! list: the dashboard (`Components/directory/SortableList.tsx`), the Pest tests and the MCP schema (`$schema->array()`).
//!
//! PORT NOTE: no struct has `fills = Model`. The service takes the array, and its unit chose how it writes.
//!
//! TODO(port): not compiled on 0.1.3: `Rule::max_items(..)` and a custom rule on a `Sometimes<Option<serde_json::Value>>`
//! field (validation.md section 3 names `max_items` as the array check of a `Value`), the match on `InputValue`
//! variants in [`SocialsItems`], and `invalid = ".."` on a `#[laravel::query]` field (search_rules.rs has the same
//! flag). Drop `invalid` from `PublicIndexInput` if the query macro refuses it.

use laravel::http::UploadedFile;
use laravel::validation::{Field, InputValue, Rule, RuleError, Sometimes, ValidationRule};
use serde_json::Value;

use crate::support::php;
use crate::support::validation::dimensions::Dimensions;

/// A description is a short blurb on a tile, not a document.
const DESCRIPTION_MAX: usize = 5000;

/// Above the platform vocabulary (social-platforms.json and its `_secondary` slots).
const SOCIALS_MAX: usize = 40;

/// The most rows one reorder may name: each costs an `exists` lookup. Far
/// above any list the dashboard sorts in one go.
const ORDERS_MAX: usize = 1000;

// An agent's image: a remote http(s) URL the service downloads and
// converts, in place of the dashboard's uploaded file.
// PORT NOTE: `IMAGE_URL` is the rule string of one field, 'sometimes|nullable|url|max:2048'. It has no item: its rules
// are on `image_url` of `NewEntityInput` and `EntityChangesInput`. PHP `url` takes every registered scheme (`ftp://`),
// Rust takes http and https only (verified.md 10.2).

/// PHP `'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://'`, on each value of a list or a map.
///
/// PORT NOTE: PHP keys each error by the item (`socials.facebook`, `socials.0`) and reports every failing rule of
/// every item. This rule reports the first failure of the first bad item, under `socials`. The texts are the
/// catalogue lines with the label of `socials.*` (`الحساب`) and the values written in. No test asserts an item error,
/// and the dashboard (`Admin/SyOfficial/_components/EntityDialog.tsx`) shows no `socials` error at all.
/// A null item and a blank text skip the rules, as PHP skipped them for a value that is not implicit.
struct SocialsItems;

impl ValidationRule for SocialsItems {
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
          return Err(RuleError::invalid("حقل الحساب يجب ألا يتجاوز 2048 حرفاً."));
        }
        InputValue::String(url) if !url.starts_with("http://") && !url.starts_with("https://") => {
          return Err(RuleError::invalid("حقل الحساب يجب أن يبدأ بأحد التالي: http://, https://."));
        }
        InputValue::String(_) => {}
        _ => return Err(RuleError::invalid("حقل الحساب يجب أن يكون نصاً.")),
      }
    }

    Ok(())
  }
}

/// A new category, with its caller-chosen id.
#[laravel::input]
#[validate(anyone)]
pub struct StoreCategoryInput {
  // 'required|string|max:64|unique:official_categories,id|alpha_dash'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    unique("official_categories", "id").message("حقل :attribute مستخدم من قبل."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_ar: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_en: String,
  // 'nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الأيقونة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon: Sometimes<Option<String>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// Editing a category.
#[laravel::input]
#[validate(anyone)]
pub struct UpdateCategoryInput {
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_ar: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_en: String,
  // 'nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الأيقونة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon: Sometimes<Option<String>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// A new entity, with its caller-chosen id.
#[laravel::input]
#[validate(anyone)]
pub struct StoreEntityInput {
  // 'required|string|max:128|unique:official_entities,id|alpha_dash'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    unique("official_entities", "id").message("حقل :attribute مستخدم من قبل."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // 'required|exists:official_categories,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("official_categories", "id").message("حقل :attribute المختار غير صالح."),
    label = "الفئة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub category_id: String,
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
  // 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800', Max 5MB
  #[validate(
    image.message("حقل :attribute يجب أن يكون صورة."),
    max_kilobytes(5120).message("حقل :attribute يجب ألا يزيد حجمه على :max كيلوبايت."),
    Dimensions::max(4800, 4800),
    label = "ملف الصورة",
    invalid = "حقل :attribute يجب أن يكون صورة."
  )]
  pub image_file: Option<UploadedFile>,
  // 'nullable|array|max:'.self::SOCIALS_MAX, 'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://'
  #[validate(
    Rule::max_items(SOCIALS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    SocialsItems,
    label = "الحسابات",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub socials: Sometimes<Option<Value>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// Editing an entity.
#[laravel::input]
#[validate(anyone)]
pub struct UpdateEntityInput {
  // 'required|exists:official_categories,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("official_categories", "id").message("حقل :attribute المختار غير صالح."),
    label = "الفئة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub category_id: String,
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
  // 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800'
  #[validate(
    image.message("حقل :attribute يجب أن يكون صورة."),
    max_kilobytes(5120).message("حقل :attribute يجب ألا يزيد حجمه على :max كيلوبايت."),
    Dimensions::max(4800, 4800),
    label = "ملف الصورة",
    invalid = "حقل :attribute يجب أن يكون صورة."
  )]
  pub image_file: Option<UploadedFile>,
  // 'nullable|array|max:'.self::SOCIALS_MAX, 'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://'
  #[validate(
    Rule::max_items(SOCIALS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    SocialsItems,
    label = "الحسابات",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub socials: Sometimes<Option<Value>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// A new order for the categories.
#[laravel::input]
#[validate(anyone)]
pub struct ReorderCategoriesInput {
  // 'required|array|max:'.self::ORDERS_MAX
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::max_items(ORDERS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub orders: Vec<ReorderCategoriesInputOrdersItem>,
}

/// One row of `orders` in [`ReorderCategoriesInput`].
#[laravel::input]
pub struct ReorderCategoriesInputOrdersItem {
  // 'orders.*.id' => 'required|exists:official_categories,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("official_categories", "id").message("حقل :attribute المختار غير صالح."),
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

/// A new order for the entities.
#[laravel::input]
#[validate(anyone)]
pub struct ReorderEntitiesInput {
  // 'required|array|max:'.self::ORDERS_MAX
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::max_items(ORDERS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub orders: Vec<ReorderEntitiesInputOrdersItem>,
}

/// One row of `orders` in [`ReorderEntitiesInput`].
#[laravel::input]
pub struct ReorderEntitiesInputOrdersItem {
  // 'orders.*.id' => 'required|exists:official_entities,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("official_entities", "id").message("حقل :attribute المختار غير صالح."),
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

/// An agent's new category. The id's uniqueness is left to the service,
/// which refuses a taken id with guidance instead of a bare rule message.
// PORT NOTE: `newCategory()` is `withoutUnique(storeCategory())`: the fields of [`StoreCategoryInput`] in that order,
// without the `unique:` rule of `id`.
#[laravel::input]
#[validate(anyone)]
pub struct NewCategoryInput {
  // 'required|string|max:64|alpha_dash' (the `unique:` rule is filtered out)
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_ar: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_en: String,
  // 'nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الأيقونة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon: Sometimes<Option<String>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// An agent's new entity: the dashboard's fields with an image URL in
/// place of the upload. The id's uniqueness is left to the service.
// PORT NOTE: `newEntity()` reshapes `storeEntity()` at run time: it drops the `unique:` rule of `id` and the key
// `image_file`, and appends `image_url`. This struct repeats the fields of [`StoreEntityInput`] in that order.
#[laravel::input]
#[validate(anyone)]
pub struct NewEntityInput {
  // 'required|string|max:128|alpha_dash' (the `unique:` rule is filtered out)
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // 'required|exists:official_categories,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("official_categories", "id").message("حقل :attribute المختار غير صالح."),
    label = "الفئة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub category_id: String,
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
  // 'nullable|array|max:'.self::SOCIALS_MAX, 'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://'
  #[validate(
    Rule::max_items(SOCIALS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    SocialsItems,
    label = "الحسابات",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub socials: Sometimes<Option<Value>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
  // IMAGE_URL: 'sometimes|nullable|url|max:2048'
  #[validate(
    url.message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "رابط الصورة",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub image_url: Sometimes<Option<String>>,
}

/// An agent's edit of a category: its id and both labels. Visibility is
/// toggle-syofficial-category's, not this edit's.
// PORT NOTE: `categoryEdit()` is `id`, then `updateCategory()` without `is_active`. The labels stay required: PHP does
// not pass this one through `PartialRules`.
#[laravel::input]
#[validate(anyone)]
pub struct CategoryEditInput {
  // 'required|string|max:64'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_ar: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_en: String,
  // 'nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الأيقونة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon: Sometimes<Option<String>>,
}

/// An agent's edit of an entity: its id, and only the fields to change.
/// Visibility is toggle-syofficial-entity's, not this edit's.
// PORT NOTE: `entityChanges()` is `id`, then `PartialRules::of(updateEntity() without image_file and is_active)`, then
// `image_url`. Each top-level field of [`UpdateEntityInput`] is `Sometimes` and loses `required`
// (support/validation/partial_rules.rs). `socials.*` has a dot, so `PartialRules` keeps it: it is [`SocialsItems`].
#[laravel::input]
#[validate(anyone)]
pub struct EntityChangesInput {
  // 'required|string|max:128'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // PartialRules: 'sometimes|exists:official_categories,id'
  #[validate(
    exists("official_categories", "id").message("حقل :attribute المختار غير صالح."),
    label = "الفئة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub category_id: Sometimes<String>,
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
  // PartialRules: 'sometimes|nullable|array|max:'.self::SOCIALS_MAX, 'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://'
  #[validate(
    Rule::max_items(SOCIALS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    SocialsItems,
    label = "الحسابات",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub socials: Sometimes<Option<Value>>,
  // IMAGE_URL: 'sometimes|nullable|url|max:2048'
  #[validate(
    url.message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "رابط الصورة",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub image_url: Sometimes<Option<String>>,
}

/// Naming one category.
#[laravel::input]
#[validate(anyone)]
pub struct CategoryInput {
  // 'required|string|max:64'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
}

/// Naming one entity.
#[laravel::input]
#[validate(anyone)]
pub struct EntityInput {
  // 'required|string|max:128'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
}

/// Showing or hiding one category.
#[laravel::input]
#[validate(anyone)]
pub struct CategoryVisibilityInput {
  // 'required|string|max:64'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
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

/// Showing or hiding one entity.
#[laravel::input]
#[validate(anyone)]
pub struct EntityVisibilityInput {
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

/// Filtering the entity list.
#[laravel::input]
#[validate(anyone)]
pub struct EntityFiltersInput {
  // 'sometimes|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الفئة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category_id: Sometimes<String>,
  // 'sometimes|boolean'
  #[validate(label = "العناصر المفعّلة فقط", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub only_active: Sometimes<bool>,
}

/// An agent's reorder of entities, optionally held to one category.
// PORT NOTE: `entityOrder()` is `[...reorderEntities(), 'category_id' => ..]`: the field of [`ReorderEntitiesInput`],
// then `category_id`. The item repeats [`ReorderEntitiesInputOrdersItem`] under its own name (DECISIONS.md, Structure).
#[laravel::input]
#[validate(anyone)]
pub struct EntityOrderInput {
  // 'required|array|max:'.self::ORDERS_MAX
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::max_items(ORDERS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub orders: Vec<EntityOrderInputOrdersItem>,
  // 'sometimes|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الفئة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category_id: Sometimes<String>,
}

/// One row of `orders` in [`EntityOrderInput`].
#[laravel::input]
pub struct EntityOrderInputOrdersItem {
  // 'orders.*.id' => 'required|exists:official_entities,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("official_entities", "id").message("حقل :attribute المختار غير صالح."),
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

// The rules without any `unique:` check.
// PORT NOTE: `withoutUnique()` rewrites a rule array at run time. It has no item: `NewCategoryInput` and
// `NewEntityInput` declare its result.

/// Filtering the public HTTP list: only what that endpoint reads.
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
  // 'sometimes|nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الفئة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category_id: Option<String>,
}

/// Searching the public official accounts: a text, a category, and how
/// many entities to return.
#[laravel::input]
#[validate(anyone)]
pub struct PublicSearchInput {
  // 'sometimes|nullable|string|max:120'
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الفئة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category_id: Sometimes<Option<String>>,
  // 'sometimes|integer|min:1|max:200'
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(200).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الحد",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub limit: Sometimes<i64>,
}

// PORT STATUS
//   source:     app/Services/SyOfficial/SyOfficialRules.php (287 lines)
//   confidence: medium
//   todos:      1
//   notes:      18 input structs, one for each PHP method but withoutUnique, plus the item structs ReorderCategoriesInputOrdersItem, ReorderEntitiesInputOrdersItem and EntityOrderInputOrdersItem (same fields as the second); orders is a Vec, so a keyed orders object is a 422 (PORT NOTE); only PublicIndexInput is #[laravel::query] (strict_query); optional keys are Sometimes<T>, so the handlers and MCP tools build the &Map<String, Value> of SyOfficialDirectoryService from the fields that are not Missing, and turn orders into Vec<Value> of {id, order_column}; socials is Sometimes<Option<serde_json::Value>> with Rule::max_items and the private custom rule SocialsItems (first failure only, under the key socials) so a list reaches filter_social_map; image_file is Option<UploadedFile> with Dimensions::max(4800, 4800); the TODO lists the forms no file compiled yet; the other forms are those of gov_app_rules.rs and poll_rules.rs
//   review:     2 fixed, 1 rejected
