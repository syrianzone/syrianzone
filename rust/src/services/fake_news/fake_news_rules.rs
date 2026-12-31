//! Validation rules for the fake news game: one answer to a claim, and the
//! score of a finished round.

use laravel::validation::Rule;

use crate::services::fake_news::fake_news_stats;

/// An answer to one of the game's claims.
///
/// PORT NOTE: `FakeNewsRules::answer()` returns a rule array. The port declares the same rules on the input struct,
/// which `FakeNewsTestController::recordAnswer` reads from the POST body. FakeNewsRules has no messages method, so
/// every text is the default of lang/ar/validation.php, copied in because the port has no translation file
/// (DECISIONS.md, Validation). Neither key has an entry in its `attributes` map, so neither field has a label.
#[laravel::input]
#[validate(anyone)]
pub struct AnswerInput {
  // ['required', 'string', Rule::in($claimIds)]
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::one_of(answer_claim_ids()).message("حقل :attribute المختار غير صالح."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub claim_id: String,
  // ['required', 'boolean']
  #[validate(required.message("حقل :attribute مطلوب."), invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub answer: bool,
}

/// `$claimIds` of PHP `answer()`.
///
/// PORT NOTE: a rule expression is sync and cannot use `?`, so a facts error leaves an empty list here and every
/// `claim_id` answers 422. PHP built the rules on each request and threw, a 500. The handler keeps the 500 when it
/// calls `fake_news_stats::claim_ids()?` before it validates, as events_rules.rs asks of its handler.
///
/// TODO(port): `handlers::fake_news_test::record_answer` (wave 4) must call `fake_news_stats::claim_ids()?` before it
/// validates `AnswerInput` (validation in the handler, verified.md 10.4, not `Valid<AnswerInput>`), or a facts error
/// answers 422 where PHP answered 500.
fn answer_claim_ids() -> Vec<String> {
  fake_news_stats::claim_ids().unwrap_or_default()
}

/// The score of a finished round, at most one point per claim in the round.
///
/// PORT NOTE: `FakeNewsRules::result()` returns a rule array. The port declares the same rules on the input struct,
/// which `FakeNewsTestController::recordResult` reads from the POST body. The texts are the defaults of
/// lang/ar/validation.php, and `score` has no label there.
#[laravel::input]
#[validate(anyone)]
pub struct ResultInput {
  // ['required', 'integer', 'min:0', "max:{$maxScore}"] with $maxScore = FakeNewsStats::ROUND_SIZE
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(fake_news_stats::ROUND_SIZE).message("حقل :attribute يجب ألا يزيد على :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub score: i64,
}

// PORT STATUS
//   source:     app/Services/FakeNews/FakeNewsRules.php (41 lines)
//   confidence: high
//   todos:      1
//   notes:      a module; answer() is the #[laravel::input] struct AnswerInput (claim_id: String, answer: bool) and result() is ResultInput (score: i64), both #[validate(anyone)] for the two POST handlers of FakeNewsTestController; the claim list comes from fake_news_stats::claim_ids() at each request and falls back to empty on a facts error, so the handler that wants PHP's 500 calls claim_ids()? first (the TODO, closed by the wave 4 handler); forms of files that are green in CI: Rule::one_of(fn() -> Vec<String>).message(..) with invalid (prayer_rules.rs), Rule::max_value(CONST).message(..) (poll_rules.rs), required with label and invalid on a bool input field (abroad_rules.rs), min_value(0).message(..) (verified.md 10.6); the max_value argument is a path to the const of another module, which the macro parses as any Rust expression (validation-macros entries.rs:136); the PHP handler reads `$request->boolean('answer')`, which the bool field gives
//   review:     1 fixed, 0 rejected
