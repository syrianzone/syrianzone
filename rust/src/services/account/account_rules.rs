//! Validation rules for a signed-in user's own account: sign-in from the apps,
//! the profile and avatar, the board, device settings, Quran bookmarks and
//! listening counters.
//!
//! PORT NOTE: each PHP method returns a rule array. The port declares the same rules on an input struct named
//! `<Method>Input`, with the Arabic texts as literals (validation.md sections 2 and 6). `profileMessages()`,
//! `avatarMessages()` and `boardMessages()` have no function: each text is the `.message(..)` of its rule.
//!
//! PORT NOTE: `profile($user)` and `settings($user)` close over the user. Their closures are the custom rules
//! [`EmailUnchanged`] and [`MergedSettingsSizeLimit`], which `profile_rules` and `settings_rules` add from the `rules`
//! hook of `ProfileInput` and `SettingsInput`. A hook rule runs only when every field decoded
//! (laravel-rust-http-0.1.3/src/validation/request.rs:109): when another field has a wrong type, or a non-`Option`
//! field is missing or null, PHP still reported these two and the `in:` list of `settings.muslimMethod` in the same
//! 422, and Rust does not. The status is 422 in both. The one PHP test that hits it (UnifiedDashboardTest.php:85, a
//! blank name and `not-an-email`) asserts only `errors.email.0`, the `email` rule's text, which both give first.
//!
//! PORT NOTE: a PHP key that is left out of `$validated` when the request does not send it is `Sometimes<T>`:
//! `UserSettingsController` merges `$validated['settings']` into the stored settings, so a missing key must stay
//! missing. PHP `validated()` drops every key that has no rule: an unknown settings key, and a key of a link other
//! than `id`, `label`, `name`, `title` and `url`. It keeps an array whose child rules expand to nothing
//! (Validator.php:664): an empty `customLinks`, an empty `prayerLog` and a day without prayers reach `$validated` and
//! are stored. The handler that turns `SettingsInputSettings` back into the settings map writes them through, so
//! `customLinks: []` replaces the stored links, as PHP's merge did.

use indexmap::IndexMap;
use laravel::http::{Request, UploadedFile};
use laravel::validation::{Field, InputValue, Rule, RuleError, Rules, Sometimes, ValidatesRequest, ValidationRule};
use serde_json::{Map, Value};

use crate::models::user::User;
use crate::support::auth::sanctum;
use crate::support::facts;
use crate::support::php;
use crate::support::validation::dimensions::Dimensions;

/// The whole `users.settings` blob, merged, may not exceed this many bytes.
const SETTINGS_BYTES_MAX: usize = 40000;

/// `settings.customLinks` alone may not exceed this many bytes as JSON.
const CUSTOM_LINKS_BYTES_MAX: usize = 20000;

/// Exchanging a Google token for a mobile token: an id token or an access
/// token, and an optional device label.
#[laravel::input]
#[validate(anyone)]
pub struct GoogleTokenInput {
  // TODO(port): `required_without(field)` is from the validation-macros builtins (builtins.rs:126), not from
  // verified.md. Check that `{}` answers the error on both fields, and what `:values` prints.
  #[validate(
    required_without(access_token).message("حقل :attribute مطلوب عند غياب :values."),
    label = "رمز الهوية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id_token: Option<String>,
  #[validate(
    required_without(id_token).message("حقل :attribute مطلوب عند غياب :values."),
    label = "رمز الوصول",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub access_token: Option<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "اسم الجهاز",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub device_name: Option<String>,
}

