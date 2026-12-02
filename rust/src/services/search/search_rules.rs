//! What the cross-module search accepts.

/// The global search query. Bounded so a request cannot carry kilobytes of
/// pattern; the search itself reads the first 80 characters, and answers
/// nothing below two.
///
/// PORT NOTE: `SearchRules::globalSearch()` returns a rule array. The port declares the same rules on the query
/// struct: the one caller, `GlobalSearchController::search`, is a GET route, so it reads the struct with
/// `strict_query` (DECISIONS.md, Validation).
#[laravel::query]
pub struct GlobalSearchInput {
  // 'nullable|string|max:255'
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub q: Option<String>,
}

// PORT STATUS
//   source:     app/Services/Search/SearchRules.php (21 lines)
//   confidence: high
//   todos:      0
//   notes:      GlobalSearchInput is a #[laravel::query] struct for strict_query (GET /api/v1/search/global); the handler reads validated.q as Option<String>
