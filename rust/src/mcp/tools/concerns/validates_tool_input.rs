//! How every MCP tool takes its input: rules from the module's Rules class (the same source the HTTP endpoints
//! validate against), checked in one place.
//!
//! PORT NOTE: the PHP trait has three hooks and three final methods. The hooks have no Rust form, because the input
//! struct of the module's rules file carries what they returned (DECISIONS, Validation; `mcp.md` A.5):
//! - `inputRules()` is the struct `T` of `validated::<T>`, and `[]` is no call at all.
//! - `messages()` is the `.message("..")` and `label = ".."` of the fields of `T`.
//! - `sharedRules()` (`confirm` on a permanent delete) is checked by `audited_tool`, which reads `confirm` off the
//!   raw arguments. `T` has no `confirm` field, so `validated::<T>` leaves it out as `Arr::except` did.
//! - `validatedWithout($request, 'confirm')` is `validated::<T>` of a struct without that field: `Rules` cannot drop
//!   a field (`validation.md` section 11).
//! - `rulesFor()` serves `McpToolContractTest` only, and `Rules` has no public field list. Not ported.

use laravel::validation::{InvalidInput, Rules, Validate};
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::mcp::tool::Args;

/// `$this->validated($request)` when `inputRules()` has no dynamic part.
// TODO(port): PHP also checked `sharedRules()` here, so a delete tool answered `confirm` of a wrong type (`"yes"`,
// `2`) with a validation error. No rule checks `confirm` on this path: `audited_tool` (wave 6) must refuse it.
pub async fn validated<T: Validate + DeserializeOwned>(args: &Args) -> laravel::Result<T> {
  validated_with(T::declared_rules(), args).await
}

/// The same when the rules need a value: `validated_with(foo_rules(FooInput::declared_rules(), id), &args)`.
pub async fn validated_with<T: DeserializeOwned>(rules: Rules, args: &Args) -> laravel::Result<T> {
  rules.validate(args).await?;
  // PORT NOTE: a value of a type that no rule checked fails here with serde's text, where PHP had answered the rule's
  // message. It is a validation error, so the tool answers it as one (DECISIONS, Validation).
  serde_json::from_value(Value::Object(args.clone())).map_err(|error| InvalidInput::new().with("arguments", error.to_string()).into())
}

// PORT STATUS
//   source:     app/Mcp/Tools/Concerns/ValidatesToolInput.php (93 lines)
//   confidence: medium
//   todos:      1
//   notes:      the code of mcp.md A.5 word for word, never compiled; Rules::validate(&Map) is verified.md 10.7, InvalidInput::new().with(..).into() is from the 0.1.3 source; the trait hooks, validatedWithout and rulesFor have no function here (see the module comment)