/// The profile form. Google sign-in is the only login, so the unchanged
/// email the form sends is accepted but a different one is refused: an
/// account must not pre-claim another Google user's address.
// PORT NOTE: the messages are `profileMessages()`. The closure on `email` is `EmailUnchanged`, added by
// `profile_rules` from the hook below, after `email` and `max:255` as in PHP.
#[laravel::input]
pub struct ProfileInput {
  #[validate(
    required.message("اكتب الاسم"),
    max_length(255).message("الاسم يجب ألا يتجاوز 255 حرفاً"),
    label = "الاسم",
    invalid = "الاسم يجب أن يكون نصاً"
  )]
  pub name: String,
  #[validate(
    email.message("أدخل بريداً إلكترونياً صالحاً"),
    max_length(255).message("البريد الإلكتروني يجب ألا يتجاوز 255 حرفاً"),
    label = "البريد الإلكتروني",
    invalid = "أدخل بريداً إلكترونياً صالحاً"
  )]
  pub email: Sometimes<Option<String>>,
}

impl ValidatesRequest for ProfileInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    Ok(profile_rules(rules, &user(request).await?))
  }
}

/// The rules of `profile($user)` that need the user.
pub fn profile_rules(rules: Rules, user: &User) -> Rules {
  rules.field("email", [Rule::custom(EmailUnchanged { email: user.email.clone() })])
}

/// Google OAuth is the sole login mechanism: accept the unchanged email
/// submitted by the profile form, but reject attempts to change it so an
/// account cannot pre-claim another Google user's email address.
struct EmailUnchanged {
  email: String,
}

impl ValidationRule for EmailUnchanged {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    // PHP `strcasecmp` folds ASCII letters only, as `eq_ignore_ascii_case` does.
    if let Some(value) = field.value.and_then(InputValue::as_str) {
      let value = php::trim(value);
      if !value.is_empty() && !value.eq_ignore_ascii_case(&self.email) {
        return Err(RuleError::invalid("لا يمكن تغيير البريد الإلكتروني المرتبط بحساب Google"));
      }
    }

    Ok(())
  }
}

/// An avatar upload. `dimensions` reads only the header (getimagesize), so
/// it cheaply blocks decompression bombs before GD allocates width*height*4.
// PORT NOTE: the messages are `avatarMessages()`. `avatar.uploaded` has no rule: an upload over the body limit is a
// 413 from the framework before the handler (validation.md section 6).
#[laravel::input]
#[validate(anyone)]
pub struct AvatarInput {
  #[validate(
    required.message("اختر صورة"),
    image.message("الملف يجب أن يكون صورة"),
    mimes("jpg", "jpeg", "png", "webp").message("الصورة يجب أن تكون بصيغة JPG أو PNG أو WebP"),
    max_kilobytes(4096).message("حجم الصورة يجب ألا يتجاوز 4 ميغابايت"),
    Dimensions {
      min_width: Some(64),
      min_height: Some(64),
      max_width: Some(6000),
      max_height: Some(6000)
    }
    .message("أبعاد الصورة يجب أن تكون بين 64x64 و 6000x6000 بكسل"),
    label = "الصورة الشخصية",
    invalid = "الملف يجب أن يكون صورة"
  )]
  pub avatar: UploadedFile,
}

/// A Quran listening delta: seconds listened and the bytes they implied.
#[laravel::input]
#[validate(anyone)]
pub struct RadioUsageInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(86400).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الثواني",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub seconds: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(2147483647).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "حجم البيانات",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub bytes: i64,
}

/// An ayah bookmark.
#[laravel::input]
#[validate(anyone)]
pub struct QuranBookmarkInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(114).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "السورة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub surah: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(286).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الآية",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub ayah: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(604).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(30).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الجزء",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub juz: i64,
}

/// A board document: its shape and limits. A widget's `c` is its own
/// settings and is never interpreted.
// PORT NOTE: the messages are `boardMessages()`. `BoardController` stores the raw `document` of the body, keys
// without rules included, so its handler reads the body map for the write and this struct only for the rules.
#[laravel::input]
#[validate(anyone)]
pub struct BoardInput {
  #[validate(
    required.message("اللوحة مطلوبة"),
    label = "اللوحة",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub document: BoardInputDocument,
}

