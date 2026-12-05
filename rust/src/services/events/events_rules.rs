//! Validation rules for the events list. The governorate key is validated
//! against the shared governorate table rather than passed through, so the
//! endpoint cannot become an open GraphQL proxy and the cache stays bounded.

use indexmap::IndexMap;
use laravel::validation::Rule;

use crate::support::facts;
use crate::support::php;

// the all-syria option: no province filter upstream
pub const ALL: &str = "all";

// `today` is the "happening now" list the widgets show; `upcoming` is the next
// event the homepage spotlight shows. Both are answered from the same query.
pub const SCOPES: &[&str] = &["today", "upcoming"];

/// PORT NOTE: `today()` returns a rule array and `todayMessages()` its three custom messages. The port declares the
/// same rules on the query struct: the one caller, `EventsController::today`, is a GET route, so it reads the struct
/// with `strict_query` (DECISIONS.md, Validation). The `string` text is the default of lang/ar/validation.php.
///
/// PORT NOTE: `scope` is `sometimes` without `nullable`, so it is a `#[default]` `String` (foundation.md section 7):
/// `?scope=` is a 422 as in PHP, and the handler reads `""` as the missing key of `$validated['scope'] ?? 'today'`.
/// PHP has no type rule on it, so `invalid` is the text of its `in` rule (validation.md section 6, rule 2).
///
/// TODO(port): `strict_query` runs the rules on the value that `php::str_trim` trimmed, then `request.query` decodes
/// the raw query and runs the rules again (strict_query.rs:46-48, laravel-rust-http validation/request.rs:222). The
/// framework's own trim keeps U+200B, U+200E, U+061C and U+FEFF (http/middleware/input.rs:60), which `Str::trim`
/// strips. So `?governorate=aleppo%E2%80%8B` fails `one_of` on the second pass and the required field answers 400,
/// where PHP served Aleppo. `?scope=upcoming%E2%80%8B` fails it too, the `#[default]` field falls back to `""`, and
/// the handler serves `today`, where PHP served `upcoming`. The fix is in strict_query: decode from the normalized
/// input.
#[laravel::query]
pub struct TodayInput {
  // 'required|string|in:'.implode(',', $keys)
  #[validate(
    required.message("المحافظة مطلوبة"),
    Rule::one_of(today_keys()).message("محافظة غير معروفة"),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: String,
  // 'sometimes|in:'.implode(',', self::SCOPES)
  #[default]
  #[validate(Rule::one_of(SCOPES.iter().copied()).message("نطاق غير معروف"), invalid = "نطاق غير معروف")]
  pub scope: String,
}

/// `$keys` of PHP `today()`: every governorate id, then the all-syria option.
///
/// PORT NOTE: a rule expression is sync and cannot use `?`, so a facts error leaves only `all` here. PHP built the
/// rules on each request and threw. `EventsController::today` calls `EventsRules::provinces()` before it validates
/// (EventsController.php:26), so its line-for-line port calls `provinces()?` before `strict_query` and keeps the 500
/// of a broken facts file. The facts memo then makes this second read succeed.
fn today_keys() -> Vec<String> {
  let mut keys: Vec<String> = provinces().unwrap_or_default().into_keys().collect();
  keys.push(ALL.to_owned());

  keys
}

/// Governorate id => the F3alia province enum upstream uses.
///
/// PORT NOTE: a row without `f3alia_province` would give `""` here where PHP kept null. Every row of
/// resources/data/governorates.json has one.
pub fn provinces() -> laravel::Result<IndexMap<String, String>> {
  let mut out = IndexMap::new();
  for row in facts::governorates()? {
    out.insert(php::value_to_string(&row["id"]), php::value_to_string(&row["f3alia_province"]));
  }

  Ok(out)
}

// PORT STATUS
//   source:     app/Services/Events/EventsRules.php (60 lines)
//   confidence: high
//   todos:      1
//   notes:      a module (no state); today() + todayMessages() are the #[laravel::query] struct TodayInput for strict_query (GET /api/v1/events/today); scope is a #[default] String, so the handler maps "" to "today"; the handler calls provinces()? before strict_query as EventsController.php:26 does, which keeps PHP's 500 on a broken facts file (today_keys falls back to ["all"]); provinces() returns IndexMap<String, String> in file order; forms as compiled in the pilot: required on a non-Option String query field (poll_rules.rs GroupListInput, transit_rules.rs PoiSearchInput, place_rules.rs GeocodeInput), Rule::one_of(Vec<String>) with .message and invalid on a query field (prayer_rules.rs), #[default] String with Rule::one_of(CONST.iter().copied()) (poll_rules.rs); the macro puts the String type rule after required (validation-macros entries.rs:421,471) and a failed required stops the field (http validation/rules.rs:1432), so ?governorate= gives only "المحافظة مطلوبة"; TODO: a value padded with U+200B passes strict_query and then fails the decode pass (400 for governorate, today for scope), the fix is in strict_query
//   review:     1 fixed, 2 rejected
