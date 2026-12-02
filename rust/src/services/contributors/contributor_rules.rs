//! Validation rules for the contributors board.

/// The board's page.
///
/// PORT NOTE: `ContributorRules::index()`. The handler reads it with `strict_query`, so a bad `page` answers 422 as
/// PHP did. The default 1 is the page that the paginator takes when the query has none.
#[laravel::query]
pub struct IndexInput {
  #[default = 1]
  #[validate(
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub page: u32,
}

// PORT STATUS
//   source:     app/Services/Contributors/ContributorRules.php (17 lines)
//   confidence: high
//   todos:      0
//   notes:      IndexInput is a #[laravel::query] struct for strict_query(&request) in handlers::contributor::index; label and invalid on a query struct are compiled in probe/validation.rs only on input structs and StrictFilters (label)