#[laravel::input]
pub struct BoardInputDocument {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(1).message("إصدار اللوحة غير مدعوم"),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub v: i64,
  #[serde(rename = "activeId")]
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(40).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub active_id: String,
  #[serde(rename = "updatedAt")]
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(40).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub updated_at: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_items(1).message("حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل."),
    max_items(10).message("الحد الأقصى 10 لوحات"),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub dashboards: Vec<BoardInputDocumentDashboardsItem>,
}

#[laravel::input]
pub struct BoardInputDocumentDashboardsItem {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(40).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(40).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: String,
  // TODO(port): `present` on a `Vec` without `#[serde(default)]` is not in verified.md. A missing or null list also
  // fails the decode: check the 422 of each against PHP `present|array`.
  #[validate(
    present.message("حقل :attribute يجب أن يكون موجوداً."),
    max_items(40).message("الحد الأقصى 40 ويدجت في اللوحة"),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub widgets: Vec<BoardInputDocumentDashboardsItemWidgetsItem>,
}

#[laravel::input]
pub struct BoardInputDocumentDashboardsItemWidgetsItem {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(40).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub i: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(40).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub d: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(12).message("عرض الويدجت غير صالح"),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub w: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(8).message("ارتفاع الويدجت غير صالح"),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub h: i64,
  // PHP `array` with no child rule is a `Value`, and its array check is `min_items(0)` (validation.md section 3).
  // TODO(port): `present` and `min_items(0)` on a `Value` are not in verified.md. Check that a missing `c`, a null
  // and a scalar each answer a 422, and that `{}` and `[]` pass.
  #[validate(
    present.message("حقل :attribute يجب أن يكون موجوداً."),
    min_items(0).message("حقل :attribute يجب أن يكون مصفوفة."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub c: Value,
}

/// The account half of the device preferences. Only these keys reach
/// `users.settings`; the list matches `AccountSettingsPatch` in
/// `resources/js/Domain/settings/accountSettings.ts`.
// PORT NOTE: the closure of `mergedSettingsSizeLimit($user)` on `settings` and the `in:` list of
// `settings.muslimMethod`, with its `nullable`, are added by `settings_rules` from the hook below. The list reads the
// prayer facts, which can fail, and a rule expression cannot return the error.
#[laravel::input]
pub struct SettingsInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_items(30).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    label = "الإعدادات",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub settings: SettingsInputSettings,
}

