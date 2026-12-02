//! Validation rules for today's prayer times: a governorate from the shared
//! table, or custom coordinates, and an AlAdhan calculation method.

use laravel::validation::{Field, Rule, RuleError, ValidationRule};

use crate::support::facts;
use crate::support::php;

/// PHP `integer`: `filter_var($value, FILTER_VALIDATE_INT)`.
///
/// PORT NOTE: the framework has no integer rule for a query string. `strict_query` runs the rules over the raw text,
/// so without this rule `?method=abc` had only the `in` message, where PHP gave the integer message first. The same
/// private rule is in contributor_rules.rs.
struct Integer;

impl ValidationRule for Integer {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    match field.value.and_then(|value| value.as_str()) {
      Some(value) if php::filter_int(value).is_some() => Ok(()),
      _ => Err(field.reject("حقل :attribute يجب أن يكون عدداً صحيحاً.")),
    }
  }
}

/// PORT NOTE: `PrayerRules::show()` returns a rule array and `showMessages()` its two custom messages. The port
/// declares the same rules on the query struct: the one caller, `PrayerController::show`, is a GET route, so it reads
/// the struct with `strict_query` (DECISIONS.md, Validation). The two `in` messages are the PHP custom messages. The
/// `between`, `invalid` and integer texts are the defaults of lang/ar/validation.php, copied in because the port has
/// no translation file (DECISIONS.md, Validation).
///
/// TODO(port): not compiled on a `#[laravel::query]` field: `invalid = ".."`, a `Rule::one_of(..)` expression,
/// `between(..).message(..)` and a custom rule. verified.md 10.6 and 10.9 have them on an input struct, and the query
/// macro expands to the same `Validate` derive (laravel-rust-http-macros query.rs:88). Drop `invalid` if the macro
/// refuses it.
/// TODO(port): `strict_query` runs the rules on the value that `php::str_trim` trimmed, then decodes the raw query
/// (strict_query.rs:48). A value that ends with U+200B, U+200E or U+FEFF passes the rules, and the decoder then drops
/// the field to `None` without an error: `?governorate=aleppo%E2%80%8B` answers 422 in the handler, and PHP served
/// Aleppo. The fix is in strict_query: decode from the normalized input.
#[laravel::query]
pub struct ShowInput {
  // 'nullable|string|in:'.implode(',', array_column(Facts::governorates(), 'id'))
  #[validate(
    Rule::one_of(governorate_ids()).message("محافظة غير معروفة"),
    label = "المحافظة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub governorate: Option<String>,
  // 'nullable|numeric|between:-90,90'
  #[validate(
    between(-90, 90).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط العرض",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub latitude: Option<f64>,
  // 'nullable|numeric|between:-180,180'
  #[validate(
    between(-180, 180).message("حقل :attribute يجب أن يكون بين :min و :max."),
    label = "خط الطول",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub longitude: Option<f64>,
  // 'nullable|integer|in:'.implode(',', Facts::prayerMethodIds())
  #[validate(
    Integer,
    Rule::one_of(prayer_method_ids()).message("طريقة حساب غير معروفة"),
    label = "الطريقة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub method: Option<i64>,
}

// TODO(port): PHP built the rule array for every request, so a fact file that did not load was a 500 for every
// request. Here the list is then empty: a request that sends `governorate` answers 422, and a request without it
// passes and is served. The handler must call `facts::governorates()?` and `facts::prayer_method_ids()?` before
// `strict_query` to keep the 500.
fn governorate_ids() -> Vec<String> {
  facts::governorates()
    .map(|governorates| governorates.into_iter().map(|row| php::value_to_string(&row["id"])).collect())
    .unwrap_or_default()
}

// TODO(port): the same as `governorate_ids`: a fact file that does not load gives an empty list, not a 500, and a
// request without `method` passes.
fn prayer_method_ids() -> Vec<String> {
  facts::prayer_method_ids()
    .map(|ids| ids.into_iter().map(|id| id.to_string()).collect())
    .unwrap_or_default()
}

// PORT STATUS
//   source:     app/Services/Prayer/PrayerRules.php (36 lines)
//   confidence: medium
//   todos:      4
//   notes:      ShowInput is a #[laravel::query] struct for strict_query (GET /api/v1/prayer-times); invalid, Rule::one_of(..), between(-90, 90).message(..) and the private Integer rule (php::filter_int on the raw text) were never compiled on a query field, the query macro uses the same Validate derive as an input struct (http-macros query.rs:88, validation-macros builtins.rs:651 for a negative literal); the two in: lists come from facts at each request and fall back to empty on a facts error, so handlers::prayer::show must call facts::governorates()? and facts::prayer_method_ids()? first; strict_query decodes the raw query after it validated the trimmed one (strict_query.rs:48)
//   review:     9 fixed, 0 rejected
