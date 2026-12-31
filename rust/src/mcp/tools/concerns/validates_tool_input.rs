//! How every MCP tool takes its input: rules from the module's Rules class (the same source the HTTP endpoints
//! validate against), checked in one place.
//!
//! PORT NOTE: the PHP trait has three hooks and three final methods. The hooks have no Rust form, because the input
//! struct of the module's rules file carries what they returned (DECISIONS, Validation; `mcp.md` A.5):
//! - `inputRules()` is the struct `T` of `validated::<T>`, and `[]` is no call at all.
//! - `messages()` is the `.message("..")` and `label = ".."` of the fields of `T`. The trait default `[]` (and
//!   `$formMessages = false` of a group) means the defaults of the `lang/ar` catalogue, not the custom messages of
//!   the Rules class. A tool that reuses an HTTP struct whose `.message(..)` overrides a default gets its own struct
//!   or a `PORT NOTE` (`mcp.md` section 5).
//! - `sharedRules()` (`confirm` on a permanent delete) is not checked here. `validated()` runs only inside `run()`,
//!   after the confirm check of `audited_tool` (`AuditedTool.php:251`), where `confirm` is `true`, `1` or `"1"`, and
//!   each of those passes `required|boolean`. So the shared rule could never fail on this path.
//! - `Arr::except` dropped `confirm` unless the module's own rules declare it. `T` has no `confirm` field then, and
//!   serde ignores the key. `PlaceRules::deletion()` declares it, so `DeletionInput` has it and the decode checks it.
//! - `validatedWithout($request, 'confirm')` is `validated::<T>` of a struct without that field: `Rules` cannot drop
//!   a field (`validation.md` section 11).
//! - `rulesFor()` serves `McpToolContractTest` only, and `Rules` has no public field list. Not ported.

use laravel::validation::{InvalidInput, Rules, Validate};
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::mcp::tool::Args;

/// `$this->validated($request)` when `inputRules()` has no dynamic part.
pub async fn validated<T: Validate + DeserializeOwned>(args: &Args) -> laravel::Result<T> {
  validated_with(T::declared_rules(), args).await
}

/// The same when the rules need a value: `validated_with(foo_rules(FooInput::declared_rules(), id), &args)`.
pub async fn validated_with<T: DeserializeOwned>(rules: Rules, args: &Args) -> laravel::Result<T> {
  rules.validate(args).await?;
  // TODO(port): the plain serde decode is the choice of DECISIONS (Validation) and differs from PHP. No file in
  // verified.md compiles it: 10.7 decodes with the typed reader of the request, and `InvalidInput::new().with(..)` is
  // from the 0.1.3 source only. The differences (`validation.md` section 11, `mcp.md` gotcha 10):
  // - Input PHP rejected with the rule's message under the field's name fails here with serde's English text under
  //   the made-up key `arguments`. The `invalid = ".."` text of the field is not used. The agent reads serde's text.
  // - Input PHP accepted is refused: a numeric string for an integer field (`"5"`), `0`, `1`, `"0"`, `"1"` for a
  //   `bool` field, and `""` for a nullable numeric field. A delete-place with `confirm` of `1` or `"1"` passes the
  //   confirm check of `audited_tool` and is refused here, where PHP deleted the place.
  // The fix is the typed decode of the framework (http/validation/typed.rs:78, `deserialize_input`), which needs an
  // `InputObject` of `args` (`from_json_map` is `pub(crate)`), or a lenient `deserialize_with` on the input structs.
  //
  // PORT NOTE: PHP returned only the keys that have a rule. Here serde reads every key of `args`, so a field of `T`
  // that has no rule in PHP is filled from the arguments. Every field of an input struct stands for a rule key.
  serde_json::from_value(Value::Object(args.clone())).map_err(|error| InvalidInput::new().with("arguments", error.to_string()).into())
}

// PORT STATUS
//   source:     app/Mcp/Tools/Concerns/ValidatesToolInput.php (93 lines)
//   confidence: medium
//   todos:      1
//   notes:      the code of mcp.md A.5 word for word, never compiled; only Rules::validate(&Map) is verified.md 10.7; the serde_json::from_value decode and InvalidInput::new().with(..).into() (0.1.3 source) are unverified, and the decode refuses input PHP accepted ("5", 1 or "1" for a bool, "" for a nullable number) and answers serde's text (the TODO); the trait hooks, validatedWithout and rulesFor have no function here (see the module comment)
//   review:     8 fixed, 1 rejected
