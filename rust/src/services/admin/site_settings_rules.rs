//! Validation rules for the site settings an admin edits: the navigation and
//! the homepage popup.
//!
//! PORT NOTE: `SiteSettingsRules` has no state, so it is a module (DECISIONS.md). `navigation()` and `popup()` are
//! the input structs `NavigationInput` and `PopupInput` (validation.md section 2). `items.*` and
//! `items.*.subCategories.*` are the item structs `NavigationInputItemsItem` and
//! `NavigationInputItemsItemSubCategoriesItem`.
//!
//! PORT NOTE: `navigationMessages()` has no function. Its two texts are the `.message(..)` of the `regex` and
//! `not_regex` rules of each link and target field (validation.md section 6). PHP also keyed the link text to
//! `iconUrlDark`, `image` and `imageDark` of a sub-category, which have no rules there, so those keys were never used.
//!
//! `LINK` is a link a client will open: a path on this site (one leading `/`, so not
//! the protocol-relative `//host`) or an http(s) URL. No other scheme
//! (`javascript:`, `data:`) is stored: the mobile clients read the same
//! navigation and do not neutralise one as React does. Control characters
//! and backslashes are refused because browsers drop or rewrite them,
//! turning `/\host` into `//host`.
//!
//! `TARGET` is where the apps send the visitor: a link as above, or the name of a
//! native screen (`muslim_prayer`, `transit_map`).
//!
//! PORT NOTE: `LINK` and `TARGET` are the rules of one field, so they have no item: their rules are written on each
//! field that uses them (validation.md section 4). Rust `regex` has no look-ahead, so `/(?!/)` is `/(?:[^/]|\z)`:
//! `~^(?:/(?!/)|https?://)~i` is `\A(?:/(?:[^/]|\z)|(?i-u:https?)://)`, and `TARGET` adds `|[A-Za-z0-9_-]+\n?\z` (a
//! PCRE `$` is `\n?\z`). `not_regex:~[\x00-\x1F\x7F\\\\]~` is `[\x00-\x1F\x7F\\]`. The PHP patterns have `i` and no
//! `u`, so they fold ASCII only. A whole-pattern `(?i)` folds Unicode in Rust (`httpſ://`, a Kelvin sign in a
//! screen name), so the fold is `(?i-u:..)` on `https?` alone: the other parts have no letter, and the class of
//! `TARGET` lists both cases.

use laravel::validation::Sometimes;

/// The whole navigation: its order, its items and their sub-categories.
///
/// PORT NOTE: the top-level keys are `Option`: `SiteSettingsService::saveNavigation` reads each with `??` or `isset`,
/// so a missing key and a `null` are one case.
///
/// PORT NOTE: `items`, `navbarOrder`, `surfaces` and `subCategories` are lists (`Vec`). PHP `array` also took a keyed
/// object, and `saveNavigation` read its keys (`(int) $idx`). Here an object fails on its type with the `invalid`
/// text. The admin page sends lists only (`resources/js/Pages/Admin/Navigation/Index.tsx`).
#[laravel::input]
#[validate(anyone)]
pub struct NavigationInput {
  #[serde(rename = "navbarTopCount")]
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(10).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "عدد عناصر الشريط العلوي",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub navbar_top_count: Option<i64>,
  #[serde(rename = "useSeparateNavbarOrder")]
  #[validate(label = "ترتيب الشريط العلوي المستقل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub use_separate_navbar_order: Option<bool>,
  #[serde(rename = "navbarOrder")]
  #[validate(
    max_items(100).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(
      required.message("حقل :attribute مطلوب."),
      max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")
    )
    .invalid("حقل :attribute يجب أن يكون نصاً.")
    .label("عنصر الشريط العلوي"),
    label = "ترتيب الشريط العلوي",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub navbar_order: Option<Vec<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    max_items(100).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    label = "العناصر",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub items: Vec<NavigationInputItemsItem>,
}