// PORT NOTE: `prayerLog` is a map of days, each a map of prayers, as the client sends it (`Record<string,
// Record<string, boolean>>` in accountSettings.ts). PHP `x.*` also took a list there. A day's `:attribute` prints
// `settings.prayer log.2026-09-10` here, where PHP printed the raw key `settings.prayerLog.2026-09-10`
// (FormatsMessages.php:302): a label cannot name every key.
// TODO(port): `settings.prayerLog.*.*` is `boolean` with the label `سجل الصلاة`. `each` inside `each` does not parse
// (validation-macros entries.rs:161), so a prayer that is not a bool fails the decode with the framework's English
// text and no label.
#[laravel::input]
pub struct SettingsInputSettings {
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub theme: Sometimes<Option<String>>,
  #[serde(rename = "fontFamily")]
  #[validate(
    one_of("ibm-plex", "system").message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub font_family: Sometimes<Option<String>>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: Sometimes<Option<String>>,
  #[serde(rename = "eventsGovernorate")]
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub events_governorate: Sometimes<Option<String>>,
  #[serde(rename = "showWeather")]
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub show_weather: Sometimes<Option<bool>>,
  #[serde(rename = "showPrayerTimes")]
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub show_prayer_times: Sometimes<Option<bool>>,
  #[serde(rename = "showEvents")]
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub show_events: Sometimes<Option<bool>>,
  #[serde(rename = "useCustomCoords")]
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub use_custom_coords: Sometimes<Option<bool>>,
  // TODO(port): `between` with a negative bound on `Sometimes<Option<f64>>` is not in verified.md (validation-macros
  // builtins.rs:45). The same form is on `customLon`, `muslimLat` and `muslimLon`.
  #[serde(rename = "customLat")]
  #[validate(
    between(-90, 90).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub custom_lat: Sometimes<Option<f64>>,
  #[serde(rename = "customLon")]
  #[validate(
    between(-180, 180).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub custom_lon: Sometimes<Option<f64>>,
  #[serde(rename = "muslimCity")]
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub muslim_city: Sometimes<Option<String>>,
  // The accepted set is the one `resources/data/prayer.json` defines:
  // the methods the pickers offer plus the ids the timings proxy has
  // always accepted, so a stored choice can always be written back.
  #[serde(rename = "muslimMethod")]
  #[validate(invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub muslim_method: Sometimes<Option<i64>>,
  #[serde(rename = "muslimUseCustomCoords")]
  #[validate(invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub muslim_use_custom_coords: Sometimes<Option<bool>>,
  #[serde(rename = "muslimLat")]
  #[validate(
    between(-90, 90).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub muslim_lat: Sometimes<Option<f64>>,
  #[serde(rename = "muslimLon")]
  #[validate(
    between(-180, 180).message("حقل :attribute يجب أن يكون بين :min و :max."),
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub muslim_lon: Sometimes<Option<f64>>,
  // TODO(port): PHP `array` also took a list, so `"prayerLog": []` and a day `[]`, the JSON that PHP writes for an
  // empty array, passed and were stored. Here a list fails the decode into an `IndexMap` with the `invalid` text
  // (validation/typed.rs:888), a 422. `each(..).invalid(..)` on this type is not in verified.md either.
  #[serde(rename = "prayerLog")]
  #[validate(
    max_items(31).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    each(max_items(5).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."))
      .invalid("حقل :attribute يجب أن يكون مصفوفة."),
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub prayer_log: Sometimes<Option<IndexMap<String, Option<IndexMap<String, bool>>>>>,
  #[serde(rename = "quranLastPage")]
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(604).message("حقل :attribute يجب ألا يزيد على :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub quran_last_page: Sometimes<Option<i64>>,
  #[serde(rename = "quranLastJuz")]
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(30).message("حقل :attribute يجب ألا يزيد على :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub quran_last_juz: Sometimes<Option<i64>>,
  #[serde(rename = "quranPageAt")]
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub quran_page_at: Sometimes<Option<i64>>,
  #[serde(rename = "quranReciterId")]
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub quran_reciter_id: Sometimes<Option<String>>,
  #[serde(rename = "quranRadioBytes")]
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub quran_radio_bytes: Sometimes<Option<i64>>,
  #[serde(rename = "quranRadioSeconds")]
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub quran_radio_seconds: Sometimes<Option<i64>>,
  #[serde(rename = "customLinks")]
  #[validate(
    max_items(50).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر."),
    CustomLinksSize,
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub custom_links: Sometimes<Option<Vec<SettingsInputSettingsCustomLinksItem>>>,
}

#[laravel::input]
pub struct SettingsInputSettingsCustomLinksItem {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "معرّف الرابط المخصص",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "تسمية الرابط المخصص",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub label: Sometimes<Option<String>>,
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "اسم الرابط المخصص",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: Sometimes<Option<String>>,
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "عنوان الرابط المخصص",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Sometimes<Option<String>>,
  // TODO(port): `starts_with` is from the validation-macros builtins (builtins.rs:133), not from verified.md. Check
  // `ftp://x` (422) and what `:values` prints.
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    starts_with("http://", "https://").message("حقل :attribute يجب أن يبدأ بأحد التالي: :values."),
    label = "رابط الرابط المخصص",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub url: String,
}

/// The closure on `settings.customLinks`: the links alone may not exceed
/// `CUSTOM_LINKS_BYTES_MAX` bytes as JSON.
struct CustomLinksSize;

impl ValidationRule for CustomLinksSize {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    let Some(value) = field.value.filter(|value| value.is_array() || value.is_object()) else {
      return Ok(());
    };

    if php::json_encode(&input_json(value), php::JsonFlags::NONE).len() > CUSTOM_LINKS_BYTES_MAX {
      return Err(RuleError::invalid("روابط الشاشة الرئيسية كبيرة جداً. احذف بعض الروابط ثم أعد المحاولة."));
    }

    Ok(())
  }
}

impl ValidatesRequest for SettingsInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    settings_rules(rules, &user(request).await?)
  }
}

