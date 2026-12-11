//! Validation rules for the phonebook admin: categories, entries and their
//! order.
//!
//! PORT NOTE: each PHP method returns a rule array. The port declares the same rules on an input struct named
//! `<Method>Input`, with the Arabic texts of `lang/ar/validation.php` as literals (validation.md sections 2 and 6).
//!
//! PORT NOTE: a field that PHP leaves out of `$validated` when the request does not send it (`nullable` alone,
//! `boolean` alone, `sometimes`) is `Sometimes<T>`: the callers pass the validated array whole to
//! `PhonebookDirectoryService`, which must see a missing key as missing.
//!
//! PORT NOTE: `category_id` and `orders.*.id` have `exists` and no `string` rule in PHP, so PHP also took a JSON number
//! there. Both keys are string columns (validation.md: type the field as the column), so a JSON number is a 422 here
//! with the `exists` text. The ids are slugs (`emergency`), typed `string` in resources/js/Domain/phonebook/types.ts.
//!
//! PORT NOTE: no struct has `fills = Model`. The service takes the array, and its unit chooses how it writes.

use laravel::validation::{Rule, Sometimes};

/// The most rows one reorder may name: each costs an `exists` lookup. Far
/// above any list the dashboard sorts in one go.
const ORDERS_MAX: usize = 1000;

