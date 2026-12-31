//! Validation rules for a news feed request: one of the known sources.

use laravel::validation::Rule;

use crate::services::feeds::feed_service;

/// PORT NOTE: `FeedRules::show()` returns a rule array and `showMessages()` its two custom messages. The port declares
/// both on the query struct: the one caller, `FeedController::show`, is a GET route, so it reads the struct with
/// `strict_query` (DECISIONS.md, Validation). `showMessages` has no function of its own. The `string` text is the
/// default of lang/ar/validation.php, and the label is its `attributes` entry for `source`. That text is `invalid`:
/// the derive checks the type of a `String` field right after `required` (validation-macros entries.rs:471), and the
/// check does not stop the field, so `?source[]=x` answers the `string` and the `in` message, in the PHP order.
///
/// TODO(port): `strict_query` runs the rules on the value that `php::str_trim` trimmed, then `request.query` decodes
/// the raw query and runs the rules again (strict_query.rs:46-48). The framework's own trim keeps U+200B and U+FEFF,
/// which `Str::trim` strips, so `?source=sana%E2%80%8B` fails `one_of` on the second pass and the required field
/// answers 400, where PHP served the feed. The same TODO is in events_rules.rs and prayer_rules.rs. The fix is in
/// strict_query: decode from the normalized input.
#[laravel::query]
pub struct ShowInput {
  // 'required|string|in:'.implode(',', array_keys(FeedService::SOURCES))
  #[validate(
    required.message("المصدر مطلوب"),
    Rule::one_of(feed_service::SOURCES.iter().map(|&(source, _)| source)).message("مصدر غير معروف"),
    label = "المصدر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub source: String,
}

// PORT STATUS
//   source:     app/Services/Feeds/FeedRules.php (30 lines)
//   confidence: high
//   todos:      1
//   notes:      a module; show() and showMessages() are the #[laravel::query] struct ShowInput (source: String) for strict_query in handlers::feed::show (GET /api/v1/feed), which then calls feed_service::latest(&validated.source); the keys come from feed_service::SOURCES (&[(&str, [&str; 2])]) in PHP order, through Rule::one_of(impl IntoIterator<Item = impl Into<String>>) (http validation/rules.rs:308), the iterator form that validation.md section 4 gives; required on a non-Option String query field is the form of the green poll_rules.rs GroupListInput and place_rules.rs GeocodeInput, and Rule::one_of(..).message(..) with label and invalid on a query field the form of the green prayer_rules.rs ShowInput; TODO: a value padded with U+200B passes strict_query and then fails the decode pass (400), the fix is in strict_query
//   review:     0 fixed, 1 rejected
