//! Validation rules for the contributors board.

use laravel::validation::{Field, RuleError, ValidationRule};

use crate::support::php;

/// PHP `integer`: `filter_var($value, FILTER_VALIDATE_INT)`.
///
/// PORT NOTE: the framework has no integer rule for a query string. `strict_query` runs the rules over the raw text,
/// and `min_value` reads that text as a decimal, so `1.5`, `05` and `1e3` passed and the page then fell back to 1.
///
/// PORT NOTE: the rules run twice. `strict_query` runs them over the query text, where a missing `page` skips every
/// rule as PHP `sometimes` did. Then `request.query` runs them again on the decoded struct, and there the `#[default]`
/// that the client did not send counts as present, with no text: `field.value` is `None`
/// (laravel-rust-http-0.1.3/src/validation/mod.rs:774). The client sent nothing, so there is no text to refuse. Without
/// this a query without `page` was a 400.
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

/// The board's page.
///
/// PORT NOTE: `ContributorRules::index()`. The handler reads it with `strict_query`, so a `page` that is not an
/// integer or is below 1 answers 422 as PHP did. `sometimes` is the `#[default]`: a query without `page` passes. The
/// paginator reads `?page=` itself, so the handler does not use the value.
///
/// TODO(port): not compiled: a custom rule, `.message(..)`, `label` and `invalid` on a `#[laravel::query]` field.
/// verified.md 10.7 has `#[default = n]`, `min_value` and `label` there, and 10.9 has a custom rule on an input struct.
/// TODO(port): `?page=` answers 422 with one message where PHP had two (integer, then min). `min_value` on a null
/// reports the `invalid` text, which is the integer message again, and the framework drops a repeated message.
#[laravel::query]
pub struct IndexInput {
  // `invalid` stays: without it `min_value` adds the English "must be a number" for a text that is not a number.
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
//   source:     app/Services/Contributors/ContributorRules.php (17 lines)
//   confidence: medium
//   todos:      2
//   notes:      IndexInput is a #[laravel::query] struct for strict_query(&request) in handlers::contributor::index. page is an i64 (validation.md maps `integer` to i64). The private Integer rule is php::filter_int on the raw text, and passes a missing text, which is the #[default] in the decode pass of request.query (PORT NOTE). A custom rule, .message, label and invalid on a query field were never compiled. `?page=` gives one message, PHP gave two.
//   review:     5 fixed, 1 rejected