/// A new category, with its caller-chosen id.
#[laravel::input]
#[validate(anyone)]
pub struct StoreCategoryInput {
  // 'required|string|max:64|unique:phonebook_categories,id|alpha_dash'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    unique("phonebook_categories", "id").message("حقل :attribute مستخدم من قبل."),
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

/// A new entry. The id is optional.
#[laravel::input]
#[validate(anyone)]
pub struct StoreEntryInput {
  // 'nullable|string|max:128|unique:phonebook_entries,id|alpha_dash'
  // TODO(port): `unique` on a `Sometimes<Option<String>>` field is not compiled. verified.md 10.5 has it on `Sometimes<String>`.
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    unique("phonebook_entries", "id").message("حقل :attribute مستخدم من قبل."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: Sometimes<Option<String>>,
  // 'required|exists:phonebook_categories,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("phonebook_categories", "id").message("حقل :attribute المختار غير صالح."),
    label = "الفئة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub category_id: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  // 'nullable|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Sometimes<Option<String>>,
  // 'required|string|max:64'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الرقم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub number: String,
  // 'boolean'
  #[validate(label = "واتساب", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_whatsapp: Sometimes<bool>,
  // TODO(port): `url` on a `Sometimes<Option<String>>` field is not compiled, here and in the two structs below. verified.md 10.1 has it on `Option<String>`.
  // PORT NOTE: PHP `url` takes every registered scheme (`ftp://`), Rust takes http and https only (verified.md 10.2).
  // 'nullable|url|max:500'
  #[validate(
    url.message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "رابط المصدر",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub source_url: Sometimes<Option<String>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// Editing an entry.
#[laravel::input]
#[validate(anyone)]
pub struct UpdateEntryInput {
  // 'required|exists:phonebook_categories,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("phonebook_categories", "id").message("حقل :attribute المختار غير صالح."),
    label = "الفئة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub category_id: String,
  // 'required|string|max:255'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: String,
  // 'nullable|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Sometimes<Option<String>>,
  // 'required|string|max:64'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الرقم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub number: String,
  // 'boolean'
  #[validate(label = "واتساب", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_whatsapp: Sometimes<bool>,
  // PORT NOTE: PHP `url` takes every registered scheme (`ftp://`), Rust takes http and https only (verified.md 10.2).
  // 'nullable|url|max:500'
  #[validate(
    url.message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "رابط المصدر",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub source_url: Sometimes<Option<String>>,
  // 'boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// A new order for the categories.
#[laravel::input]
#[validate(anyone)]
pub struct ReorderCategoriesInput {
  // 'required|array|max:'.self::ORDERS_MAX
  // TODO(port): `Rule::max_items(ORDERS_MAX)` with a constant in the attribute is not compiled, here and in
  // `ReorderEntriesInput`. verified.md has the builtin `max_items(2)` and `Rule::one_of(ARRAY)` (10.6).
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
  // 'orders.*.id' => 'required|exists:phonebook_categories,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("phonebook_categories", "id").message("حقل :attribute المختار غير صالح."),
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

/// A new order for the entries.
#[laravel::input]
#[validate(anyone)]
pub struct ReorderEntriesInput {
  // 'required|array|max:'.self::ORDERS_MAX
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::max_items(ORDERS_MAX).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub orders: Vec<ReorderEntriesInputOrdersItem>,
}

/// One row of `orders` in [`ReorderEntriesInput`].
#[laravel::input]
pub struct ReorderEntriesInputOrdersItem {
  // 'orders.*.id' => 'required|exists:phonebook_entries,id'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("phonebook_entries", "id").message("حقل :attribute المختار غير صالح."),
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

/// An agent's edit of a category: its id, and only the fields to change.
// PORT NOTE: `PartialRules::of(self::updateCategory())` is this second struct: each field of [`UpdateCategoryInput`] is `Sometimes` and loses `required` (support/validation/partial_rules.rs).
#[laravel::input]
#[validate(anyone)]
pub struct CategoryChangesInput {
  // 'required|string|max:64'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // PartialRules: 'sometimes|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_ar: Sometimes<String>,
  // PartialRules: 'sometimes|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label_en: Sometimes<String>,
  // PartialRules: 'sometimes|nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الأيقونة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon: Sometimes<Option<String>>,
  // PartialRules: 'sometimes|boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// An agent's edit of an entry: its id, and only the fields to change.
// PORT NOTE: `PartialRules::of(self::updateEntry())` is this second struct: each field of [`UpdateEntryInput`] is `Sometimes` and loses `required` (support/validation/partial_rules.rs).
#[laravel::input]
#[validate(anyone)]
pub struct EntryChangesInput {
  // PartialRules: 'sometimes|string|max:128'
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // PartialRules: 'sometimes|exists:phonebook_categories,id'
  // TODO(port): `exists` on a `Sometimes<String>` field is not compiled.
  #[validate(
    exists("phonebook_categories", "id").message("حقل :attribute المختار غير صالح."),
    label = "الفئة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub category_id: Sometimes<String>,
  // PartialRules: 'sometimes|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالعربية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_ar: Sometimes<String>,
  // PartialRules: 'sometimes|nullable|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم بالإنجليزية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name_en: Sometimes<Option<String>>,
  // PartialRules: 'sometimes|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الرقم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub number: Sometimes<String>,
  // PartialRules: 'sometimes|boolean'
  #[validate(label = "واتساب", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_whatsapp: Sometimes<bool>,
  // PORT NOTE: PHP `url` takes every registered scheme (`ftp://`), Rust takes http and https only (verified.md 10.2).
  // PartialRules: 'sometimes|nullable|url|max:500'
  #[validate(
    url.message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "رابط المصدر",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub source_url: Sometimes<Option<String>>,
  // PartialRules: 'sometimes|boolean'
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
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

/// Naming one entry.
#[laravel::input]
#[validate(anyone)]
pub struct EntryInput {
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
  // TODO(port): `required` on a plain `bool` is not compiled. verified.md has `bool` only with `#[serde(default)]`.
  #[validate(
    required.message("حقل :attribute مطلوب."),
    label = "حالة التفعيل",
    invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً."
  )]
  pub is_active: bool,
}

/// Filtering the category list.
#[laravel::input]
#[validate(anyone)]
pub struct CategoryFiltersInput {
  // 'sometimes|boolean'
  #[validate(label = "العناصر المفعّلة فقط", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub only_active: Sometimes<bool>,
}

/// Filtering the entry list.
#[laravel::input]
#[validate(anyone)]
pub struct EntryFiltersInput {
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

/// Filtering the public HTTP list: only what that endpoint reads.
// PORT NOTE: a GET route validates this one (`PhonebookApiController::index`), so it is a query struct, read with
// `strict_query`. In a query string missing, blank and `nullable` are one case: `Option<T>`.
// TODO(port): `invalid = ".."` on a field of a `#[laravel::query]` struct is not compiled (verified.md 10.7 has `label`
// and `.message` only). `?q[]=x` is a 422 either way (tests/foundation/strict_query.rs), and what is open is whether
// it carries this text. Drop `invalid` if the macro refuses it.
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

/// Searching the public phonebook: a text, a category, and how many
/// entries to return.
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
//   source:     app/Services/Phonebook/PhonebookRules.php (212 lines)
//   confidence: medium
//   todos:      6
//   notes:      15 input structs, one for each PHP method (two more for the items of orders); only PublicIndexInput is a #[laravel::query] struct (strict_query); optional keys are Sometimes<T>, so PhonebookDirectoryService and the MCP tools read .present(); each TODO(port) marks a construct that no probe compiled: unique, exists and url on a Sometimes field, required on a bool, invalid on a query field, Rule::max_items(ORDERS_MAX) in the attribute; a JSON number id is a 422 (PORT NOTE at the top)
//   review:     6 fixed, 0 rejected