/// The rules of `settings($user)` that need the user or the prayer facts.
pub fn settings_rules(rules: Rules, user: &User) -> laravel::Result<Rules> {
  let method_ids = facts::prayer_method_ids()?;

  // TODO(port): `Rule::custom` and `Rule::one_of(..).message(..)` added from a hook, and `nullable` on a dotted path,
  // are from the 0.1.3 source (validation/mod.rs:1106, 1186; rules.rs:308, 1345), not from verified.md. Check
  // `{"settings":{"muslimMethod":null}}` (200), `{"settings":{"muslimMethod":6}}` (422) and an oversized blob (422).
  //
  // PHP `nullable`: a dotted path is an entry of its own, not the nested field that the derive made nullable, so
  // without it a submitted null fails the `in:` list (validation/mod.rs:1107, 3043).
  Ok(
    rules
      .field("settings", [Rule::custom(merged_settings_size_limit(user))])
      .field(
        "settings.muslimMethod",
        [Rule::one_of(method_ids.iter().map(|id| id.to_string())).message("حقل :attribute المختار غير صالح.")],
      )
      .nullable("settings.muslimMethod"),
  )
}

/// The merged blob is what makes the row unbounded: `customLinks` replaces
/// wholesale, but every other key accumulates, so the check has to look at
/// the stored settings too.
fn merged_settings_size_limit(user: &User) -> MergedSettingsSizeLimit {
  MergedSettingsSizeLimit {
    stored: user.settings.clone(),
  }
}

/// PORT NOTE: the closure that `mergedSettingsSizeLimit` returns, with the stored settings it read through `$user`.
struct MergedSettingsSizeLimit {
  stored: Option<Value>,
}

impl ValidationRule for MergedSettingsSizeLimit {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    let Some(value) = field.value.filter(|value| value.is_array() || value.is_object()) else {
      return Ok(());
    };

    let merged = array_merge(self.stored.as_ref(), input_json(value))?;
    if php::json_encode(&merged, php::JsonFlags::NONE).len() > SETTINGS_BYTES_MAX {
      return Err(RuleError::invalid(
        "حجم إعدادات حسابك أكبر من الحد المسموح. احذف بعض العناصر ثم أعد المحاولة.",
      ));
    }

    Ok(())
  }
}

// ***** the user and the PHP arrays of the closures (no PHP source) *****

/// `$user`, which the controllers passed to `profile()` and `settings()`.
///
/// PORT NOTE: a hook gets the request and not the user, so it reads the user again. Both routes are in the
/// `auth:sanctum` group (routes/api.php:92), where `$request->user()` is never null. Without a user, PHP's
/// `profile(User $user)` raised a TypeError, a 500, and so does this.
/// PERF(port): one more user lookup for each request, where PHP passed the model it had.
async fn user(request: &Request) -> laravel::Result<User> {
  match sanctum::optional_user(request).await? {
    Some(user) => Ok(user),
    None => Err(laravel::Error::msg("AccountRules: no signed-in user")),
  }
}

