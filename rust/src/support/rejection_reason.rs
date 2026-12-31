//! The reviewer's reason for turning a submission down.
//!
//! A rejected place, transit draft, promise suggestion and proposed person all carry the same `reason` field, it is
//! shown to the submitter, and the length cap and its Arabic refusal are the same on every surface. Places, Transit
//! and Promises each carried their own copy of the number, one of them with an English message, so lowering the cap
//! could reach only some of the five entry points (dashboard plus agent tool).

use laravel::validation::Rule;

pub const MAX_LENGTH: usize = 1000;

/// PHP `['nullable', 'string', 'max:'.self::MAX_LENGTH]`.
///
/// PORT NOTE: `nullable` is not a `Rule` in Laravel Rust, it is state of the field (`Rules::nullable`). The three PHP
/// callers (TransitRules.php:91, PromiseRules.php:203, PlaceRules.php:222) pass this list whole, so each Rust caller
/// makes `reason` an `Option<String>`, or calls `Rules::nullable("reason")` next to `Rules::field("reason", rules())`.
/// Without one of them a null reason fails, where PHP accepted it.
///
/// PORT NOTE: Laravel Rust has no messages keyed by `field.rule`, so the messages live on the rules. `max_length`
/// carries `message()`, because every PHP caller pairs this list with `messages()` or `'reason.max' => message()`.
/// `string` carries the text of `lang/ar/validation.php`, the PHP default in the `ar` locale.
pub fn rules() -> [Rule; 2] {
  [
    Rule::string().message("حقل :attribute يجب أن يكون نصاً."),
    Rule::max_length(MAX_LENGTH).message(message()),
  ]
}

/// PORT NOTE: `rules()` already carries this message on its `max_length` rule. The pair keeps the PHP key for the
/// reader, and nothing in Rust reads it.
pub fn messages() -> [(&'static str, String); 1] {
  [("reason.max", message())]
}

pub fn message() -> String {
  format!("سبب الرفض يجب ألا يتجاوز {MAX_LENGTH} حرفاً")
}

// PORT STATUS
//   source:     app/Support/RejectionReason.php (39 lines)
//   confidence: high
//   todos:      0
//   notes:      rules() is a [Rule; 2] with the Arabic messages on the rules and without nullable (the caller's Option or Rules::nullable); messages() has no Rust consumer
//   review:     1 fixed, 1 rejected
