//! Validation for reading the governorates hub.

use laravel::validation::Sometimes;

/// The whole hub, or one governorate's detail by its id.
// PORT NOTE: `GovernorateRules::lookup()` returns a rule array. The port declares the same rules on the input
// struct. The one caller is the MCP tool `ListGovernoratesTool`, which validates the tool arguments with
// `LookupInput::declared_rules().validate(&args)` and then `serde_json::from_value` (DECISIONS.md, Validation).
#[laravel::input]
#[validate(anyone)]
pub struct LookupInput {
  // 'sometimes|nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: Sometimes<Option<String>>,
}

// PORT STATUS
//   source:     app/Services/Governorates/GovernorateRules.php (19 lines)
//   confidence: high
//   todos:      0
//   notes:      LookupInput is a #[laravel::input] struct for the MCP tool list-governorates (no HTTP caller); id is Sometimes<Option<String>>, read with .present()
//   review:     0 fixed, 0 rejected