/// The submitted value as PHP's closure got it, for `json_encode($value)`.
///
/// PORT NOTE: `InputValue` has no public conversion to JSON (validation.md section 8). An uploaded file prints `{}`,
/// as `json_encode` of an `UploadedFile` object did. A key that is a number stays an object key: PHP decoded it as an
/// integer key, and an array keyed 0..n printed as a list. The size checks can count other bytes only for such keys.
fn input_json(value: &InputValue) -> Value {
  match value {
    InputValue::Null => Value::Null,
    InputValue::Bool(flag) => Value::Bool(*flag),
    InputValue::Number(number) => Value::Number(number.clone()),
    InputValue::String(text) => Value::String(text.clone()),
    InputValue::File(_) => Value::Object(Map::new()),
    InputValue::Array(items) => Value::Array(items.iter().map(input_json).collect()),
    InputValue::Object(entries) => Value::Object(entries.iter().map(|(key, item)| (key.clone(), input_json(item))).collect()),
  }
}

/// `array_merge($user->settings ?? [], $value)`. A key of `$value` replaces the stored one in its place.
///
/// PORT NOTE: a JSON list is a map keyed by position here, and the items of a list `$value` take the next positions.
/// PHP renumbered every integer key, also a map key that is a number, so only such keys print other bytes for this
/// size check. A stored scalar was a TypeError in PHP and is an error here (also `false`, which `?? []` kept).
fn array_merge(stored: Option<&Value>, value: Value) -> Result<Value, RuleError> {
  let mut merged: Map<String, Value> = match stored {
    None | Some(Value::Null) => Map::new(),
    Some(Value::Object(map)) => map.clone(),
    Some(Value::Array(items)) => items.iter().enumerate().map(|(index, item)| (index.to_string(), item.clone())).collect(),
    Some(_) => return Err(laravel::Error::msg("array_merge(): Argument #1 ($array) must be of type array").into()),
  };

  match value {
    Value::Object(map) => merged.extend(map),
    Value::Array(items) => {
      let start = merged.len();
      merged.extend(items.into_iter().enumerate().map(|(index, item)| ((start + index).to_string(), item)));
    }
    _ => {}
  }

  Ok(Value::Object(merged))
}

// PORT STATUS
//   source:     app/Services/Account/AccountRules.php (249 lines)
//   confidence: medium
//   todos:      8
//   notes:      every rule method is a #[laravel::input] struct (GoogleTokenInput, ProfileInput, AvatarInput, RadioUsageInput, QuranBookmarkInput, BoardInput with BoardInputDocument, BoardInputDocumentDashboardsItem and ..WidgetsItem, SettingsInput with SettingsInputSettings and SettingsInputSettingsCustomLinksItem); ProfileInput and SettingsInput have a hand-written impl ValidatesRequest whose hook reads the user with sanctum::optional_user and calls pub fn profile_rules(Rules, &User) -> Rules and pub fn settings_rules(Rules, &User) -> laravel::Result<Rules> (facts::prayer_method_ids for the muslimMethod in: list, made nullable by hand because a dotted hook path is its own entry); every settings key is Sometimes<Option<T>>, prayerLog an IndexMap of Option<IndexMap<String, bool>>, customLinks a Vec of items whose label/name/title are Sometimes; the settings handler writes empty customLinks, prayerLog and days through, as PHP validated() kept them; the closures are the private custom rules EmailUnchanged, CustomLinksSize (by name in the attribute) and MergedSettingsSizeLimit, which print json_encode bytes through php::json_encode(NONE) over a hand conversion of InputValue; TODOs: each unverified rule form (required_without, present on a Vec and on a Value, between, starts_with, each on the prayerLog map, the hook rules), prayerLog.*.* without a label, and a list where prayerLog or a day is a map (422 here, 200 in PHP); also not from verified.md: one_of on Sometimes<Option<..>>, laravel::Error into RuleError with .into() (rule_error.rs:40); the hook-only rules miss their errors in a 422 that has another decode failure (PORT NOTE; UnifiedDashboardTest.php:85 asserts only errors.email.0)
//   review:     3 fixed, 1 rejected