/// `items.*` of `navigation`.
///
/// PORT NOTE: every nullable key is `Sometimes<Option<T>>`. The controller gives the validated item to
/// `SiteSetting::normalizeNavigationItem`, which tells a missing key from a `null` one (`array_key_exists`) for
/// `external`, `iconKey`, `iconUrl`, `image`, `iconUrlDark`, `imageDark`, `group`, `groupOrder`, `enabled`,
/// `showOnHome` and `showInNavbar`.
///
/// PORT NOTE: an item that is not an object fails on its type with the framework's English text, where PHP printed
/// the messages of its keys: an item struct has no `invalid` of its own.
#[laravel::input]
pub struct NavigationInputItemsItem {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  #[validate(
    max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "عنوان العنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Sometimes<Option<String>>,
  #[validate(
    max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "نص العنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub text: Sometimes<Option<String>>,
  #[validate(
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان الفرعي للعنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub subtitle: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://)").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    label = "رابط العنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub href: Sometimes<Option<String>>,
  #[validate(
    one_of("native", "web", "webview", "internal", "external").message("حقل :attribute المختار غير صالح."),
    label = "نوع العنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://|[A-Za-z0-9_-]+\n?\z)")
      .message("يجب أن يكون الهدف رابطاً يبدأ بـ / أو https:// أو اسم شاشة في التطبيق."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يكون الهدف رابطاً يبدأ بـ / أو https:// أو اسم شاشة في التطبيق."),
    label = "وجهة الرابط",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub target: Sometimes<Option<String>>,
  #[serde(rename = "iconKey")]
  #[validate(
    max_length(50).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "أيقونة العنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon_key: Sometimes<Option<String>>,
  #[serde(rename = "iconUrl")]
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://)").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    label = "رابط أيقونة العنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon_url: Sometimes<Option<String>>,
  #[serde(rename = "iconUrlDark")]
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://)").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon_url_dark: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://)").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    label = "صورة العنصر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub image: Sometimes<Option<String>>,
  #[serde(rename = "imageDark")]
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://)").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub image_dark: Sometimes<Option<String>>,
  #[validate(
    max_length(50).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub group: Sometimes<Option<String>>,
  #[serde(rename = "groupOrder")]
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(500).message("حقل :attribute يجب ألا يزيد على :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub group_order: Sometimes<Option<i64>>,
  #[serde(rename = "isFlag")]
  #[validate(label = "رابط الشعار", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_flag: Sometimes<Option<bool>>,
  #[validate(label = "الرابط الخارجي", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub external: Sometimes<Option<bool>>,
  #[serde(rename = "isInternal")]
  #[validate(label = "الرابط الداخلي", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_internal: Sometimes<Option<bool>>,
  #[validate(label = "تفعيل العنصر", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub enabled: Sometimes<Option<bool>>,
  #[serde(rename = "showOnHome")]
  #[validate(label = "الظهور في الصفحة الرئيسية", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub show_on_home: Sometimes<Option<bool>>,
  #[serde(rename = "showInNavbar")]
  #[validate(label = "الظهور في الشريط العلوي", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub show_in_navbar: Sometimes<Option<bool>>,
  #[validate(
    max_items(10).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_length(50).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."))
      .invalid("حقل :attribute يجب أن يكون نصاً.")
      .label("السطح"),
    label = "الأسطح",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub surfaces: Sometimes<Option<Vec<String>>>,
  #[serde(rename = "subCategories")]
  #[validate(
    max_items(30).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    label = "العناصر الفرعية",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub sub_categories: Sometimes<Option<Vec<NavigationInputItemsItemSubCategoriesItem>>>,
  #[serde(rename = "isCustom")]
  #[validate(label = "الرابط المخصص", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_custom: Sometimes<Option<bool>>,
}

/// `items.*.subCategories.*` of `navigation`.
///
/// PORT NOTE: the nullable keys are `Option`: `normalizeNavigationItem` reads a sub-category with `??` and `empty`
/// only, so a missing key and a `null` are one case.
///
/// PORT NOTE: `required_with:items.*.subCategories` on `title` is `required`: a sub-category exists only inside a
/// non-empty `subCategories` (validation.md section 3). The message is the `required_with` text with `:values` written
/// as the label of `items.*.subCategories`, as PHP printed it.
#[laravel::input]
pub struct NavigationInputItemsItemSubCategoriesItem {
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنصر الفرعي",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: Option<String>,
  #[validate(
    required.message("حقل :attribute مطلوب عند وجود العناصر الفرعية."),
    max_length(80).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "عنوان العنصر الفرعي",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: String,
  #[validate(
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان الفرعي للعنصر الفرعي",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub subtitle: Option<String>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://)").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    label = "رابط العنصر الفرعي",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub href: Option<String>,
  #[validate(
    one_of("native", "web", "webview", "internal", "external").message("حقل :attribute المختار غير صالح."),
    label = "نوع العنصر الفرعي",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub r#type: Option<String>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://|[A-Za-z0-9_-]+\n?\z)")
      .message("يجب أن يكون الهدف رابطاً يبدأ بـ / أو https:// أو اسم شاشة في التطبيق."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يكون الهدف رابطاً يبدأ بـ / أو https:// أو اسم شاشة في التطبيق."),
    label = "وجهة رابط العنصر الفرعي",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub target: Option<String>,
  #[serde(rename = "iconKey")]
  #[validate(
    max_length(50).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "أيقونة العنصر الفرعي",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon_key: Option<String>,
  #[serde(rename = "iconUrl")]
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    regex(r"\A(?:/(?:[^/]|\z)|(?i-u:https?)://)").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    not_regex(r"[\x00-\x1F\x7F\\]").message("يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية."),
    label = "رابط أيقونة العنصر الفرعي",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub icon_url: Option<String>,
}

/// The homepage popup.
#[laravel::input]
#[validate(anyone)]
pub struct PopupInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(500).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الوصف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub description: String,
  #[serde(rename = "buttonText")]
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(50).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "نص الزر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub button_text: String,
  #[serde(rename = "dismissText")]
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(50).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "نص الإغلاق",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub dismiss_text: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    url("https").message("حقل :attribute يجب أن يكون رابطاً صالحاً."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الرابط",
    invalid = "حقل :attribute يجب أن يكون رابطاً صالحاً."
  )]
  pub link: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    label = "التفعيل",
    invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً."
  )]
  pub enabled: bool,
}

