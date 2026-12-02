//! Validation rules for today's prayer times: a governorate from the shared
//! table, or custom coordinates, and an AlAdhan calculation method.

use laravel::validation::Rule;

use crate::support::facts;
use crate::support::php;

/// PORT NOTE: `PrayerRules::show()` returns a rule array and `showMessages()` its two custom messages. The port
/// declares the same rules on the query struct: the one caller, `PrayerController::show`, is a GET route, so it reads
/// the struct with `strict_query` (DECISIONS.md, Validation).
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
    Rule::one_of(prayer_method_ids()).message("طريقة حساب غير معروفة"),
    label = "الطريقة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub method: Option<i64>,
}

// TODO(port): a rule expression is sync and cannot return an error. PHP answered 500 when the fact file did not
// load. Here the list is then empty and every governorate fails the rule with a 422.
fn governorate_ids() -> Vec<String> {
  facts::governorates()
    .map(|governorates| governorates.into_iter().map(|row| php::value_to_string(&row["id"])).collect())
    .unwrap_or_default()
}

// TODO(port): the same as `governorate_ids`: a fact file that does not load gives an empty list, not a 500.
fn prayer_method_ids() -> Vec<String> {
  facts::prayer_method_ids()
    .map(|ids| ids.into_iter().map(|id| id.to_string()).collect())
    .unwrap_or_default()
}

// PORT STATUS
//   source:     app/Services/Prayer/PrayerRules.php (36 lines)
//   confidence: medium
//   todos:      2
//   notes:      ShowInput is a #[laravel::query] struct for strict_query (GET /api/v1/prayer-times); a Rule::one_of(..) expression and between(-90, 90) inside a #[laravel::query] validate attribute are not in verified.md (10.6 has the expression on an input struct); the two in: lists come from facts at each request and fall back to empty on a facts error
