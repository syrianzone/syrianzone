//! Validation for reading the ministries directory.
//!
//! PORT NOTE: `MinistryRules` has no state, so it is a module (DECISIONS.md). Each method is an input struct named
//! `<Method>Input` (validation.md section 2). `publicIndex()` is validated by a GET route
//! (`Api\MinistriesApiController::index`), so `PublicIndexInput` is a `#[laravel::query]` struct read with
//! `strict_query`. `search()` is validated by the MCP tool `list-ministries`, so `SearchInput` is an input struct.

use laravel::validation::Sometimes;

/// Filtering the public HTTP list: only what that endpoint reads.
///
/// PORT NOTE: in a query string missing, blank and `nullable` are one case, so each key is an `Option<T>` (validation.md
/// section 3). The handler reads `None` as the `?? ''` of PHP.
#[laravel::query]
pub struct PublicIndexInput {
  // 'sometimes|nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "النوع",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub kind: Option<String>,
  // 'sometimes|nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Option<String>,
  // 'sometimes|nullable|string|max:120'
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
}

/// One ministry's detail by its slug, or the index narrowed by kind,
/// status and a search text.
///
/// PORT NOTE: `sometimes` with `nullable` is `Sometimes<Option<T>>` (validation.md section 3). The tool reads a missing
/// key and a `null` alike, as the `?? ''` of PHP.
#[laravel::input]
#[validate(anyone)]
pub struct SearchInput {
  // 'sometimes|nullable|string|max:120'
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Sometimes<Option<String>>,
  // 'sometimes|nullable|in:ministry,sovereign'
  #[validate(
    one_of("ministry", "sovereign").message("حقل :attribute المختار غير صالح."),
    label = "النوع",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub kind: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:64'
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<Option<String>>,
  // 'sometimes|nullable|string|max:120'
  #[validate(
    max_length(120).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Sometimes<Option<String>>,
}

// PORT STATUS
//   source:     app/Services/Ministries/MinistryRules.php (39 lines)
//   confidence: high
//   todos:      0
//   notes:      PublicIndexInput is a #[laravel::query] struct for strict_query(&request) in handlers::api::ministries_api::index, with Option<String> fields; SearchInput is a #[laravel::input] struct with #[validate(anyone)] for the list-ministries MCP tool (declared_rules().validate, then serde_json::from_value), with Sometimes<Option<String>> fields; SearchInput is verified.md 10.5 and 10.6 (Sometimes<Option<String>> at :1673, .message, label and invalid on a body field at :1966-1969, one_of with literals at :1293); PublicIndexInput is not in verified.md, and the same struct (Option<String> query fields with max_length.message, label and invalid) compiled in the green phonebook_rules.rs (PublicIndexInput, porting/green.txt), whose port marker at :458 says "not compiled" and predates that run; the invalid text words the type failure that max_length raises on ?q[]=x (http validation/text.rs:29, messages.rs:90); no test asserts that Arabic text on a query field yet; kind of SearchInput has no PHP string rule, so its invalid text is the in message (validation.md section 6 rule 2)
//   review:     1 fixed, 1 rejected
