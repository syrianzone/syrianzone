//! Validation rules for the newest-questions list proxied from the Apache
//! Answer instance.

use laravel::validation::{Field, Rule, RuleError, ValidationRule};

use crate::support::php;

pub const MAX_LIMIT: i64 = 20;

/// PHP `integer`: `filter_var($value, FILTER_VALIDATE_INT)`, with the text of `limit.integer`.
///
/// PORT NOTE: the framework has no integer rule for a query string, so this is the private rule of
/// contributor_rules.rs with the message of this file. It passes a field without text: `request.query` runs the
/// rules a second time on the decoded struct, where a `#[default]` that the client did not send is present with no
/// text (laravel-rust-http-0.1.3/src/validation/mod.rs:774).
struct Integer;

impl ValidationRule for Integer {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    match field.value {
      None => Ok(()),
      Some(value) if value.as_str().is_some_and(|value| php::filter_int(value).is_some()) => Ok(()),
      Some(_) => Err(field.reject("الحد يجب أن يكون رقماً")),
    }
  }
}

/// PORT NOTE: `AnswersRules::index()` returns a rule array and `indexMessages()` its three messages. The port
/// declares both on one query struct, which `AnswersController::index` (a GET route) reads with `strict_query`
/// (DECISIONS.md, Validation). `indexMessages` has no function of its own.
///
/// PORT NOTE: `sometimes` without `nullable` is a field with `#[default = n]` (foundation.md section 7), and the
/// rules run again on the decoded default (http/validation/numeric.rs:320 reads `field.decoded`), so the default must
/// pass `min:1`. It is 8, the `DEFAULT_LIMIT` of `AnswersController`: the handler's
/// `$validated['limit'] ?? self::DEFAULT_LIMIT` is this default, and the handler reads `limit` as it is.
///
/// PORT NOTE: the custom rule, `.message(..)` and `invalid` on a `#[laravel::query]` field are the forms of
/// contributor_rules.rs, and `Rule::max_value(expr).message(..)` is the form of `NearbyStopsInput` in
/// transit_rules.rs. Both files are green in CI.
///
/// TODO(port): three inputs answer 422 with one message where PHP had two. `?limit=` had `limit.integer`, then
/// `limit.min`. A text that is not a number and is longer than 20 characters, and an array of more than 20 items, had
/// `limit.integer`, then `limit.max`: PHP `max` measures the length of a text and the count of an array. Here
/// `min_value` and `max_value` on a value that is not a number report the `invalid` text, which is the integer message
/// again, and the framework drops a repeated message (the same case as contributor_rules.rs).
#[laravel::query]
pub struct IndexInput {
  // 'sometimes|integer|min:1|max:'.self::MAX_LIMIT
  #[default = 8]
  #[validate(
    Integer,
    min_value(1).message("الحد أصغر من المسموح"),
    Rule::max_value(MAX_LIMIT).message("الحد أكبر من المسموح"),
    invalid = "الحد يجب أن يكون رقماً"
  )]
  pub limit: i64,
}

// PORT STATUS
//   source:     app/Services/Answers/AnswersRules.php (34 lines)
//   confidence: medium
//   todos:      1
//   notes:      IndexInput is a #[laravel::query] struct for strict_query(&request) in handlers::answers::index; index() and indexMessages() are one struct; limit is an i64 with #[default = 8], the DEFAULT_LIMIT of AnswersController, because the rules run again on the decoded default and 0 would fail min:1, so the handler uses validated.limit and has no fallback of its own; the private Integer rule is the one of contributor_rules.rs with the limit.integer text; every form is in a file that is green in CI (contributor_rules.rs, transit_rules.rs NearbyStopsInput); `?limit=`, a non-numeric text over 20 characters and an array of more than 20 items give one message where PHP gave two (TODO); `?limit=` is a 422 because strict_query makes a blank value null before the rules (tests/foundation/strict_query.rs).
//   review:     2 fixed, 1 rejected