// PORT STATUS
//   source:     app/Services/Admin/SiteSettingsRules.php (112 lines)
//   confidence: medium
//   todos:      0
//   notes:      NavigationInput (top-level Option fields, items: Vec<NavigationInputItemsItem>) and PopupInput are #[laravel::input] with anyone; NavigationInputItemsItem has Sometimes<Option<T>> for every nullable key (normalizeNavigationItem reads array_key_exists), so SiteSettingsService::save_navigation must rebuild the raw item Value for SiteSetting::normalize_navigation_item(&Value, ..) leaving out Missing keys; sub-category keys are Option; navigationMessages is .message(..) on the regex and not_regex rules; LINK/TARGET look-ahead rewritten as /(?:[^/]|\z), with the ASCII-only fold (?i-u:https?) (the macro compiles each pattern with regex::Regex::new at build time, validation-macros builtins.rs:236; regex-syntax translate.rs folds an ASCII letter to an ASCII byte class with u off, which a &str regex takes); lists reject a keyed object (PORT NOTE); camelCase keys use #[serde(rename)]; type is r#type; green in the pilot (abroad_rules.rs, civic_rules.rs): each(..).invalid(..), url("http", "https"), Sometimes<Option<Vec<Item>>>, label and invalid on fields of a nested item struct; not compiled anywhere yet: not_regex(..) (a built-in Pattern rule, builtins.rs:105), url("https") with one scheme, each(..).invalid(..).label(..) in that order (entries.rs parse_item_settings takes either order), the (?i-u:..) group; the English text for an item that is not an object and the required_with message on a sub-category title are guesses in PORT NOTEs.
//   review:     4 fixed, 1 rejected
