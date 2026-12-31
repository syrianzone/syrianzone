//! The validation rules of the public hotels API.
//!
//! PORT NOTE: `HotelRules` has no state, so it is a module (DECISIONS.md). `filters()` is the input struct
//! `FiltersInput` (validation.md section 2). A GET route validates it (`HotelController::index`), so it is a
//! `#[laravel::query]` struct that the handler reads with `strict_query`.

use laravel::validation::{Field, RuleError, Sometimes, ValidationRule};

use crate::support::php;

/// PHP `integer` on a query string: `filter_var($value, FILTER_VALIDATE_INT)`.
///
/// PORT NOTE: no PHP source. The framework has no integer rule for a query string: `strict_query` runs the rules over
/// the raw text, and `min_value` reads that text as a decimal, so `1.5`, `05` and `1e3` would pass. The same private
/// rule is in `place_rules.rs`, `contributor_rules.rs` and `prayer_rules.rs`.
///
/// PORT NOTE: the rules run twice. `strict_query` runs them over the query text, where a missing key skips every rule
/// as PHP `sometimes` did. Then `request.query` runs them again on the decoded struct, and there a `#[default]` that
/// the client did not send counts as present, with no text: `field.value` is `None`
/// (laravel-rust-http-0.1.3/src/validation/mod.rs:774). The client sent nothing, so there is no text to refuse.
struct Integer;

impl ValidationRule for Integer {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    match field.value {
      None => Ok(()),
      Some(value) if value.as_str().is_some_and(|value| php::filter_int(value).is_some()) => Ok(()),
      Some(_) => Err(field.reject("حقل :attribute يجب أن يكون عدداً صحيحاً.")),
    }
  }
}

/// The list filters (/hotels).
///
/// PORT NOTE: every key is `sometimes` without `nullable`, so no field is an `Option` (foundation.md section 7):
/// `?q=` is a 422 as in PHP. A missing text decodes to the `#[default]` `""`, and `HotelDirectory::search` tests the
/// keys with `! empty(..)`, so `""` reads as the missing key. `min_stars` and `max_price` are `Sometimes<T>`, not a
/// `#[default]` 0: the decode pass of `request.query` runs the rules on a default as on a sent value, and 0 fails
/// `min_value(1)` (the PORT NOTE of `place_rules::ListFiltersInput`). The paginator reads `page` itself.
#[laravel::query]
pub struct FiltersInput {
  // 'sometimes|string|max:100'
  #[default]
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المدينة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub city: String,
  // 'sometimes|string|max:100'
  #[default]
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: String,
  // 'sometimes|integer|min:1|max:5'
  #[validate(
    Integer,
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(5).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "أدنى عدد نجوم",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub min_stars: Sometimes<i64>,
  // 'sometimes|numeric|min:0'
  // `numeric` needs no rule of its own: `min_value` refuses a text that is not a decimal (`inf`, `NaN`) with the
  // `invalid` text, and the f64 decode refuses a value that is not finite.
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "أعلى سعر",
    invalid = "حقل :attribute يجب أن يكون رقماً."
  )]
  pub max_price: Sometimes<f64>,
  // 'sometimes|integer|min:1'
  #[default = 1]
  #[validate(
    Integer,
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: i64,
}

// PORT STATUS
//   source:     app/Services/Hotels/HotelRules.php (25 lines)
//   confidence: high
//   todos:      0
//   notes:      FiltersInput is a #[laravel::query] struct for strict_query(&request) in handlers::hotel::index; city and q are #[default] Strings ("" is the missing key), min_stars and max_price are Sometimes<T> (HotelDirectory::search reads .present()), page is #[default = 1] and only the paginator reads it; no form is in verified.md, and each compiled in the green place_rules.rs (porting/green.txt): the private Integer rule (:296), Integer with #[default = 1] on page (:364), Sometimes<i64> with Integer (:355) and Sometimes<f64> (:782) on a #[laravel::query] field, invalid on every query field; the port markers there (:320, :347) say "not compiled" and predate that green run; the invalid text words a type failure (http validation/messages.rs:90), which min_value raises for a text that is not a decimal (validation/numeric.rs:321, Decimal::parse at :65) and the f64 decode for a value that is not finite (validation/typed.rs:556), so ?max_price=inf is a 422; no test asserts these Arabic texts on a query field yet
//   review:     2 fixed, 1 rejected
